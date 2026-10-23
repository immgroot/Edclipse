/**
 * ============================================================================
 * EDCLIPSE CLI: DISPATCH SUBSCRIPTION EXPIRY NOTIFICATIONS (DEC-026)
 * ============================================================================
 *
 * Standalone worker designed to be scheduled via Linux Crontab or systemd timer
 * on the VPS host (e.g. `0 9 * * * /usr/bin/node ...`).
 *
 * Ensures learners receive T-minus-three-day subscription expiration notifications
 * without requiring the learner to visit or browse the website.
 *
 * Safety Invariants:
 * - Strictly idempotent (max 1 notification per 24 hours).
 * - Zero automatic wallet charges or renewals.
 * - Safely handles unavailable email providers.
 */

import { prisma } from "../src/lib/db";
import { dispatchAllSubscriptionExpiryNotifications } from "../src/lib/membership-renewal";

async function main() {
  console.log("=================================================================");
  console.log("EDCLIPSE SUBSCRIPTION EXPIRY NOTIFICATION DISPATCHER (DEC-026)");
  console.log(`Execution started at: ${new Date().toISOString()}`);
  console.log("=================================================================");

  try {
    const result = await dispatchAllSubscriptionExpiryNotifications();

    console.log(`\nExecution Summary:`);
    console.log(`- Subscriptions Checked: ${result.checkedCount}`);
    console.log(`- Notifications Dispatched: ${result.dispatchedCount}`);
    console.log(`- Already Notified / Skipped: ${result.skippedCount}`);
    console.log(`- Errors Encountered: ${result.errors.length}`);

    if (result.errors.length > 0) {
      console.warn("\nErrors detail:");
      for (const err of result.errors) {
        console.warn(`  - User ${err.userId}: ${err.error}`);
      }
    }

    console.log("\nDispatcher completed successfully.");
    process.exit(0);
  } catch (err) {
    console.error("FATAL: Failed to execute subscription expiry dispatcher:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
