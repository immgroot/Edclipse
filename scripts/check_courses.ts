import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const courses = await prisma.course.findMany({
    select: {
      id: true,
      title: true,
      slug: true,
      priceMinor: true,
      status: true,
      _count: { select: { sections: true, enrollments: true } },
    },
  });
  console.log('COURSES COUNT:', courses.length);
  console.log('COURSES:', JSON.stringify(courses, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
