/**
 * Data retention enforcement script (Issue #2097).
 *
 * Soft-deletes records older than the configured retention period for models
 * that support soft-deletion (`deletedAt`). Intended to be run on a schedule
 * (e.g. nightly cron) for compliance.
 *
 * Usage (dry-run): npx ts-node -r tsconfig-paths/register src/scripts/enforce-data-retention.ts --dry-run
 * Usage (apply):   npx ts-node -r tsconfig-paths/register src/scripts/enforce-data-retention.ts
 *
 * Env:
 *   RETENTION_DAYS   retention period in days (default 90)
 *   RETENTION_MODELS comma-separated model keys (default claim,vote,policy)
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const RETENTION_DAYS = Number(process.env.RETENTION_DAYS ?? 90);
const DRY_RUN = process.argv.includes('--dry-run');
const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

// Model -> where clause for records older than cutoff that aren't already soft-deleted.
const targets: Record<string, () => Promise<{ count: number }>> = {
  claim: () =>
    prisma.$queryRawUnsafe<{ count: string }[]>(
      `SELECT COUNT(*)::int AS count FROM "Claim" WHERE "deletedAt" IS NULL AND "createdAt" < $1`,
      cutoff,
    ).then((r) => ({ count: Number(r[0]?.count ?? 0) })),
  vote: () =>
    prisma.$queryRawUnsafe<{ count: string }[]>(
      `SELECT COUNT(*)::int AS count FROM "Vote" WHERE "deletedAt" IS NULL AND "createdAt" < $1`,
      cutoff,
    ).then((r) => ({ count: Number(r[0]?.count ?? 0) })),
  policy: () =>
    prisma.$queryRawUnsafe<{ count: string }[]>(
      `SELECT COUNT(*)::int AS count FROM "Policy" WHERE "deletedAt" IS NULL AND "createdAt" < $1`,
      cutoff,
    ).then((r) => ({ count: Number(r[0]?.count ?? 0) })),
};

async function purge(model: string, fn: () => Promise<{ count: number }>) {
  const { count } = await fn();
  if (count === 0) {
    console.log(`[retention] ${model}: no records older than ${RETENTION_DAYS} days`);
    return;
  }
  console.log(
    `[retention] ${model}: ${count} record(s) older than ${RETENTION_DAYS} days${
      DRY_RUN ? ' (dry-run, would soft-delete)' : ''
    }`,
  );
  if (!DRY_RUN) {
    const updatedAt = new Date();
    await prisma.$queryRawUnsafe(
      `UPDATE "${model.charAt(0).toUpperCase() + model.slice(1)}" SET "deletedAt" = $1, "updatedAt" = $2 WHERE "deletedAt" IS NULL AND "createdAt" < $3`,
      updatedAt,
      updatedAt,
      cutoff,
    );
  }
}

async function run() {
  const models = (process.env.RETENTION_MODELS ?? 'claim,vote,policy')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  console.log(
    `[enforce-data-retention] cutoff=${cutoff.toISOString()} retention=${RETENTION_DAYS} days dry-run=${DRY_RUN}`,
  );

  for (const model of models) {
    const fn = targets[model];
    if (!fn) {
      console.error(`[retention] unknown model: ${model}`);
      process.exit(1);
    }
    await purge(model, fn);
  }

  await prisma.$disconnect();
}

run().catch((err) => {
  console.error('[retention] error:', err);
  process.exit(1);
});
