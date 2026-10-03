import { prisma } from "../src/lib/db";

async function main() {
  console.log("Applying additive migration statements via Prisma...");

  await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isBreakGlassEligible" BOOLEAN NOT NULL DEFAULT false;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "StaffRole" ADD COLUMN IF NOT EXISTS "parentRoleId" TEXT;`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "StaffRole_parentRoleId_idx" ON "StaffRole"("parentRoleId");`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "StaffTeam" ADD COLUMN IF NOT EXISTS "assignmentStrategy" TEXT NOT NULL DEFAULT 'MANUAL';`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "StaffTeam" ADD COLUMN IF NOT EXISTS "roundRobinCursor" INTEGER NOT NULL DEFAULT 0;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SavedSupportView" ADD COLUMN IF NOT EXISTS "teamId" TEXT;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SavedSupportView" ADD COLUMN IF NOT EXISTS "scope" TEXT NOT NULL DEFAULT 'PERSONAL';`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "SavedSupportView_teamId_idx" ON "SavedSupportView"("teamId");`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "SlaPolicy" (
    "id" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "firstResponseMinutes" INTEGER NOT NULL DEFAULT 240,
    "resolutionMinutes" INTEGER NOT NULL DEFAULT 1440,
    "warningThresholdMinutes" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id")
  );`);
  await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "SlaPolicy_priority_key" ON "SlaPolicy"("priority");`);

  const countResult: any = await prisma.$queryRawUnsafe(`SELECT COUNT(*)::int as count FROM "SlaPolicy";`);
  const count = countResult[0]?.count || 0;
  if (count === 0) {
    await prisma.$executeRawUnsafe(`INSERT INTO "SlaPolicy" ("id", "priority", "firstResponseMinutes", "resolutionMinutes", "warningThresholdMinutes", "updatedAt")
      VALUES 
      ('sla_urgent', 'URGENT', 60, 240, 30, NOW()),
      ('sla_high', 'HIGH', 120, 720, 60, NOW()),
      ('sla_normal', 'NORMAL', 240, 1440, 120, NOW()),
      ('sla_low', 'LOW', 480, 2880, 240, NOW())
      ON CONFLICT ("priority") DO NOTHING;`);
    console.log("Seeded default SLA policies (URGENT, HIGH, NORMAL, LOW).");
  }

  console.log("Schema migration applied successfully to local database.");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
