const { spawnSync } = require('child_process');

// 1. Inspect exact processes matching run_dlq_worker
let res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'ps aux | grep [r]un_dlq_worker || echo "NO_MATCH"'
], { encoding: 'utf-8', timeout: 15000 });

console.log('Processes matching [r]un_dlq_worker:');
console.log(res.stdout || res.stderr);

// 2. Direct psql queries via stdin (no escaping problems)
const sql = `
SELECT '1. Orders: ' || count(*) FROM "Order";
SELECT '2. PaymentAttempts: ' || count(*) FROM "PaymentAttempt";
SELECT '3. Enrollments: ' || count(*) FROM "Enrollment";
SELECT '4. SubscriptionPeriods: ' || count(*) FROM "SubscriptionPeriod";
SELECT '5. Users: ' || count(*) FROM "User";
SELECT '6. DLQ Jobs: ' || count(*) FROM "PaymentDeadLetterJob";
SELECT '7. Reconciliation Statements: ' || count(*) FROM "PaymentReconciliationStatement";
SELECT '8. Reconciliation Lines: ' || count(*) FROM "PaymentReconciliationLine";
SELECT '9. Settled Reconciliation Lines: ' || count(*) FROM "PaymentReconciliationLine" WHERE status = 'SETTLED';
SELECT '10. Recent Audit Logs: ' || count(*) FROM "PaymentAuditLog" WHERE "createdAt" > NOW() - INTERVAL '1 hour';
`;

res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  'docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod'
], { input: sql, encoding: 'utf-8', timeout: 15000 });

console.log('Database Counts:');
console.log(res.stdout || res.stderr);
