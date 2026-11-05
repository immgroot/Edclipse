const { spawnSync } = require('child_process');
const fs = require('fs');

const isVPS = fs.existsSync('/home/edclipse/Edclipse') && process.platform === 'linux';

function runPsql(sql) {
  const cleanSql = sql.replace(/\\"/g, '"');
  if (isVPS) {
    const result = spawnSync('docker', [
      'exec', '-i', 'edclipse_postgres',
      'psql', '-U', 'edclipse_admin', '-d', 'edclipse_prod',
      '-c', cleanSql
    ], { encoding: 'utf-8', timeout: 60000 });
    return result.stdout ? result.stdout.trim() : (result.stderr || result.error?.message);
  } else {
    const result = spawnSync('ssh', [
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'BatchMode=yes',
      'edclipse@169.58.74.10',
      `docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -c "${cleanSql.replace(/"/g, '\\"')}"`
    ], { encoding: 'utf-8', timeout: 60000 });
    return result.stdout ? result.stdout.trim() : (result.stderr || result.error?.message);
  }
}

console.log('=== FINANCIAL INTEGRITY VERIFICATION SUITE (READ-ONLY) ===\n');

console.log('1. Orders Intactness:');
console.log(runPsql(`SELECT count(*) as total_orders, status, sum(\\"amountMinor\\") as total_amount_minor, currency FROM \\"Order\\" GROUP BY status, currency;`));

console.log('\n2. Payment Attempts Intactness:');
console.log(runPsql(`SELECT count(*) as total_attempts, status, provider, currency FROM \\"PaymentAttempt\\" GROUP BY status, provider, currency;`));

console.log('\n3. Enrollments Intactness:');
console.log(runPsql(`SELECT count(*) as total_enrollments FROM \\"Enrollment\\";`));

console.log('\n4. Subscription Periods Intactness:');
console.log(runPsql(`SELECT count(*) as total_subscription_periods, status FROM \\"SubscriptionPeriod\\" GROUP BY status;`));

console.log('\n5. Wallet Balances Intactness:');
console.log(runPsql(`SELECT count(*) as total_users, sum(\\"walletBalanceMinor\\") as total_wallet_balance_minor, \\"walletCurrency\\" FROM \\"User\\" GROUP BY \\"walletCurrency\\";`));

console.log('\n6. Duplicate Fulfillment Check (Duplicate Active Enrollments per User-Course):');
console.log(runPsql(`SELECT \\"userId\\", \\"courseId\\", count(*) FROM \\"Enrollment\\" GROUP BY \\"userId\\", \\"courseId\\" HAVING count(*) > 1;`));

console.log('\n7. Unexpected Settlement Status Transitions (Orders / Attempts with Settlement State):');
console.log(runPsql(`SELECT count(*) as settled_orders FROM \\"Order\\" WHERE status IN ('SETTLED', 'COMPLETED', 'PAID', 'FULFILLED');`));
console.log(runPsql(`SELECT count(*) as settled_attempts FROM \\"PaymentAttempt\\" WHERE status IN ('SETTLED', 'COMPLETED', 'SUCCESS');`));

console.log('\n8. Financial Audit Log Entries since Cutover (2026-11-02 08:57:00 UTC):');
console.log(runPsql(`SELECT count(*) as audit_entries_since_cutover FROM \\"AuditLog\\" WHERE \\"createdAt\\" >= '2026-11-02 08:57:00';`));

console.log('\n9. Reconciliation Settled Records Check:');
console.log(runPsql(`SELECT count(*) as settled_recon_lines FROM \\"PaymentReconciliationLine\\" WHERE status = 'SETTLED';`));
console.log(runPsql(`SELECT count(*) as total_recon_batches FROM \\"PaymentReconciliationBatch\\";`));

console.log('\n10. DLQ Worker Processed Jobs Check:');
console.log(runPsql(`SELECT count(*) as total_dlq_jobs, count(CASE WHEN state != 'PENDING' THEN 1 END) as non_pending_jobs FROM \\"PaymentDeadLetterJob\\";`));
