/**
 * EDCLIPSE — STAGING SYNTHETIC DATA SEEDER
 * Purpose: Populates the isolated staging PostgreSQL database with synthetic test accounts,
 * courses, lectures, and membership tiers matching DEC-028 & DEC-030 allowances.
 *
 * Governance: Master Rules 17 & 18 (Founder Directive 76B - SEC-03 Positive Staging Identity Verification).
 * ZERO PII INVARIANT: Under no circumstances should production user records, emails,
 * or live payment records be seeded. All data is purely synthetic.
 */

const { PrismaClient } = require('@prisma/client');

const APPROVED_STAGING_HOSTS = ['staging_db', 'localhost', '127.0.0.1'];
const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];

/**
 * Positive Staging Identity Verifier (SEC-03).
 * Validates environment markers, database URL host, and database name.
 * Throws a fatal error if any requirement is not met.
 */
function validateStagingIdentity(dbUrl, env = process.env) {
  // 1. Explicit Environment Marker Check
  if (env.EDCLIPSE_ENVIRONMENT !== 'staging') {
    throw new Error(
      `[SECURITY ERROR] Invalid EDCLIPSE_ENVIRONMENT: '${env.EDCLIPSE_ENVIRONMENT || ''}'. Must explicitly equal 'staging'.`
    );
  }

  // 2. Explicit Seed Confirmation Flag Check
  if (env.STAGING_ALLOW_SEED !== 'true') {
    throw new Error(
      `[SECURITY ERROR] Missing STAGING_ALLOW_SEED confirmation flag. Set STAGING_ALLOW_SEED=true to seed staging database.`
    );
  }

  // 3. Database URL Presence Check
  if (!dbUrl || typeof dbUrl !== 'string') {
    throw new Error('[SECURITY ERROR] Missing or invalid DATABASE_URL environment variable.');
  }

  // 4. Parse Database Host and Name
  let parsedUrl;
  try {
    parsedUrl = new URL(dbUrl);
  } catch (err) {
    throw new Error(`[SECURITY ERROR] DATABASE_URL is not a valid URL: ${err.message}`);
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const dbName = parsedUrl.pathname.replace(/^\//, '').split('?')[0];

  // 5. Approved Hostname Whitelist Assertion
  if (!APPROVED_STAGING_HOSTS.includes(hostname)) {
    throw new Error(
      `[SECURITY ERROR] Database host '${hostname}' is NOT an approved staging host! Approved hosts: ${APPROVED_STAGING_HOSTS.join(', ')}`
    );
  }

  // 6. Approved Database Name Whitelist Assertion
  if (!APPROVED_STAGING_DB_NAMES.includes(dbName)) {
    throw new Error(
      `[SECURITY ERROR] Database name '${dbName}' is NOT an approved staging database! Approved databases: ${APPROVED_STAGING_DB_NAMES.join(', ')}`
    );
  }

  return { hostname, dbName, verified: true };
}

async function seedStaging() {
  console.log('[STAGING SEED] Initiating Positive Staging Identity Verification (SEC-03)...');

  const dbUrl = process.env.DATABASE_URL || '';
  const validation = validateStagingIdentity(dbUrl, process.env);
  console.log(`[STAGING SEED] Preflight validated: Host='${validation.hostname}', DB='${validation.dbName}'.`);

  const prisma = new PrismaClient();

  try {
    // 7. Database Self-Identification Assertion (Direct Server Query)
    console.log('[STAGING SEED] Connecting to database to verify server identity...');
    const result = await prisma.$queryRawUnsafe('SELECT current_database() as current_db');
    const currentDb = result && result[0] ? result[0].current_db : null;

    if (!APPROVED_STAGING_DB_NAMES.includes(currentDb)) {
      throw new Error(
        `[SECURITY ERROR] Live PostgreSQL server reports current database as '${currentDb}'. Mismatch with approved staging databases!`
      );
    }
    console.log(`[STAGING SEED] Live database identity confirmed: '${currentDb}'`);

    // 8. Independent Staging Environment Marker Table Check
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS _edclipse_environment_marker (
        marker_key VARCHAR(64) PRIMARY KEY,
        environment VARCHAR(32) NOT NULL,
        verified_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Verify existing marker if present
    const existingMarkers = await prisma.$queryRawUnsafe(`
      SELECT environment FROM _edclipse_environment_marker WHERE marker_key = 'system_environment';
    `);

    if (existingMarkers && existingMarkers.length > 0) {
      const recordedEnv = existingMarkers[0].environment;
      if (recordedEnv !== 'staging') {
        throw new Error(
          `[CRITICAL ERROR] Database environment marker table contains '${recordedEnv}'! Refusing to seed non-staging database.`
        );
      }
    } else {
      await prisma.$executeRawUnsafe(`
        INSERT INTO _edclipse_environment_marker (marker_key, environment)
        VALUES ('system_environment', 'staging')
        ON CONFLICT (marker_key) DO UPDATE SET environment = 'staging';
      `);
      console.log('[STAGING SEED] Initialized staging environment marker in database.');
    }

    console.log('[STAGING SEED] Positive Staging Identity 100% Verified. Proceeding to synthetic seed.\n');

    // -------------------------------------------------------------------------
    // Synthetic Seed Data Only (Zero PII Invariant)
    // -------------------------------------------------------------------------

    // 1. Synthetic Test Users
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

    // 2. Synthetic Courses and Lectures (PART D - Video Asset Configuration)
    const previewGuid = process.env.BUNNY_STAGING_PREVIEW_GUID || '00000000-0000-0000-0000-000000000001';
    const protectedGuid = process.env.BUNNY_STAGING_PROTECTED_GUID || '00000000-0000-0000-0000-000000000002';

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

    const lecture1 = await prisma.lecture.upsert({
      where: { id: 'staging-lec-001' },
      update: {
        courseId: course1.id,
        title: 'Module 1: Introduction & Architectural Overview (Free Preview)',
        slug: 'module-1-introduction',
        orderIndex: 1,
        isPreview: true,
        videoProvider: 'BUNNY',
        videoGuid: previewGuid,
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
        videoGuid: previewGuid,
        durationSec: 360,
      },
    });
    console.log(`  - Seeded lecture: ${lecture1.title} (Free Preview: ${lecture1.isPreview}, GUID: ${previewGuid})`);

    const lecture2 = await prisma.lecture.upsert({
      where: { id: 'staging-lec-002' },
      update: {
        courseId: course1.id,
        title: 'Module 2: Deep Dive into Resilient Systems (Protected Entitlement)',
        slug: 'module-2-deep-dive',
        orderIndex: 2,
        isPreview: false,
        videoProvider: 'BUNNY',
        videoGuid: protectedGuid,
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
        videoGuid: protectedGuid,
        durationSec: 720,
      },
    });
    console.log(`  - Seeded lecture: ${lecture2.title} (Free Preview: ${lecture2.isPreview}, GUID: ${protectedGuid})`);

    // 3. Synthetic Membership Tiers (DEC-030 Quotas)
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

    console.log('\n[STAGING SEED] Synthetic database seeding completed successfully (100% Isolated).');
  } catch (err) {
    console.error('\n[STAGING SEED ERROR]', err.message);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  seedStaging();
}

module.exports = { seedStaging, validateStagingIdentity, APPROVED_STAGING_HOSTS, APPROVED_STAGING_DB_NAMES };
