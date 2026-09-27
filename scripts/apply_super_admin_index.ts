import { prisma } from "../src/lib/db";

async function main() {
  console.log("Applying PostgreSQL partial unique index for Exactly-One SUPER_ADMIN...");
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "unique_super_admin_idx" ON "User"("role") WHERE "role" = 'SUPER_ADMIN';
  `);
  console.log("✓ Partial unique index 'unique_super_admin_idx' successfully verified/created in Neon PostgreSQL.");
}

main().finally(() => prisma.$disconnect());
