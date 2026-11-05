const { spawnSync } = require('child_process');
const fs = require('fs');

const isVPS = fs.existsSync('/home/edclipse/Edclipse') && process.platform === 'linux';

const UNIFIED_METRICS_SQL = `
SELECT json_build_object(
  'capturedAt', now() AT TIME ZONE 'UTC',
  'orders', (SELECT coalesce(json_agg(t), '[]'::json) FROM (SELECT status, count(*)::int as count, sum("amountMinor")::bigint as total_amount_minor, currency FROM "Order" GROUP BY status, currency ORDER BY status) t),
  'settledOrders', (SELECT count(*)::int FROM "Order" WHERE status IN ('SETTLED', 'COMPLETED', 'PAID', 'FULFILLED')),
  'attempts', (SELECT coalesce(json_agg(t), '[]'::json) FROM (SELECT status, provider, count(*)::int as count, currency FROM "PaymentAttempt" GROUP BY status, provider, currency ORDER BY status, provider) t),
  'settledAttempts', (SELECT count(*)::int FROM "PaymentAttempt" WHERE status IN ('SETTLED', 'COMPLETED', 'SUCCESS')),
  'totalEnrollments', (SELECT count(*)::int FROM "Enrollment"),
  'duplicateEnrollments', (SELECT count(*)::int FROM (SELECT "userId", "courseId" FROM "Enrollment" GROUP BY "userId", "courseId" HAVING count(*) > 1) d),
  'totalSubscriptions', (SELECT count(*)::int FROM "SubscriptionPeriod"),
  'wallets', (SELECT coalesce(json_agg(t), '[]'::json) FROM (SELECT "walletCurrency", count(*)::int as count, sum("walletBalanceMinor")::bigint as total_wallet_balance_minor FROM "User" GROUP BY "walletCurrency" ORDER BY "walletCurrency") t),
  'settledReconLines', (SELECT count(*)::int FROM "PaymentReconciliationLine" WHERE status = 'SETTLED'),
  'totalReconBatches', (SELECT count(*)::int FROM "PaymentReconciliationBatch"),
  'auditEntriesSinceCutover', (SELECT count(*)::int FROM "AuditLog" WHERE "createdAt" >= '2026-11-02 08:57:00'),
  'dlqJobs', (SELECT json_build_object('total', count(*)::int, 'nonPending', count(CASE WHEN state != 'PENDING' THEN 1 END)::int, 'byState', (SELECT coalesce(json_agg(s), '[]'::json) FROM (SELECT state, count(*)::int as count FROM "PaymentDeadLetterJob" GROUP BY state ORDER BY state) s)) FROM "PaymentDeadLetterJob")
);
`;

function queryFinancialMetrics() {
  let result;
  if (isVPS) {
    result = spawnSync('docker', [
      'exec', '-i', 'edclipse_postgres',
      'psql', '-U', 'edclipse_admin', '-d', 'edclipse_prod',
      '-t', '-A'
    ], { input: UNIFIED_METRICS_SQL, encoding: 'utf-8', timeout: 30000 });
  } else {
    result = spawnSync('ssh', [
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'BatchMode=yes',
      'edclipse@169.58.74.10',
      'docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod -t -A'
    ], { input: UNIFIED_METRICS_SQL, encoding: 'utf-8', timeout: 30000 });
  }

  if (result.status !== 0) {
    console.error(`[-] FATAL: PostgreSQL query failed with exit code ${result.status}`);
    if (result.stderr) console.error(`[-] Error details: ${result.stderr.trim()}`);
    process.exit(1);
  }

  const raw = result.stdout ? result.stdout.trim() : '';
  if (!raw || (result.stderr && result.stderr.includes('ERROR:'))) {
    console.error(`[-] FATAL: PostgreSQL returned error output: ${result.stderr || 'empty stdout'}`);
    process.exit(1);
  }

  try {
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[-] FATAL: Failed to parse PostgreSQL JSON response: ${err.message}`);
    console.error(`[-] Raw payload: ${raw}`);
    process.exit(1);
  }
}

function computeWalletTotal(wallets) {
  if (!Array.isArray(wallets)) return 0n;
  return wallets.reduce((acc, w) => acc + BigInt(w.total_wallet_balance_minor || 0), 0n);
}

function runAssertions(current, baseline = null) {
  const errors = [];
  console.log('=== FINANCIAL INTEGRITY PROGRAMMATIC ASSERTIONS ===');
  console.log(`Timestamp: ${current.capturedAt}`);
  if (baseline) {
    console.log(`Comparing against baseline captured at: ${baseline.capturedAt}`);
  }

  // 1. Duplicate Enrollments (Invariable: MUST be 0)
  if (current.duplicateEnrollments !== 0) {
    errors.push(`Duplicate active enrollments detected: ${current.duplicateEnrollments} (MUST be 0)`);
  } else {
    console.log('  [PASS] Zero duplicate active enrollments (0 duplicate user-course pairs)');
  }

  // 2. Settled Reconciliation Lines (MUST match baseline or be 0)
  const expectedSettledRecon = baseline ? baseline.settledReconLines : 0;
  if (current.settledReconLines !== expectedSettledRecon) {
    errors.push(`Settled reconciliation lines mismatch: expected ${expectedSettledRecon}, got ${current.settledReconLines}`);
  } else {
    console.log(`  [PASS] Reconciliation settled lines verified (${current.settledReconLines})`);
  }

  // 3. Total Wallet Balances (Zero funds leakage)
  const currentWalletTotal = computeWalletTotal(current.wallets);
  if (baseline) {
    const baselineWalletTotal = computeWalletTotal(baseline.wallets);
    if (currentWalletTotal !== baselineWalletTotal) {
      errors.push(`Wallet balance mutation: baseline ${baselineWalletTotal}, current ${currentWalletTotal}`);
    } else {
      console.log(`  [PASS] Wallet balances verified intact (total: ${currentWalletTotal} minor units)`);
    }
  } else {
    if (currentWalletTotal !== 0n) {
      errors.push(`Unexpected non-zero wallet balance: ${currentWalletTotal}`);
    } else {
      console.log(`  [PASS] Zero wallet balance drift confirmed (0 minor units)`);
    }
  }

  // 4. DLQ-Driven State Transition Audit
  const dlqBaselineNonPending = baseline ? (baseline.dlqJobs?.nonPending || 0) : 0;
  const dlqCurrentNonPending = current.dlqJobs?.nonPending || 0;
  const dlqDelta = dlqCurrentNonPending - dlqBaselineNonPending;

  if (dlqDelta < 0) {
    errors.push(`DLQ processed job count decreased: baseline ${dlqBaselineNonPending}, current ${dlqCurrentNonPending}`);
  }

  if (dlqDelta === 0) {
    // Zero DLQ jobs were processed -> Financial state MUST be byte-for-byte identical to baseline
    console.log('  [INFO] Zero DLQ jobs transitioned (dlqDelta=0); asserting complete ledger immutability...');
    if (baseline) {
      // Check Orders exact parity
      const currOrdersStr = JSON.stringify(current.orders);
      const baseOrdersStr = JSON.stringify(baseline.orders);
      if (currOrdersStr !== baseOrdersStr) {
        errors.push(`Unauthorized Order mutations detected without DLQ job processing! Expected: ${baseOrdersStr}, got: ${currOrdersStr}`);
      } else {
        console.log('  [PASS] Orders state verified 100% immutable');
      }

      // Check PaymentAttempts exact parity
      const currAttemptsStr = JSON.stringify(current.attempts);
      const baseAttemptsStr = JSON.stringify(baseline.attempts);
      if (currAttemptsStr !== baseAttemptsStr) {
        errors.push(`Unauthorized PaymentAttempt mutations detected without DLQ job processing! Expected: ${baseAttemptsStr}, got: ${currAttemptsStr}`);
      } else {
        console.log('  [PASS] PaymentAttempts state verified 100% immutable');
      }

      // Check Total Enrollments exact parity
      if (current.totalEnrollments !== baseline.totalEnrollments) {
        errors.push(`Unauthorized Enrollment change: expected ${baseline.totalEnrollments}, got ${current.totalEnrollments}`);
      } else {
        console.log(`  [PASS] Total enrollments immutable (${current.totalEnrollments})`);
      }

      // Check Subscriptions exact parity
      if (current.totalSubscriptions !== baseline.totalSubscriptions) {
        errors.push(`Unauthorized Subscription change: expected ${baseline.totalSubscriptions}, got ${current.totalSubscriptions}`);
      } else {
        console.log(`  [PASS] Total subscriptions immutable (${current.totalSubscriptions})`);
      }
    } else {
      // Standalone checks without baseline
      if (current.settledOrders !== 0) {
        errors.push(`Unexpected settled orders in production baseline: ${current.settledOrders} (MUST be 0)`);
      } else {
        console.log('  [PASS] Zero settled orders confirmed (0)');
      }
      if (current.settledAttempts !== 0) {
        errors.push(`Unexpected settled payment attempts in production baseline: ${current.settledAttempts} (MUST be 0)`);
      } else {
        console.log('  [PASS] Zero settled payment attempts confirmed (0)');
      }
    }
  } else {
    // Legitimate DLQ processing occurred for dlqDelta jobs
    console.log(`  [INFO] Legitimate DLQ processing detected: ${dlqDelta} job(s) transitioned`);
    if (baseline) {
      const enrollmentIncrease = current.totalEnrollments - baseline.totalEnrollments;
      if (enrollmentIncrease < 0 || enrollmentIncrease > dlqDelta) {
        errors.push(`Enrollment delta (${enrollmentIncrease}) exceeds processed DLQ job count (${dlqDelta})`);
      } else {
        console.log(`  [PASS] Enrollment increase (${enrollmentIncrease}) strictly bounded by processed DLQ jobs (${dlqDelta})`);
      }

      const settledOrderIncrease = current.settledOrders - baseline.settledOrders;
      if (settledOrderIncrease < 0 || settledOrderIncrease > dlqDelta) {
        errors.push(`Settled order delta (${settledOrderIncrease}) exceeds processed DLQ job count (${dlqDelta})`);
      } else {
        console.log(`  [PASS] Settled order increase (${settledOrderIncrease}) strictly bounded by processed DLQ jobs (${dlqDelta})`);
      }
    }
  }

  console.log('\n=== METRIC SUMMARY ===');
  console.log(`  Orders: ${JSON.stringify(current.orders)}`);
  console.log(`  Payment Attempts: ${JSON.stringify(current.attempts)}`);
  console.log(`  Active Enrollments: ${current.totalEnrollments}`);
  console.log(`  DLQ Jobs: ${JSON.stringify(current.dlqJobs)}`);

  if (errors.length > 0) {
    console.error('\n[-] ================================================================');
    console.error('[-] FINANCIAL INTEGRITY ASSERTIONS FAILED!');
    for (const err of errors) {
      console.error(`[-]   * ${err}`);
    }
    console.error('[-] ================================================================');
    process.exit(1);
  }

  console.log('\n>>> ALL FINANCIAL INTEGRITY ASSERTIONS PASSED (100% GREEN) <<<');
  process.exit(0);
}

// -----------------------------------------------------------------------------
// CLI ROUTER
// -----------------------------------------------------------------------------
const args = process.argv.slice(2);
const captureIdx = args.indexOf('--capture-baseline');
const assertIdx = args.indexOf('--assert-baseline');

if (captureIdx !== -1) {
  const targetFile = args[captureIdx + 1];
  if (!targetFile) {
    console.error('[-] Usage: node scripts/verify_financial_integrity.cjs --capture-baseline <file>');
    process.exit(1);
  }
  const current = queryFinancialMetrics();
  fs.writeFileSync(targetFile, JSON.stringify(current, null, 2), 'utf-8');
  console.log(`[+] Financial baseline captured successfully to: ${targetFile}`);
  console.log(`[+] Orders: ${current.orders.length} groups | Attempts: ${current.attempts.length} groups | Enrollments: ${current.totalEnrollments} | DLQ: ${current.dlqJobs.total} total`);
  process.exit(0);
}

if (assertIdx !== -1) {
  const baselineFile = args[assertIdx + 1];
  if (!baselineFile || !fs.existsSync(baselineFile)) {
    console.error(`[-] FATAL: Baseline file not found: ${baselineFile}`);
    process.exit(1);
  }
  const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf-8'));
  const current = queryFinancialMetrics();
  runAssertions(current, baseline);
}

// Default mode: standalone invariant check
const current = queryFinancialMetrics();
runAssertions(current);
