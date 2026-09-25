const fs = require('fs');
const bcrypt = require('bcryptjs');

const envContent = fs.readFileSync('e:/AI Ideas/Udemy AI Website/.env', 'utf-8');
for (const rawLine of envContent.split('\n')) {
  const line = rawLine.replace(/\r/g, '').trim();
  if (line && !line.startsWith('#')) {
    const idx = line.indexOf('=');
    if (idx !== -1) {
      const key = line.slice(0, idx).trim();
      let val = line.slice(idx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }
}

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function migrate() {
  console.log('--- Starting Safe User & Enrollment Migration ---');

  const now = new Date();
  const in45Days = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
  const in90Days = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

  const course = await prisma.course.findFirst({
    where: { slug: 'learn-ethical-hacking-from-scratch' }
  });

  if (!course) {
    console.warn('Warning: course learn-ethical-hacking-from-scratch not found');
  } else {
    console.log(`Found course: "${course.title}" (${course.id})`);
  }

  // 1. Admin migration
  const adminHash = await bcrypt.hash('admin123', 10);
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  if (admin) {
    await prisma.user.update({
      where: { id: admin.id },
      data: {
        email: admin.email || 'admin@vaultlearn.local',
        passwordHash: admin.passwordHash || adminHash,
        status: 'ACTIVE',
        sessionVersion: admin.sessionVersion || 1,
        membershipType: 'UNLIMITED',
        membershipStartedAt: admin.membershipStartedAt || now,
        freeCourseAllowance: 999,
        isUnlimitedFreeCourses: true,
      }
    });
    console.log(`✓ Admin user migrated: ${admin.id} (${admin.name}) -> admin@vaultlearn.local`);

    if (course) {
      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId: admin.id, courseId: course.id } },
        create: {
          userId: admin.id,
          courseId: course.id,
          enrollmentType: 'ADMIN_COMPLIMENTARY',
          isUnlimited: true,
          status: 'ACTIVE',
          consumesFreeSlot: false,
          notes: 'Admin default access',
        },
        update: {
          status: 'ACTIVE',
          isUnlimited: true,
        }
      });
      console.log(`✓ Admin enrolled in course: ${course.id}`);
    }
  }

  // 2. Student 1 migration (has 5 progress records)
  const student1Hash = await bcrypt.hash('student123', 10);
  const student1 = await prisma.user.findFirst({ where: { name: 'Student Learner' } });
  if (student1) {
    await prisma.user.update({
      where: { id: student1.id },
      data: {
        email: student1.email || 'student1@vaultlearn.local',
        passwordHash: student1.passwordHash || student1Hash,
        status: 'ACTIVE',
        sessionVersion: student1.sessionVersion || 1,
        membershipType: 'NORMAL',
        membershipStartedAt: student1.membershipStartedAt || now,
        membershipExpiresAt: student1.membershipExpiresAt || in45Days,
        freeCourseAllowance: 5,
        isUnlimitedFreeCourses: false,
      }
    });
    console.log(`✓ Student 1 migrated: ${student1.id} (${student1.name}) -> student1@vaultlearn.local`);

    if (course) {
      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId: student1.id, courseId: course.id } },
        create: {
          userId: student1.id,
          courseId: course.id,
          enrollmentType: 'FREE_ALLOWANCE',
          expiresAt: in90Days,
          isUnlimited: false,
          status: 'ACTIVE',
          consumesFreeSlot: true,
          notes: 'Migrated free allowance enrollment',
        },
        update: {
          status: 'ACTIVE',
        }
      });
      console.log(`✓ Student 1 enrolled in course: ${course.id} (preserving progress)`);
    }
  }

  // 3. Student 2 migration
  const student2Hash = await bcrypt.hash('student456', 10);
  const student2 = await prisma.user.findFirst({ where: { name: 'Student 2' } });
  if (student2) {
    await prisma.user.update({
      where: { id: student2.id },
      data: {
        email: student2.email || 'student2@vaultlearn.local',
        passwordHash: student2.passwordHash || student2Hash,
        status: 'ACTIVE',
        sessionVersion: student2.sessionVersion || 1,
        membershipType: 'NORMAL',
        membershipStartedAt: student2.membershipStartedAt || now,
        membershipExpiresAt: student2.membershipExpiresAt || in45Days,
        freeCourseAllowance: 5,
        isUnlimitedFreeCourses: false,
      }
    });
    console.log(`✓ Student 2 migrated: ${student2.id} (${student2.name}) -> student2@vaultlearn.local`);

    if (course) {
      await prisma.enrollment.upsert({
        where: { userId_courseId: { userId: student2.id, courseId: course.id } },
        create: {
          userId: student2.id,
          courseId: course.id,
          enrollmentType: 'FREE_ALLOWANCE',
          expiresAt: in90Days,
          isUnlimited: false,
          status: 'ACTIVE',
          consumesFreeSlot: true,
          notes: 'Migrated free allowance enrollment',
        },
        update: {
          status: 'ACTIVE',
        }
      });
      console.log(`✓ Student 2 enrolled in course: ${course.id}`);
    }
  }

  console.log('--- Migration Finished Successfully ---');
}

migrate()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
