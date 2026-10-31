/**
 * ============================================================================
 * EDCLIPSE CLI: DISPATCH SUBSCRIPTION EXPIRY NOTIFICATIONS (DEC-026)
 * ============================================================================
 *
 * Standalone worker designed to be scheduled via Linux Crontab or systemd timer
 * on the VPS host (e.g. `0 6 * * * /usr/bin/node ...`).
 *
 * Ensures learners receive T-minus-three-day subscription expiration notifications
 * without requiring the learner to visit or browse the website.
 *
 * Safety Invariants:
 * - Strictly idempotent (tokenized expiry timestamp; zero duplicate notifications).
 * - PostgreSQL advisory lock mutual exclusion (single runner across instances).
 * - Safe retries after transient email delivery failures.
 * - Zero automatic wallet charges or renewals (DEC-026).
 * - Zero personal email addresses or credentials logged.
 * - Non-mutating simulation support via `--dry-run`.
 * ============================================================================
 */

import { prisma } from "../src/lib/db";
import { runSubscriptionExpiryJob, sanitizeErrorMessage } from "../src/lib/subscription-expiry-runner";

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  console.log("=================================================================");
  console.log("EDCLIPSE SUBSCRIPTION EXPIRY NOTIFICATION DISPATCHER (DEC-026)");
  if (dryRun) {
    console.log("MODE: [DRY-RUN] Simulation only — ZERO database mutations, ZERO outbound emails.");
  }
  console.log(`Execution started at: ${new Date().toISOString()} (UTC)`);
  console.log("=================================================================");

  try {
    const result = await runSubscriptionExpiryJob({ dryRun });

    if (!result.success && result.code === "RUNNER_LOCKED") {
      console.warn(`[WARN] Concurrency lock active: ${result.message}`);
      console.warn("Exiting gracefully to prevent concurrent execution conflicts.");
      process.exit(0);
    }

    console.log(`\nExecution Summary:`);
    console.log(`- Subscriptions Checked: ${result.summary.checkedCount}`);
    console.log(`- Eligible in Alert Window: ${result.summary.eligibleCount}`);
    console.log(`- Notifications Dispatched: ${result.summary.dispatchedCount}`);
    console.log(`- Emails Retried: ${result.summary.retriedEmailCount}`);
    console.log(`- Skipped Total: ${result.summary.skippedCount}`);
    console.log(`  * Early Renewed: ${result.summary.skippedRenewedCount}`);
    console.log(`  * Already Notified: ${result.summary.skippedAlreadyNotifiedCount}`);
    console.log(`- Failures: ${result.summary.failureCount}`);
    console.log(`- Duration: ${result.summary.durationMs}ms`);

    if (result.errors.length > 0) {
      console.warn("\nErrors encountered (sanitized delivery telemetry):");
      for (const err of result.errors) {
        const sanitizedErr = sanitizeErrorMessage(err.error);
        console.warn(`  - Delivery failure: ${sanitizedErr}`);
      }
    }

    if (!result.success) {
      console.error("\nDispatcher completed with partial failures.");
      process.exit(1);
    }

    if (dryRun) {
      console.log("\n[DRY-RUN] Dispatcher simulation completed. Zero database writes or emails performed.");
    } else {
      console.log("\nDispatcher completed successfully.");
    }
    process.exit(0);
  } catch (err: any) {
    console.error("FATAL: Failed to execute subscription expiry dispatcher:", sanitizeErrorMessage(err?.message || String(err)));
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
