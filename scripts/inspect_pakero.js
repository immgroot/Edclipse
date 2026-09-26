const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    where: {
      OR: [
        { email: { contains: 'pakero' } },
        { name: { contains: 'pakero' } }
      ]
    },
    include: {
      enrollments: {
        include: { course: true }
      }
    }
  });

  console.log('Found users:', users.length);
  for (const u of users) {
    console.log({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      status: u.status,
      freeCourseAllowance: u.freeCourseAllowance,
      isUnlimitedFreeCourses: u.isUnlimitedFreeCourses,
      membershipType: u.membershipType,
      membershipStartedAt: u.membershipStartedAt,
      membershipExpiresAt: u.membershipExpiresAt,
      enrollments: u.enrollments.map(e => ({
        id: e.id,
        courseTitle: e.course?.title,
        enrollmentType: e.enrollmentType,
        status: e.status,
        consumesFreeSlot: e.consumesFreeSlot,
        grantedAt: e.grantedAt,
        expiresAt: e.expiresAt,
        grantedByAdminId: e.grantedByAdminId,
        paymentId: e.paymentId,
        notes: e.notes
      }))
    });
  }
}

main().catch(console.error).finally(() => prisma.$disconnect());
