import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import { getTemplateForCategory } from '@whatif/contracts';
import { PasswordHasher } from '../apps/api/src/modules/auth/password-hasher';
import { variableSeed } from '../apps/api/src/modules/inputs/inputs.service';

/**
 * Idempotent, DEVELOPMENT ONLY. Creates a demo account with one sample decision so the dashboard is not empty.
 * Refuses to run in production or against a non-local database. Demo data is never created by the application.
 */
const DEMO_EMAIL = 'demo@whatif.local';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'local-demo-password';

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

async function main() {
  assertLocal();
  const prisma = new PrismaClient();
  try {
    await prisma.appMeta.upsert({
      where: { key: 'seed.last_run' },
      update: { value: new Date().toISOString() },
      create: { key: 'seed.last_run', value: new Date().toISOString() },
    });

    const user =
      (await prisma.user.findUnique({ where: { email: DEMO_EMAIL } })) ??
      (await prisma.user.create({
        data: {
          email: DEMO_EMAIL,
          displayName: 'Demo User',
          passwordHash: await new PasswordHasher().hash(DEMO_PASSWORD),
          emailVerifiedAt: new Date(),
          onboardingCompletedAt: new Date(),
        },
      }));

    const career = getTemplateForCategory('CAREER');
    const existing = await prisma.decisionSpace.count({ where: { ownerUserId: user.id } });
    if (existing === 0) {
      const created = await prisma.decisionSpace.create({
        data: {
          ownerUserId: user.id,
          title: 'Should I move into product design?',
          description: 'Sample decision: compare staying in my current role with transitioning.',
          category: 'CAREER',
          status: 'ACTIVE',
          templateId: career.id,
          templateVersion: career.version,
          options: {
            create: [
              { name: 'Stay in current role', sortOrder: 0 },
              { name: 'Transition to product design', sortOrder: 1 },
              { name: 'Retrain first, then transition', sortOrder: 2 },
            ],
          },
          factors: {
            create: [
              { name: 'Financial stability', weight: 9, direction: 'HIGHER_IS_BETTER', sortOrder: 0 },
              { name: 'Learning and growth', weight: 8, direction: 'HIGHER_IS_BETTER', sortOrder: 1 },
              { name: 'Commute time', factorType: 'NUMERIC', direction: 'LOWER_IS_BETTER', sortOrder: 2 },
            ],
          },
        },
      });
      await prisma.decisionVariable.createMany({ data: variableSeed(created.id, career.variables, null) });
    }
    process.stdout.write(`Seed complete. Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  process.stderr.write(`Seed failed: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
