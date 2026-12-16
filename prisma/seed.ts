import { PrismaClient } from '@prisma/client';

// Idempotent. Development data only — never run against production.
// User/decision demo data is added once those models exist (M02/M03).
async function main() {
  const prisma = new PrismaClient();
  try {
    await prisma.appMeta.upsert({
      where: { key: 'seed.last_run' },
      update: { value: new Date().toISOString() },
      create: { key: 'seed.last_run', value: new Date().toISOString() },
    });
    process.stdout.write('Seed complete.\n');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  process.stderr.write(`Seed failed: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
