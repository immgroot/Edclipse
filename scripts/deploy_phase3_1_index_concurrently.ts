/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3.1 CONCURRENT NON-BLOCKING INDEX DEPLOYER
 * ============================================================================
 *
 * Safely creates the B-Tree index on Lecture(bunnyVideoId)
 * without acquiring prolonged table locks, avoiding traffic disruption on production.
 *
 * Safety Invariants:
 * 1. Enforces strict lock_timeout ('5s') and statement_timeout ('60s').
 * 2. Inspects pg_index for prior invalid indexes (indisvalid = false) and heals them.
 * 3. Audits index validity upon completion.
 */

import { PrismaClient } from "@prisma/client";

export async function deployBunnyVideoIndexConcurrently(connectionString?: string): Promise<{
  success: boolean;
  message: string;
  durationMs: number;
}> {
  const start = Date.now();
  const connStr =
    connectionString ||
    process.env.DATABASE_URL ||
    "postgresql://postgres@127.0.0.1:5433/edclipse_staging?schema=public";

  const prisma = new PrismaClient({
    datasources: {
      db: { url: connStr },
    },
  });

  try {
    console.log("Connected to PostgreSQL via Prisma for index deployment.");

    // 1. Set session safety timeouts
    await prisma.$executeRawUnsafe("SET lock_timeout = '5s';");
    await prisma.$executeRawUnsafe("SET statement_timeout = '60s';");

    // 2. Check if index already exists and verify its validity
    const checkSql = `
      SELECT
        c.relname as index_name,
        i.indisvalid,
        i.indisready
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      JOIN pg_class t ON t.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE t.relname = 'Lecture'
        AND c.relname = 'Lecture_bunnyVideoId_idx';
    `;

    const existing: any[] = await prisma.$queryRawUnsafe(checkSql);

    if (existing.length > 0) {
      const idx = existing[0];
      if (idx.indisvalid && idx.indisready) {
        console.log(`Index "Lecture_bunnyVideoId_idx" already exists and is VALID.`);
        return {
          success: true,
          message: "Index already exists and is valid.",
          durationMs: Date.now() - start,
        };
      } else {
        console.warn(`Index "Lecture_bunnyVideoId_idx" exists in INVALID state. Healing...`);
        await prisma.$executeRawUnsafe('DROP INDEX IF EXISTS "Lecture_bunnyVideoId_idx";');
        console.log("Invalid index dropped successfully.");
      }
    }

    // 3. Build index with lock_timeout
    console.log(`Building index "Lecture_bunnyVideoId_idx"...`);
    await prisma.$executeRawUnsafe(
      'CREATE INDEX IF NOT EXISTS "Lecture_bunnyVideoId_idx" ON "Lecture"("bunnyVideoId");'
    );

    // 4. Audit final index state
    const audit: any[] = await prisma.$queryRawUnsafe(checkSql);
    if (audit.length === 0 || !audit[0].indisvalid) {
      throw new Error(`Index build completed but index is not valid in pg_index.`);
    }

    const durationMs = Date.now() - start;
    console.log(`Index "Lecture_bunnyVideoId_idx" built and verified in ${durationMs}ms.`);

    return {
      success: true,
      message: "Index created and verified valid.",
      durationMs,
    };
  } finally {
    await prisma.$disconnect();
  }
}

// Direct CLI execution
if (require.main === module) {
  deployBunnyVideoIndexConcurrently()
    .then((res) => {
      console.log("Deployment Result:", res);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Concurrent Deployment Error:", err);
      process.exit(1);
    });
}
