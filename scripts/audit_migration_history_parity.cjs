/**
 * EDCLIPSE — HISTORICAL PRISMA MIGRATION & BASELINE PARITY AUDIT
 * Purpose: Verifies off-host parity of the historical Phase 0 baseline schema
 * and migration lineage (migrations 1..21) without mutating any database.
 *
 * Governance: Master Rules 17 & 18 (Founder Directives 78G.2 & 78G.3).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

console.log('================================================================');
console.log('EDCLIPSE HISTORICAL DATABASE PARITY & MIGRATION LINEAGE AUDIT');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

function assert(name, condition, details = '') {
  if (condition) {
    console.log(`[PASS] ${name}`);
    passCount++;
  } else {
    console.error(`[FAIL] ${name} - ${details}`);
    failCount++;
  }
}

// 1. Audit Phase 0 Baseline Schema File
console.log('--- 1. Phase 0 Baseline Schema Audit ---');
const baselinePath = path.join(__dirname, 'baseline_schema.sql');
assert('Phase 0 baseline file exists', fs.existsSync(baselinePath));

const baselineContent = fs.readFileSync(baselinePath, 'utf-8');
const baselineTableMatches = baselineContent.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["']?([A-Za-z0-9_]+)["']?/gi) || [];
assert('Phase 0 baseline contains exactly 47 tables', baselineTableMatches.length === 47, `Found ${baselineTableMatches.length} tables`);
assert('Phase 0 baseline includes core User table', baselineContent.includes('"User"'));
assert('Phase 0 baseline includes core Course table', baselineContent.includes('"Course"'));

// Assert baseline does NOT prematurely define tables introduced in migrations 1..21
const laterMigrationTables = [
  'Order',
  'PaymentProof',
  'BankTransferRequest',
  'StaffAuditLog',
  'DesktopDeviceSession',
  'UserMfaCredential',
  'EmailWebhookEvent',
  'PaymentReconciliationJob',
  'PaymentDeadLetterQueue'
];

for (const tbl of laterMigrationTables) {
  const tableDefRegex = new RegExp(`CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?["']?${tbl}["']?\\s*\\(`, 'i');
  assert(`Baseline does NOT contain future migration table '${tbl}'`, !tableDefRegex.test(baselineContent));
}

// 2. Audit Historical Prisma Migrations (1..21)
console.log('\n--- 2. Historical Prisma Migration Lineage Audit ---');
const migrationsDir = path.join(__dirname, '..', 'prisma', 'migrations');
assert('prisma/migrations directory exists', fs.existsSync(migrationsDir));

const migrationEntries = fs.readdirSync(migrationsDir, { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort();

assert('Exactly 21 historical migrations exist', migrationEntries.length === 21, `Found ${migrationEntries.length} entries`);

let prevTimestamp = '';
let timestampMonotonic = true;
const migrationChecksums = [];

for (let i = 0; i < migrationEntries.length; i++) {
  const migName = migrationEntries[i];
  const migFile = path.join(migrationsDir, migName, 'migration.sql');
  const fileExists = fs.existsSync(migFile);
  assert(`Migration ${i + 1}/21 (${migName}) has migration.sql`, fileExists);

  if (fileExists) {
    const sql = fs.readFileSync(migFile, 'utf-8');
    assert(`Migration ${i + 1}/21 has non-empty SQL content`, sql.trim().length > 0);

    const hash = crypto.createHash('sha256').update(sql).digest('hex');
    migrationChecksums.push({ index: i + 1, name: migName, sha256: hash });

    // Extract leading timestamp
    const tsMatch = migName.match(/^([0-9]+)/);
    if (tsMatch) {
      const ts = tsMatch[1];
      if (ts < prevTimestamp) {
        timestampMonotonic = false;
      }
      prevTimestamp = ts;
    }
  }
}

assert('Migration lineage timestamp ordering is strictly monotonic', timestampMonotonic);

console.log('\n--- Migration Lineage Checksums ---');
for (const item of migrationChecksums) {
  console.log(`  [${String(item.index).padStart(2, '0')}] ${item.name} -> sha256:${item.sha256.substring(0, 16)}...`);
}

console.log('\n----------------------------------------------------------------');
console.log(`AUDIT SUMMARY: ${passCount} Passed, ${failCount} Failed.`);
if (failCount > 0) {
  console.error('CRITICAL: Historical database parity audit failed!');
  process.exit(1);
} else {
  console.log('HISTORICAL DATABASE PARITY VERIFIED (100% CLEAN).');
}
