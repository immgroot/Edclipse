const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
async function main() {
  const courses = await prisma.course.findMany({
    select: { id: true, title: true, priceMinor: true, accessDurationDays: true, status: true }
  });
  console.log(courses);
}
main().finally(() => prisma.$disconnect());
