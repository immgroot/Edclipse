const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "trialDurationValue" integer DEFAULT 3;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SiteSetting" ADD COLUMN IF NOT EXISTS "trialDurationUnit" text DEFAULT 'DAYS';`);
  const cols = await prisma.$queryRaw`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'SiteSetting' AND column_name LIKE 'trial%'
    ORDER BY column_name;
  `;
  console.log("Trial columns in Neon:", JSON.stringify(cols, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
