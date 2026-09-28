import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const offers = await prisma.offer.findMany();
  const subs = await prisma.subscriptionPeriod.findMany({
    include: {
      user: { select: { id: true, email: true, membershipType: true, freeCourseAllowance: true } },
    }
  });
  const enrollmentsCount = await prisma.enrollment.count();
  const byEnrollmentStatus = await prisma.enrollment.groupBy({
    by: ['status'],
    _count: { id: true }
  });
  console.log('SUBS COUNT:', subs.length);
  console.log('SUBS:', JSON.stringify(subs, null, 2));
  console.log('ENROLLMENTS COUNT:', enrollmentsCount);
  console.log('ENROLLMENTS BY STATUS:', JSON.stringify(byEnrollmentStatus, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
