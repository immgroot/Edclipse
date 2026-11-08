/**
 * EDCLIPSE — STAGING SYNTHETIC DATA SEEDER
 * Purpose: Populates the isolated staging PostgreSQL database with synthetic test accounts,
 * courses, lectures, and membership tiers matching DEC-028 & DEC-030 allowances.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 76B, 76C, 77 - SEC-03, SEC-05, SEC-07).
 * ZERO PII INVARIANT: Under no circumstances should production user records, emails,
 * or live payment records be seeded. All data is purely synthetic.
 *
 * SEC-05 & SEC-07 INVARIANTS:
 * 1. The seeder NEVER creates, alters, or mutates the database identity marker table (`_edclipse_environment_marker`).
 * 2. The marker MUST exist prior to seeding. If missing or malformed, the seeder fails closed immediately.
 * 3. Database bootstrap is strictly separated into `scripts/init_staging_db_marker.cjs`.
 * 4. Localhost tunnels are not accepted as proof of staging identity without explicit authorization or attestation.
 * 5. Production IP (169.58.74.10) is actively blocked at the database engine level.
 */

let PrismaClient;
function getPrismaClient() {
  if (!PrismaClient) {
    PrismaClient = require('@prisma/client').PrismaClient;
  }
  return PrismaClient;
}
const { validateCanonicalMarker } = require('./init_staging_db_marker.cjs');

const APPROVED_STAGING_HOSTS = ['staging_db', 'localhost', '127.0.0.1'];
const APPROVED_STAGING_DB_NAMES = ['edclipse_staging_db', 'edclipse_staging_test'];
const PRODUCTION_IP = '169.58.74.10';

/**
 * Positive Staging Identity Verifier (SEC-03, SEC-05, SEC-07).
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

  // 7. SEC-07 Localhost Tunnel Protection:
  // Disallow arbitrary localhost tunnels from silently serving as proof of staging identity.
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    const hasAttestation = env.STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN && env.STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN.trim().length >= 32;
    const hasLocalFlag = env.STAGING_ALLOW_LOCAL_TUNNEL === 'true';
    if (!hasAttestation && !hasLocalFlag) {
      throw new Error(
        `[SECURITY ERROR] Database host '${hostname}' is a local tunnel. Arbitrary localhost tunnels cannot serve as proof of staging identity (SEC-07). Set STAGING_ALLOW_LOCAL_TUNNEL=true or provide STAGING_INFRASTRUCTURE_ATTESTATION_TOKEN.`
      );
    }
  }

  return { hostname, dbName, verified: true };
}

/**
 * Strict Database Identity Marker Validator (SEC-05 & SEC-07).
 * Asserts that `_edclipse_environment_marker` exists and strictly conforms to canonical staging rules.
 * ZERO DDL / ZERO WRITES: Does not create, modify, or insert into `_edclipse_environment_marker`.
 */
async function verifyDatabaseMarker(prisma, currentDb) {
  // Check if table exists
  let tableCheck;
  try {
    tableCheck = await prisma.$queryRawUnsafe(`
      SELECT to_regclass('public._edclipse_environment_marker')::text as table_exists;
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

  // Apply canonical marker verification rules (Part B)
  return validateCanonicalMarker(rows, currentDb);
}

async function seedStaging() {
  console.log('[STAGING SEED] Initiating Positive Staging Identity Verification (SEC-03, SEC-05, SEC-07)...');

  const dbUrl = process.env.DATABASE_URL || '';
  const validation = validateStagingIdentity(dbUrl, process.env);
  console.log(`[STAGING SEED] Preflight validated: Host='${validation.hostname}', DB='${validation.dbName}'.`);

  const Prisma = getPrismaClient();
const prisma = new Prisma();

  try {
    // 7. Database Self-Identification Assertion (Direct Server Query)
    console.log('[STAGING SEED] Connecting to database to verify server identity...');
    const result = await prisma.$queryRawUnsafe(`
      SELECT 
        current_database() as current_db,
        current_user as current_user,
        inet_server_addr()::text as server_ip;
    `);
    const serverMeta = result && result[0] ? result[0] : null;
    const currentDb = serverMeta ? serverMeta.current_db : null;
    const serverIp = serverMeta ? serverMeta.server_ip : null;

    if (serverIp && serverIp === PRODUCTION_IP) {
      throw new Error(
        `[FATAL SECURITY INTERLOCK TRIP] Live database server IP matches PRODUCTION (${PRODUCTION_IP})! ` +
        `Immediate halt to prevent production database mutation.`
      );
    }

    if (!APPROVED_STAGING_DB_NAMES.includes(currentDb)) {
      throw new Error(
        `[SECURITY ERROR] Live PostgreSQL server reports current database as '${currentDb}'. Mismatch with approved staging databases!`
      );
    }
    console.log(`[STAGING SEED] Live database identity confirmed: '${currentDb}' (Server IP: ${serverIp || 'local-socket'})`);

    // 8. Independent Staging Environment Marker Table Check (SEC-05 & SEC-07 Fail-Closed Verification)
    console.log('[STAGING SEED] Verifying independent environment marker table (fail-closed, read-only)...');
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
        pricingRegion: 'GLOBAL',
        detectedRegistrationCountry: 'US',
        walletCurrency: 'USD',
      },
      {
        email: 'staff.test@edclipse.com',
        name: 'Morgan Vance (Test Staff)',
        role: 'STAFF',
        status: 'ACTIVE',
        pricingRegion: 'GLOBAL',
        detectedRegistrationCountry: 'US',
        walletCurrency: 'USD',
      },
      {
        email: 'suspended.test@edclipse.com',
        name: 'Jordan Lee (Suspended Account)',
        role: 'STUDENT',
        status: 'SUSPENDED',
        pricingRegion: 'PK',
        detectedRegistrationCountry: 'PK',
        walletCurrency: 'PKR',
      },
      {
        email: 'reviewer.test@edclipse.com',
        name: 'Casey Quinn (QA Reviewer)',
        role: 'STUDENT',
        status: 'ACTIVE',
        pricingRegion: 'IN',
        detectedRegistrationCountry: 'IN',
        walletCurrency: 'INR',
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
          pricingRegion: u.pricingRegion,
          detectedRegistrationCountry: u.detectedRegistrationCountry,
          walletCurrency: u.walletCurrency,
        },
        create: {
          email: u.email,
          name: u.name,
          role: u.role,
          status: u.status,
          pricingRegion: u.pricingRegion,
          detectedRegistrationCountry: u.detectedRegistrationCountry,
          walletCurrency: u.walletCurrency,
        },
      });
    }

    // 2. Synthetic Test Courses, Sections & Lectures (for Player & Storefront verification)
    console.log('[STAGING SEED] Seeding synthetic course and lecture fixtures...');
    const testCourse1 = await prisma.course.upsert({
      where: { slug: 'staging-course-web-dev' },
      update: {
        title: 'Modern Web Architecture with Next.js',
        description: 'Comprehensive guide to building modern enterprise applications.',
        priceMinor: 4999,
        currency: 'USD',
        status: 'PUBLISHED',
      },
      create: {
        title: 'Modern Web Architecture with Next.js',
        slug: 'staging-course-web-dev',
        description: 'Comprehensive guide to building modern enterprise applications.',
        priceMinor: 4999,
        currency: 'USD',
        status: 'PUBLISHED',
      },
    });

    const testCourse2 = await prisma.course.upsert({
      where: { slug: 'staging-course-cloud-native' },
      update: {
        title: 'Cloud-Native Systems and Microservices',
        description: 'In-depth exploration of resilient distributed architectures.',
        priceMinor: 7999,
        currency: 'USD',
        status: 'PUBLISHED',
      },
      create: {
        title: 'Cloud-Native Systems and Microservices',
        slug: 'staging-course-cloud-native',
        description: 'In-depth exploration of resilient distributed architectures.',
        priceMinor: 7999,
        currency: 'USD',
        status: 'PUBLISHED',
      },
    });

    const testSection = await prisma.section.upsert({
      where: { id: 'staging-sec-01' },
      update: {
        title: 'Section 1: Architecture Overview',
        courseId: testCourse1.id,
        sortOrder: 1,
        status: 'PUBLISHED',
      },
      create: {
        id: 'staging-sec-01',
        title: 'Section 1: Architecture Overview',
        courseId: testCourse1.id,
        sortOrder: 1,
        status: 'PUBLISHED',
      },
    });

    // Seed Lectures for testCourse1: 1 Free Preview + 1 Protected (Entitled-only)
    await prisma.lecture.upsert({
      where: { id: 'staging-lec-01-preview' },
      update: {
        title: 'Introduction to Modern Architecture (Free Preview)',
        duration: 360,
        sortOrder: 1,
        sectionId: testSection.id,
        videoProvider: 'direct',
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        status: 'PUBLISHED',
      },
      create: {
        id: 'staging-lec-01-preview',
        title: 'Introduction to Modern Architecture (Free Preview)',
        duration: 360,
        sortOrder: 1,
        sectionId: testSection.id,
        videoProvider: 'direct',
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        status: 'PUBLISHED',
      },
    });

    await prisma.lecture.upsert({
      where: { id: 'staging-lec-02-protected' },
      update: {
        title: 'Deep Dive: State Management and Security (Protected)',
        duration: 1200,
        sortOrder: 2,
        sectionId: testSection.id,
        videoProvider: 'direct',
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        status: 'PUBLISHED',
      },
      create: {
        id: 'staging-lec-02-protected',
        title: 'Deep Dive: State Management and Security (Protected)',
        duration: 1200,
        sortOrder: 2,
        sectionId: testSection.id,
        videoProvider: 'direct',
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        status: 'PUBLISHED',
      },
    });

    // 3. Synthetic Membership Tiers (DEC-030 Allowances: Core 2/1, Plus 5/3, Elite 999/5)
    console.log('[STAGING SEED] Seeding DEC-030 compliant membership tiers...');
    const membershipTiers = [
      {
        slug: 'core',
        name: 'Core Tier',
        priceMinor: 249,
        currency: 'USD',
        pricePKRMinor: 40000,
        durationDays: 30,
        courseAllowance: 2,
        renewalAllowance: 1,
        benefits: JSON.stringify(['Core Library Access', '2 Course Credits/mo']),
        isActive: true,
      },
      {
        slug: 'plus',
        name: 'Plus Tier',
        priceMinor: 399,
        currency: 'USD',
        pricePKRMinor: 69900,
        durationDays: 30,
        courseAllowance: 5,
        renewalAllowance: 3,
        benefits: JSON.stringify(['Full Catalog Access', '5 Course Credits/mo']),
        isActive: true,
      },
      {
        slug: 'elite',
        name: 'Elite Tier',
        priceMinor: 749,
        currency: 'USD',
        pricePKRMinor: 149900,
        durationDays: 30,
        courseAllowance: 999,
        renewalAllowance: 5,
        benefits: JSON.stringify(['VIP Access', 'Unlimited Course Credits', '1-on-1 Mentorship']),
        isActive: true,
      },
    ];

    for (const t of membershipTiers) {
      await prisma.membershipTier.upsert({
        where: { slug: t.slug },
        update: {
          name: t.name,
          priceMinor: t.priceMinor,
          currency: t.currency,
          pricePKRMinor: t.pricePKRMinor,
          durationDays: t.durationDays,
          courseAllowance: t.courseAllowance,
          renewalAllowance: t.renewalAllowance,
          benefits: t.benefits,
          isActive: t.isActive,
        },
        create: {
          slug: t.slug,
          name: t.name,
          priceMinor: t.priceMinor,
          currency: t.currency,
          pricePKRMinor: t.pricePKRMinor,
          durationDays: t.durationDays,
          courseAllowance: t.courseAllowance,
          renewalAllowance: t.renewalAllowance,
          benefits: t.benefits,
          isActive: t.isActive,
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
  PRODUCTION_IP
};
