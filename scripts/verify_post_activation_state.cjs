const { spawnSync } = require('child_process');

console.log('=== POST-ACTIVATION STATE VERIFICATION ===\n');

// 1. Check secret fingerprint in container vs host .env.production
const fpScript = `
FP_HOST=$(grep '^PAYMENT_INTERNAL_PROOF_SECRET=' /home/edclipse/Edclipse/.env.production | cut -d= -f2 | tr -d '\\r\\n' | sha256sum | awk '{print $1}')
FP_CONTAINER=$(docker exec edclipse_web sh -c 'printf "%s" "$PAYMENT_INTERNAL_PROOF_SECRET" | sha256sum | awk "{print \\$1}"')
echo "FP_HOST: $FP_HOST"
echo "FP_CONTAINER: $FP_CONTAINER"
if [ "$FP_HOST" = "$FP_CONTAINER" ] && [ -n "$FP_HOST" ]; then
  echo "FINGERPRINT_MATCH: TRUE"
else
  echo "FINGERPRINT_MATCH: FALSE"
fi
`;

let res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  fpScript
], { encoding: 'utf-8', timeout: 15000 });

console.log('1. Secret Adoption Fingerprint Check:');
console.log(res.stdout || res.stderr);

// 2. Check DLQ worker process & container dormancy
const dormancyScript = `
echo "Residual Worker Containers: $(docker ps -a --filter name=edclipse_dlq_worker -q | wc -l)"
echo "Residual Worker Processes: $(pgrep -f run_dlq_worker | wc -l)"
echo "Systemd DLQ Timer: $(systemctl is-active edclipse-dlq.timer 2>&1 || echo inactive)"
`;

res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  dormancyScript
], { encoding: 'utf-8', timeout: 15000 });

console.log('2. Worker Dormancy & Cleanup Check:');
console.log(res.stdout || res.stderr);

// 3. Direct Financial Integrity Audit from Database
const finAuditScript = `
docker exec edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A -c "
SELECT '1. Orders count: ' || count(*) FROM \"Order\";
SELECT '2. PaymentAttempts count: ' || count(*) FROM \"PaymentAttempt\";
SELECT '3. Enrollments count: ' || count(*) FROM \"Enrollment\";
SELECT '4. SubscriptionPeriods count: ' || count(*) FROM \"SubscriptionPeriod\";
SELECT '5. Users count: ' || count(*) FROM \"User\";
SELECT '6. DLQ Jobs count: ' || count(*) FROM \"PaymentDeadLetterJob\";
SELECT '7. Reconciliation Statements: ' || count(*) FROM \"PaymentReconciliationStatement\";
SELECT '8. Reconciliation Lines: ' || count(*) FROM \"PaymentReconciliationLine\";
SELECT '9. Settled Reconciliation Lines: ' || count(*) FROM \"PaymentReconciliationLine\" WHERE status = 'SETTLED';
SELECT '10. Recent Audit Logs: ' || count(*) FROM \"PaymentAuditLog\" WHERE \"createdAt\" > NOW() - INTERVAL '1 hour';
"
`;

res = spawnSync('ssh', [
  '-o', 'BatchMode=yes',
  '-o', 'ConnectTimeout=10',
  '-o', 'StrictHostKeyChecking=no',
  'edclipse@169.58.74.10',
  finAuditScript
], { encoding: 'utf-8', timeout: 15000 });

console.log('3. Direct Database Financial Integrity Audit:');
console.log(res.stdout || res.stderr);
