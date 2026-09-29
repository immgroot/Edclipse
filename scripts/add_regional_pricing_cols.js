const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log("Applying additive regional pricing columns...");
  
  await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pricingRegion" text DEFAULT 'GLOBAL';`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "detectedRegistrationCountry" text;`);
  
  await prisma.$executeRawUnsafe(`ALTER TABLE "Course" ADD COLUMN IF NOT EXISTS "pricePKRMinor" integer;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "Course" ADD COLUMN IF NOT EXISTS "priceINRMinor" integer;`);
  
  await prisma.$executeRawUnsafe(`ALTER TABLE "MembershipTier" ADD COLUMN IF NOT EXISTS "pricePKRMinor" integer;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "MembershipTier" ADD COLUMN IF NOT EXISTS "priceINRMinor" integer;`);
  
  await prisma.$executeRawUnsafe(`ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "pricingRegion" text;`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "regionalRuleSnapshot" text;`);
  
  console.log("Regional pricing columns applied successfully.");
}

main()
  .catch((err) => {
    console.error("Migration script error:", err.message);
  })
  .finally(() => prisma.$disconnect());
