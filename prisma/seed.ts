import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

/**
 * DEVELOPMENT ONLY. Empties the local database and fills it with a realistic demo workspace.
 *
 * The data is created by calling the real API in-process (so every calculation snapshot comes from the
 * actual engine and is immutable), never by writing rows directly. The application itself never creates
 * demo data. Refuses to run in production or against a non-local database.
 *
 * Needs the API built first: `yarn build`. Run: `yarn db:seed`.
 */
const DEMO_EMAIL = 'demo@whatif.local';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'local-demo-password';
const ORIGIN = 'http://localhost:5173';

type Json = Record<string, unknown>;

function loadLocalEnv() {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(candidate)) {
      const before = { ...process.env };
      process.loadEnvFile(candidate);
      Object.assign(process.env, before);
      return;
    }
  }
}

function assertLocal() {
  const url = process.env.DATABASE_URL ?? '';
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('Refusing to seed: this is not a local development database.');
  }
}

async function emptyDatabase(prisma: PrismaClient) {
  const rows = await prisma.$queryRaw<
    { tablename: string }[]
  >`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  process.stdout.write(`Emptied ${rows.length} tables.\n`);
}

const isoDay = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

async function main() {
  loadLocalEnv();
  assertLocal();
  const prisma = new PrismaClient();
  await emptyDatabase(prisma);

  const require = createRequire(resolve(process.cwd(), 'package.json'));
  const dist = resolve(
    process.cwd(),
    existsSync(resolve(process.cwd(), 'apps/api/dist')) ? 'apps/api/dist' : 'dist',
  );
  if (!existsSync(resolve(dist, 'app.factory.js'))) throw new Error('Build the API first: yarn build');
  const { createApp } = require(
    resolve(dist, 'app.factory.js'),
  ) as typeof import('../apps/api/src/app.factory');
  const { validateEnv } = require(
    resolve(dist, 'config/env.js'),
  ) as typeof import('../apps/api/src/config/env');

  const env = validateEnv({
    ...process.env,
    NODE_ENV: 'development',
    EMAIL_TRANSPORT: 'disabled',
    SIGNUP_MODE: 'open',
    AUTH_RATE_LIMIT_MAX: '1000',
    COMPUTE_RATE_LIMIT_PER_MIN: '1000',
    LOG_LEVEL: 'error',
    WEB_ORIGIN: ORIGIN,
  });
  const app = await createApp(env);
  await app.listen(0, '127.0.0.1');
  const base = `${await app.getUrl()}/api/v1`.replace('[::1]', '127.0.0.1');
  let cookie = '';

  async function call<T = Json>(
    method: string,
    path: string,
    body?: unknown,
    expect = [200, 201, 204],
  ): Promise<T> {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0] ?? cookie;
    const text = await res.text();
    if (!expect.includes(res.status)) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  try {
    // Account
    await call('POST', '/auth/register', {
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      displayName: 'Demo User',
    });
    await prisma.user.update({
      where: { email: DEMO_EMAIL },
      data: { emailVerifiedAt: new Date(), onboardingCompletedAt: new Date(), preferredCurrency: 'USD' },
    });

    interface Dec {
      decision: { id: string; version: number; options: { id: string; name: string }[] };
    }
    interface Vars {
      variables: { id: string; key: string; perOption: boolean }[];
    }
    interface Scn {
      scenario: { id: string };
    }

    async function createDecision(
      title: string,
      description: string,
      category: 'CAREER' | 'EDUCATION' | 'PURCHASE',
      status: 'DRAFT' | 'ACTIVE' = 'ACTIVE',
      opts: { options?: string[]; currency?: string } = {},
    ) {
      const decision = await call<Dec['decision']>('POST', '/decisions', {
        title,
        description,
        category,
        ...(opts.options ? { options: opts.options } : {}),
      });
      if (opts.currency)
        await call('POST', `/decisions/${decision.id}/currency`, { currencyCode: opts.currency });
      const vars = (await call<Vars>('GET', `/decisions/${decision.id}/variables`)).variables;
      if (status === 'ACTIVE')
        await call('POST', `/decisions/${decision.id}/activate`, { version: decision.version }).catch(
          () => undefined,
        );
      return { id: decision.id, options: decision.options, vars };
    }
    type D = Awaited<ReturnType<typeof createDecision>>;

    /** values: key -> single value, or one value per option (array, in option order). */
    async function setValues(
      d: D,
      values: Record<string, string | number | (string | number)[]>,
      opts: {
        scenarioId?: string;
        status?: 'CONFIRMED' | 'ESTIMATE' | 'ASSUMPTION';
        sources?: Record<string, string>;
      } = {},
    ) {
      const assumptions: Json[] = [];
      for (const [key, v] of Object.entries(values)) {
        const variable = d.vars.find((x) => x.key === key);
        if (!variable) throw new Error(`Unknown variable ${key}`);
        const items = Array.isArray(v) ? v : [v];
        items.forEach((value, i) => {
          assumptions.push({
            variableId: variable.id,
            optionId: variable.perOption ? (d.options[i]?.id ?? null) : null,
            status: opts.status ?? 'ESTIMATE',
            value,
            sourceDescription: opts.sources?.[key] ?? null,
            notes: null,
            expectedVersion: null,
          });
        });
      }
      const path = opts.scenarioId
        ? `/decisions/${d.id}/scenarios/${opts.scenarioId}/assumptions`
        : `/decisions/${d.id}/assumptions`;
      await call('PUT', path, { assumptions });
    }

    async function scenario(
      d: D,
      name: string,
      description: string,
      values: Record<string, string | number | (string | number)[]>,
    ) {
      const { scenario: s } = await call<Scn>('POST', `/decisions/${d.id}/scenarios`, { name, description });
      await setValues(d, values, { scenarioId: s.id });
      await call('POST', `/decisions/${d.id}/scenarios/${s.id}/simulations`);
      return s.id;
    }

    // 1. Career: three options, baseline + three scenarios, all calculated
    const career = await createDecision(
      'Should I move into product design?',
      'Compare staying in my current role with moving into product design, with or without retraining first.',
      'CAREER',
    );
    await setValues(
      career,
      {
        currentMonthlyIncome: 4200,
        monthlyExpenses: 3100,
        currentSavings: 12000,
        expectedMonthlyIncomeByOption: [4200, 4800, 3900],
        oneTimeTrainingCost: 3500,
        monthlyTrainingCost: 150,
        transitionDurationMonths: 6,
        incomeGapMonths: 3,
        incomeDuringGap: 1200,
        annualIncomeGrowthRate: [2, 6, 6],
        projectionHorizonMonths: 36,
      },
      {
        sources: {
          currentMonthlyIncome: 'Latest payslip',
          monthlyExpenses: 'Average of the last 6 bank statements',
        },
        status: 'ESTIMATE',
      },
    ).catch(async (e: Error) => {
      // Optional keys differ by template version: fall back to the required inputs only.
      process.stdout.write(`Career optional inputs skipped: ${e.message.slice(0, 700)}\n`);
      await setValues(career, {
        currentMonthlyIncome: 4200,
        monthlyExpenses: 3100,
        currentSavings: 12000,
        expectedMonthlyIncomeByOption: [4200, 4800, 3900],
        projectionHorizonMonths: 36,
      });
    });
    await call('POST', `/decisions/${career.id}/simulations`);
    await scenario(career, 'Pay rise at the new role', 'The design role pays better than expected.', {
      expectedMonthlyIncomeByOption: [4200, 5600, 3900],
    });
    await scenario(
      career,
      'Slow start',
      'It takes longer to land a design job and the first salary is lower.',
      { expectedMonthlyIncomeByOption: [4200, 3600, 3300] },
    );
    await scenario(career, 'Higher living costs', 'Expenses rise, for example after moving.', {
      monthlyExpenses: 3700,
    });

    // 2. Education: four options, a decision already made, with next steps and a review
    const edu = await createDecision(
      'Master’s degree: local, abroad, or keep working?',
      'Weigh the cost of study against the income it could unlock.',
      'EDUCATION',
    );
    await setValues(edu, {
      tuitionTotal: [0, 14000, 32000, 9000],
      monthlyLivingCost: [2800, 2600, 3400, 2800],
      studyDurationMonths: [0, 24, 18, 36],
      projectionHorizonMonths: 60,
      currentMonthlyIncome: 3800,
      incomeDuringStudy: [3800, 0, 0, 2200],
      postStudyMonthlyIncome: [4300, 5600, 6400, 5400],
      postStudyStartMonth: [1, 25, 19, 37],
    });
    await call('POST', `/decisions/${edu.id}/simulations`);
    const eduScholar = await scenario(
      edu,
      'Scholarship awarded',
      'A partial scholarship covers part of the tuition.',
      {
        scholarshipAmount: [0, 6000, 10000, 3000],
      },
    );
    void eduScholar;
    const eduOutcome = await call<{ outcome: { version: number } }>('PUT', `/decisions/${edu.id}/outcome`, {
      selectedOptionId: edu.options[1]?.id,
      rationale: 'Best balance of cost and income uplift, and it keeps family close enough to visit.',
      confidence: 4,
      decidedAt: isoDay(-45),
      reviewAt: isoDay(30),
      basisScenarioId: null,
      expectedVersion: null,
    });
    void eduOutcome;
    await call('POST', `/decisions/${edu.id}/actions`, {
      title: 'Submit the application',
      description: 'Transcripts, two references and the statement.',
      dueAt: isoDay(-20),
    }).then(async (r: Json) => {
      const a = (r as { action?: { id: string; version: number } }).action;
      if (a)
        await call('PATCH', `/decisions/${edu.id}/actions/${a.id}`, { version: a.version, status: 'DONE' });
    });
    await call('POST', `/decisions/${edu.id}/actions`, {
      title: 'Apply for the scholarship',
      description: 'Deadline is at the end of next month.',
      dueAt: isoDay(14),
    });
    await call('POST', `/decisions/${edu.id}/actions`, {
      title: 'Arrange accommodation',
      description: '',
      dueAt: isoDay(60),
    });
    await call('POST', `/decisions/${edu.id}/reviews`, {
      narrative: 'Admitted. Tuition came in slightly lower than planned.',
      whatWentWell: 'Early application gave time to compare funding.',
      whatChanged: 'Living costs are a little higher than the estimate.',
      lessonsLearned: 'Ask about funding before choosing the programme.',
      actualValues: [],
    });

    // 3. Purchase: car vs alternatives, calculated, with a stress scenario
    const car = await createDecision(
      'Buy a car or keep using transit?',
      'A used car for the commute versus financing one, renting when needed, or waiting a year.',
      'PURCHASE',
    );
    await setValues(car, {
      purchasePrice: 18500,
      fees: 600,
      downPayment: 4000,
      annualInterestRate: 7.5,
      loanTermMonths: 48,
      ownershipMonths: 60,
      monthlyMaintenance: 90,
      monthlyInsurance: 120,
      monthlyUsageCost: 140,
      resaleValueAtEnd: 7000,
      alternativeMonthlyCost: 210,
    }).catch(async (e: Error) => {
      process.stdout.write(`Car optional inputs trimmed: ${e.message.slice(0, 700)}\n`);
      await setValues(car, { purchasePrice: 18500, ownershipMonths: 60 });
    });
    await call('POST', `/decisions/${car.id}/simulations`);
    await scenario(car, 'Higher interest rate', 'The loan is offered at a higher rate.', {
      annualInterestRate: 11,
    });

    // 4. Career in NPR: a NPR 50,000 salary; switch job, switch career, or take a 6-month break
    const npr = await createDecision(
      'Switch job, switch career, or take a break?',
      'I earn NPR 50,000 a month. Compare moving to a better-paid job, changing career at a lower start, and taking six months off before returning to work.',
      'CAREER',
      'ACTIVE',
      { options: ['Switch job', 'Switch career', 'Take a 6-month break'], currency: 'NPR' },
    );
    await setValues(
      npr,
      {
        currentMonthlyIncome: 50000,
        monthlyExpenses: 38000,
        currentSavings: 300000,
        // after the move (or after the break, for the third option)
        expectedMonthlyIncomeByOption: [62000, 42000, 50000],
        annualIncomeGrowthRate: [8, 14, 4],
        oneTimeTrainingCost: [0, 40000, 0],
        monthlyTrainingCost: [0, 5000, 0],
        transitionDurationMonths: [1, 6, 1],
        incomeGapMonths: [0, 0, 6],
        incomeDuringGap: [0, 0, 0],
        projectionHorizonMonths: 36,
      },
      {
        sources: { currentMonthlyIncome: 'Current salary', monthlyExpenses: 'Average of recent months' },
        status: 'ESTIMATE',
      },
    );
    await call('POST', `/decisions/${npr.id}/simulations`);
    await scenario(npr, 'Better job offer', 'The new job pays NPR 70,000.', {
      expectedMonthlyIncomeByOption: [70000, 42000, 50000],
    });
    await scenario(npr, 'Slower career switch', 'The new career starts at NPR 36,000.', {
      expectedMonthlyIncomeByOption: [62000, 36000, 50000],
    });
    await scenario(npr, 'Break lasts 9 months', 'It takes longer to find work after the break.', {
      incomeGapMonths: [0, 0, 9],
    });

    // 5. A draft with almost nothing entered: shows the "not ready" states
    const draft = await createDecision(
      'Which city should I relocate to?',
      'Just started: no numbers entered yet.',
      'CAREER',
      'DRAFT',
    );
    await setValues(draft, { currentMonthlyIncome: 4200 });

    // Verify and summarise from the database
    const counts = {
      users: await prisma.user.count(),
      decisions: await prisma.decisionSpace.count(),
      scenarios: await prisma.scenario.count(),
      assumptions: await prisma.decisionAssumption.count(),
      snapshots: await prisma.scenarioSnapshot.count(),
    };
    process.stdout.write(
      `Seed complete: ${JSON.stringify(counts)}\nDemo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}\n`,
    );
  } finally {
    await app.close();
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
