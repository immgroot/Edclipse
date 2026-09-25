const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  const result = await prisma.user.updateMany({
    where: {
      status: "ACTIVE",
      emailVerifiedAt: null,
    },
    data: {
      emailVerifiedAt: new Date(),
    },
  });
  console.log(`Backfilled emailVerifiedAt for ${result.count} existing active users.`);
}

main()
  .catch((err) => console.error(err))
  .finally(() => prisma.$disconnect());
