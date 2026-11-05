const { spawnSync } = require('child_process');

function runSql(query) {
  const res = spawnSync('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    'edclipse@169.58.74.10',
    'docker exec -i edclipse_postgres psql -U edclipse_admin -d edclipse_prod'
  ], { input: query, encoding: 'utf-8' });
  if (res.status !== 0) {
    throw new Error(`PSQL failed: ${res.stderr || res.stdout}`);
  }
  return res.stdout;
}

console.log('=== AUDITING ALL PRODUCTION PAYMENT-PROOF STORAGE LOCATIONS ===\n');

const tables = [
  'PaymentDeadLetterJob',
  'PaymentAuditLog',
  'PaymentWebhookEvent',
  'PaymentReconciliationLine',
  'PaymentReconciliationBatch',
  'PaymentAttempt',
  'Payment',
  'Order',
  'Enrollment',
  'SubscriptionPeriod',
  'WalletTransaction',
  'SensitiveActionApproval',
  'AuditLog'
];

for (const t of tables) {
  try {
    const out = runSql(`SELECT COUNT(*) FROM "${t}";`);
    const countMatch = out.match(/\n\s*(\d+)\s*\n/);
    const count = countMatch ? countMatch[1] : out.trim();
    console.log(`Table "${t}": ${count} records`);
  } catch (e) {
    console.log(`Table "${t}": Error (${e.message.trim()})`);
  }
}

console.log('\n--- Checking details of records in payment-related tables ---');

// Check PaymentAttempt details
try {
  const attempts = runSql(`SELECT id, "attemptNumber", provider, status, "amountMinor", currency, "providerPaymentId", "providerMetadata", "createdAt" FROM "PaymentAttempt";`);
  console.log('PaymentAttempts:\n', attempts.trim());
} catch (e) {
  console.log('PaymentAttempts error:', e.message);
}

// Check Orders details
try {
  const orders = runSql(`SELECT id, "orderNumber", status, "amountMinor", currency, "paidAmountMinor", "createdAt" FROM "Order";`);
  console.log('\nOrders:\n', orders.trim());
} catch (e) {
  console.log('Orders error:', e.message);
}

// Check Payments details
try {
  const payments = runSql(`SELECT id, "orderNumber", status, "paymentMethod", "amountMinor", currency, "createdAt" FROM "Payment";`);
  console.log('\nPayments:\n', payments.trim());
} catch (e) {
  console.log('Payments error:', e.message);
}

// Check Webhook events
try {
  const webhooks = runSql(`SELECT id, provider, "eventType", "sanitizedPayload", "createdAt" FROM "PaymentWebhookEvent";`);
  console.log('\nPaymentWebhookEvents:\n', webhooks.trim());
} catch (e) {
  console.log('PaymentWebhookEvents error:', e.message);
}

// Check if any AuditLog records contain proof or payment keywords
try {
  const auditLogs = runSql(`SELECT id, action, entity, "entityId", metadata, "createdAt" FROM "AuditLog" WHERE action LIKE '%PAYMENT%' OR action LIKE '%ORDER%' OR action LIKE '%TRANSFER%';`);
  console.log('\nAuditLogs (Payment/Order/Transfer):\n', auditLogs.trim());
} catch (e) {
  console.log('AuditLogs error:', e.message);
}
