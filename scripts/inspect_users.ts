import { prisma } from "../src/lib/db";

async function main() {
  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      role: true,
      name: true,
      status: true,
      mfaEnabled: true,
      createdAt: true,
    },
  });
  console.log("Database Users Count:", users.length);
  console.log(JSON.stringify(users, null, 2));
}

main().finally(() => prisma.$disconnect());
