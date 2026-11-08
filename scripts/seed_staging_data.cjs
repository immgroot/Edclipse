/**
 * EDCLIPSE — STAGING SYNTHETIC DATA SEEDER
 * Purpose: Populates the isolated staging PostgreSQL database with synthetic test accounts,
 * courses, lectures, and membership tiers matching DEC-028 & DEC-030 allowances.
 *
 * Governance: Master Rules 17 & 18.
 * ZERO PII INVARIANT: Under no circumstances should production user records, emails,
 * or live payment records be seeded. All data is purely synthetic.
 */

const { PrismaClient } = require('@prisma/client');

async function seedStaging() {
  const prisma = new PrismaClient();
  console.log('[STAGING SEED] Connecting to staging database...');

  try {
    // 1. Verify we are not connected to production
    const dbUrl = process.env.DATABASE_URL || '';
    if (dbUrl.includes('169.58.74.10') || dbUrl.includes('edclipse_prod')) {
      console.error('[CRITICAL ERROR] SAFETY INTERLOCK TRIPPED: DATABASE_URL points to production database!');
      process.exit(1);
    }
    console.log('[STAGING SEED] Database URL verified safe for staging operations.');

    // 2. Seed Synthetic Test Users
    const syntheticUsers = [
      {
        email: 'student.test@edclipse.com',
        name: 'Alex Rivera (Test Student)',
        role: 'STUDENT',
        status: 'ACTIVE',
        billingCountry: 'US',
        billingCurrency: 'USD',
      },
      {
        email: 'staff.test@edclipse.com',
        name: 'Morgan Vance (Test Staff)',
        role: 'STAFF',
        status: 'ACTIVE',
        billingCountry: 'GB',
        billingCurrency: 'USD',
      },
      {
        email: 'suspended.test@edclipse.com',
        name: 'Jordan Blake (Suspended Account)',
        role: 'STUDENT',
        status: 'SUSPENDED',
        billingCountry: 'US',
        billingCurrency: 'USD',
      },
      {
        email: 'expired.test@edclipse.com',
        name: 'Taylor Reed (Expired Entitlement)',
        role: 'STUDENT',
        status: 'ACTIVE',
        billingCountry: 'US',
        billingCurrency: 'USD',
      },
    ];

    console.log('[STAGING SEED] Seeding synthetic users...');
    for (const u of syntheticUsers) {
      await prisma.user.upsert({
        where: { email: u.email },
        update: {
          name: u.name,
          role: u.role,
          status: u.status,
          billingCountry: u.billingCountry,
          billingCurrency: u.billingCurrency,
        },
        create: {
          email: u.email,
          name: u.name,
          role: u.role,
          status: u.status,
          billingCountry: u.billingCountry,
          billingCurrency: u.billingCurrency,
        },
      });
      console.log(`  - Seeded user: ${u.email} (${u.role}, status: ${u.status})`);
    }

    // 3. Seed Synthetic Courses and Lectures
    console.log('[STAGING SEED] Seeding synthetic courses and lectures...');
    const course1 = await prisma.course.upsert({
      where: { slug: 'staging-course-web-dev' },
      update: {
        title: 'Modern Web Architecture (Staging Test Course)',
        description: 'Comprehensive test course for staging rehearsal and video playback verification.',
        published: true,
        priceUsd: 49.99,
        allowCredits: true,
      },
      create: {
        slug: 'staging-course-web-dev',
        title: 'Modern Web Architecture (Staging Test Course)',
        description: 'Comprehensive test course for staging rehearsal and video playback verification.',
        published: true,
        priceUsd: 49.99,
        allowCredits: true,
      },
    });
    console.log(`  - Seeded course: ${course1.slug} (ID: ${course1.id})`);

    // Add lectures: Lecture 1 (Free Preview), Lecture 2 (Protected)
    const lecture1 = await prisma.lecture.upsert({
      where: { id: 'staging-lec-001' },
      update: {
        courseId: course1.id,
        title: 'Module 1: Introduction & Architectural Overview (Free Preview)',
        slug: 'module-1-introduction',
        orderIndex: 1,
        isPreview: true,
        videoProvider: 'BUNNY',
        videoGuid: '00000000-0000-0000-0000-000000000001',
        durationSec: 360,
      },
      create: {
        id: 'staging-lec-001',
        courseId: course1.id,
        title: 'Module 1: Introduction & Architectural Overview (Free Preview)',
        slug: 'module-1-introduction',
        orderIndex: 1,
        isPreview: true,
        videoProvider: 'BUNNY',
        videoGuid: '00000000-0000-0000-0000-000000000001',
        durationSec: 360,
      },
    });
    console.log(`  - Seeded lecture: ${lecture1.title} (Free Preview: ${lecture1.isPreview})`);

    const lecture2 = await prisma.lecture.upsert({
      where: { id: 'staging-lec-002' },
      update: {
        courseId: course1.id,
        title: 'Module 2: Deep Dive into Resilient Systems (Protected Entitlement)',
        slug: 'module-2-deep-dive',
        orderIndex: 2,
        isPreview: false,
        videoProvider: 'BUNNY',
        videoGuid: '00000000-0000-0000-0000-000000000002',
        durationSec: 720,
      },
      create: {
        id: 'staging-lec-002',
        courseId: course1.id,
        title: 'Module 2: Deep Dive into Resilient Systems (Protected Entitlement)',
        slug: 'module-2-deep-dive',
        orderIndex: 2,
        isPreview: false,
        videoProvider: 'BUNNY',
        videoGuid: '00000000-0000-0000-0000-000000000002',
        durationSec: 720,
      },
    });
    console.log(`  - Seeded lecture: ${lecture2.title} (Free Preview: ${lecture2.isPreview})`);

    // 4. Seed Membership Tiers matching DEC-030 allowances
    console.log('[STAGING SEED] Seeding DEC-030 membership tiers...');
    const tiers = [
      { slug: 'explorer', name: 'Explorer', monthlyCredits: 1, maxActiveCourses: 1, priceUsd: 19.99 },
      { slug: 'scholar', name: 'Scholar', monthlyCredits: 2, maxActiveCourses: 1, priceUsd: 39.99 },
      { slug: 'master', name: 'Master', monthlyCredits: 5, maxActiveCourses: 3, priceUsd: 79.99 },
      { slug: 'lifetime', name: 'Lifetime', monthlyCredits: 8, maxActiveCourses: 5, priceUsd: 199.99 },
    ];

    for (const t of tiers) {
      await prisma.membershipTier.upsert({
        where: { slug: t.slug },
        update: {
          name: t.name,
          monthlyCredits: t.monthlyCredits,
          maxActiveCourses: t.maxActiveCourses,
          priceUsd: t.priceUsd,
          isActive: true,
        },
        create: {
          slug: t.slug,
          name: t.name,
          monthlyCredits: t.monthlyCredits,
          maxActiveCourses: t.maxActiveCourses,
          priceUsd: t.priceUsd,
          isActive: true,
        },
      });
      console.log(`  - Seeded tier: ${t.name} (Credits: ${t.monthlyCredits}, MaxCourses: ${t.maxActiveCourses})`);
    }

    console.log('[STAGING SEED] Database seeding completed successfully.');
  } catch (err) {
    console.error('[STAGING SEED ERROR]', err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

seedStaging();
