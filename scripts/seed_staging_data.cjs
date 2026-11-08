/**
 * EDCLIPSE — STAGING SYNTHETIC DATA SEEDER
 * Purpose: Populates the isolated staging PostgreSQL database with synthetic test accounts,
 * courses, lectures, and membership tiers matching DEC-028 & DEC-030 allowances.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76B/76C - SEC-03 & SEC-05 Positive Staging Identity Verification).
 * ZERO PII INVARIANT: Under no circumstances should production user records, emails,
 * or live payment records be seeded. All data is purely synthetic.
 *
 * SEC-05 INVARIANT (Directive 76C):
 * 1. The seeder NEVER creates or mutates the database identity marker table (`_edclipse_environment_marker`).
 * 2. The marker MUST exist prior to seeding. If missing, the seeder fails closed immediately.
 * 3. Database bootstrap is strictly separated into `scripts/init_staging_db_marker.cjs`.
 */

const { PrismaClient } = require('@prisma/client');

const APPROVED_STAGING_HOSTS = ['staging_db', 'localhost', '127.0.0.1'];
const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];

/**
 * Positive Staging Identity Verifier (SEC-03 / SEC-05 Preflight).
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

/**
 * Strict Database Identity Marker Validator (SEC-05 - Directive 76C).
 * Queries the database to assert that `_edclipse_environment_marker` exists and
 * unambiguously certifies that the target database instance is dedicated to staging.
 *
 * FAILS CLOSED if:
 * - The marker table does not exist.
 * - The marker table is empty.
 * - Missing 'system_environment' record.
 * - Any marker row contains non-staging or malformed environment values.
 * - The database name in the marker contradicts the live engine's current database.
 *
 * ZERO DDL / ZERO WRITES: Does not create, modify, or insert into `_edclipse_environment_marker`.
 */
async function verifyDatabaseMarker(prisma, currentDb) {
  // Check if table exists
  let tableCheck;
  try {
    tableCheck = await prisma.$queryRawUnsafe(`
      SELECT to_regclass('public._edclipse_environment_marker') as table_exists;
    `);
  } catch (err) {
    throw new Error(`[SECURITY ERROR] Failed to query environment marker table: ${err.message}`);
  }

  const tableExists = tableCheck && tableCheck[0] && tableCheck[0].table_exists !== null;
  if (!tableExists) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Environment marker table '_edclipse_environment_marker' DOES NOT EXIST! ` +
      `The database must be explicitly bootstrapped via scripts/init_staging_db_marker.cjs before seeding. ` +
      `Automatic marker creation is disabled to prevent accidental execution against uninitialized or bridged production databases.`
    );
  }

  // Read existing markers
  let rows;
  try {
    rows = await prisma.$queryRawUnsafe(`
      SELECT marker_key, environment, database_name FROM _edclipse_environment_marker;
    `);
  } catch (err) {
    throw new Error(`[SECURITY ERROR] Failed to read environment marker rows: ${err.message}`);
  }

  if (!rows || rows.length === 0) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Environment marker table '_edclipse_environment_marker' is EMPTY! Missing environment identity record.`
    );
  }

  // Find system_environment marker
  const systemMarker = rows.find((r) => r.marker_key === 'system_environment');
  if (!systemMarker) {
    throw new Error(
      `[CRITICAL SECURITY REFUSAL] Missing 'system_environment' record in '_edclipse_environment_marker'. Malformed database identity!`
    );
  }

  // Verify all rows are consistently 'staging'
  for (const row of rows) {
    const envVal = (row.environment || '').trim().toLowerCase();
    if (envVal !== 'staging') {
      throw new Error(
        `[CRITICAL SECURITY REFUSAL] Contradictory or non-staging environment marker detected: '${row.environment}' (marker_key='${row.marker_key}')! Refusing to seed non-staging database.`
      );
    }
  }

  // Verify database_name in marker matches currentDb if recorded
  if (systemMarker.database_name) {
    const markerDb = systemMarker.database_name.trim().toLowerCase();
    if (markerDb !== currentDb.toLowerCase()) {
      throw new Error(
        `[CRITICAL SECURITY REFUSAL] Database name mismatch! Marker records '${markerDb}', but active database is '${currentDb}'. Refusing to seed.`
      );
    }
  }

  return { verified: true, environment: 'staging', databaseName: currentDb };
}

async function seedStaging() {
  console.log('[STAGING SEED] Initiating Positive Staging Identity Verification (SEC-03 & SEC-05)...');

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

    // 8. Independent Staging Environment Marker Table Check (SEC-05 Fail-Closed Verification)
    console.log('[STAGING SEED] Verifying independent environment marker table (fail-closed)...');
    await verifyDatabaseMarker(prisma, currentDb);
    console.log('[STAGING SEED] Independent staging marker confirmed (100% Verified). Proceeding to synthetic seed.\n');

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
        billingCountry: 'US',
        billingCurrency: 'USD',
      },
      {
        email: 'suspended.test@edclipse.com',
        name: 'Jordan Lee (Suspended Account)',
        role: 'STUDENT',
        status: 'SUSPENDED',
        billingCountry: 'PK',
        billingCurrency: 'PKR',
      },
      {
        email: 'reviewer.test@edclipse.com',
        name: 'Casey Quinn (QA Reviewer)',
        role: 'STUDENT',
        status: 'ACTIVE',
        billingCountry: 'IN',
        billingCurrency: 'INR',
      },
    ];

    console.log(`[STAGING SEED] Seeding ${syntheticUsers.length} synthetic user fixtures...`);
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
    }

    // 2. Synthetic Test Courses & Lectures (for Batch 3 Player & Storefront verification)
    console.log('[STAGING SEED] Seeding synthetic course and lecture fixtures...');
    const testCourse1 = await prisma.course.upsert({
      where: { slug: 'staging-course-web-dev' },
      update: {
        title: 'Modern Web Architecture with Next.js',
        description: 'Comprehensive guide to building modern enterprise applications.',
        price: 49.99,
        isPublished: true,
      },
      create: {
        title: 'Modern Web Architecture with Next.js',
        slug: 'staging-course-web-dev',
        description: 'Comprehensive guide to building modern enterprise applications.',
        price: 49.99,
        isPublished: true,
      },
    });

    const testCourse2 = await prisma.course.upsert({
      where: { slug: 'staging-course-cloud-native' },
      update: {
        title: 'Cloud-Native Systems and Microservices',
        description: 'In-depth exploration of resilient distributed architectures.',
        price: 79.99,
        isPublished: true,
      },
      create: {
        title: 'Cloud-Native Systems and Microservices',
        slug: 'staging-course-cloud-native',
        description: 'In-depth exploration of resilient distributed architectures.',
        price: 79.99,
        isPublished: true,
      },
    });

    // Seed Lectures for testCourse1: 1 Free Preview + 1 Protected (Entitled-only)
    await prisma.lecture.upsert({
      where: { id: 'staging-lec-01-preview' },
      update: {
        title: 'Introduction to Modern Architecture (Free Preview)',
        slug: 'module-1-introduction',
        duration: 360,
        isPreview: true,
        order: 1,
        courseId: testCourse1.id,
      },
      create: {
        id: 'staging-lec-01-preview',
        title: 'Introduction to Modern Architecture (Free Preview)',
        slug: 'module-1-introduction',
        duration: 360,
        isPreview: true,
        order: 1,
        courseId: testCourse1.id,
      },
    });

    await prisma.lecture.upsert({
      where: { id: 'staging-lec-02-protected' },
      update: {
        title: 'Deep Dive: State Management and Security (Protected)',
        slug: 'module-2-security-deep-dive',
        duration: 1200,
        isPreview: false,
        order: 2,
        courseId: testCourse1.id,
      },
      create: {
        id: 'staging-lec-02-protected',
        title: 'Deep Dive: State Management and Security (Protected)',
        slug: 'module-2-security-deep-dive',
        duration: 1200,
        isPreview: false,
        order: 2,
        courseId: testCourse1.id,
      },
    });

    // 3. Synthetic Membership Tiers (DEC-030 Allowances: Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5)
    console.log('[STAGING SEED] Seeding DEC-030 compliant membership tiers...');
    const membershipTiers = [
      {
        slug: 'starter',
        name: 'Starter Tier',
        priceMonthly: 0,
        priceYearly: 0,
        monthlyAllowance: 1,
        yearlyAllowance: 1,
        tierLevel: 0,
        features: JSON.stringify(['Community Access', '1 Course Credit/mo']),
      },
      {
        slug: 'core',
        name: 'Core Tier',
        priceMonthly: 19.99,
        priceYearly: 199.99,
        monthlyAllowance: 2,
        yearlyAllowance: 1,
        tierLevel: 1,
        features: JSON.stringify(['Core Library Access', '2 Course Credits/mo']),
      },
      {
        slug: 'plus',
        name: 'Plus Tier',
        priceMonthly: 39.99,
        priceYearly: 399.99,
        monthlyAllowance: 5,
        yearlyAllowance: 3,
        tierLevel: 2,
        features: JSON.stringify(['Full Catalog Access', '5 Course Credits/mo']),
      },
      {
        slug: 'elite',
        name: 'Elite Tier',
        priceMonthly: 79.99,
        priceYearly: 799.99,
        monthlyAllowance: 8,
        yearlyAllowance: 5,
        tierLevel: 3,
        features: JSON.stringify(['VIP Access', '8 Course Credits/mo', '1-on-1 Mentorship']),
      },
    ];

    for (const t of membershipTiers) {
      await prisma.membershipTier.upsert({
        where: { slug: t.slug },
        update: {
          name: t.name,
          priceMonthly: t.priceMonthly,
          priceYearly: t.priceYearly,
          monthlyAllowance: t.monthlyAllowance,
          yearlyAllowance: t.yearlyAllowance,
          tierLevel: t.tierLevel,
          features: t.features,
        },
        create: {
          slug: t.slug,
          name: t.name,
          priceMonthly: t.priceMonthly,
          priceYearly: t.priceYearly,
          monthlyAllowance: t.monthlyAllowance,
          yearlyAllowance: t.yearlyAllowance,
          tierLevel: t.tierLevel,
          features: t.features,
        },
      });
    }

    console.log('\n[STAGING SEED COMPLETE] All synthetic fixtures seeded successfully.');
    console.log('Summary: 4 Users, 2 Courses, 2 Lectures, 4 Membership Tiers.');
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  seedStaging().catch((err) => {
    console.error(`[FATAL SEED ERROR] ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  validateStagingIdentity,
  verifyDatabaseMarker,
  seedStaging,
  APPROVED_STAGING_HOSTS,
  APPROVED_STAGING_DB_NAMES,
};
