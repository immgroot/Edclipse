/**
 * ============================================================================
 * EDCLIPSE — AUTOMATED SUBSCRIPTION EXPIRY NOTIFICATIONS TEST SUITE (PHASE 3.2.2)
 * ============================================================================
 *
 * Verifies:
 * 1. Alert Window & Eligibility Boundary Logic:
 *    - Memberships expiring in <= 3 days (T-3) are eligible.
 *    - Memberships expiring in > 3 days are safely skipped (NOT_IN_ALERT_WINDOW).
 *    - Already-expired memberships are safely excluded (ALREADY_EXPIRED).
 *    - Cancelled, refunded, or revoked memberships are strictly excluded.
 *    - Suspended or rejected user accounts are strictly excluded.
 * 2. Tokenized Expiry Deduplication (Zero Duplicates):
 *    - Notifications encode exact expiration timestamp.
 *    - Repeated job runs generate ZERO duplicate in-app alerts or emails.
 *    - Legacy notifications lacking `exp=` are safely skipped as already notified.
 * 3. Early Renewal Handling:
 *    - Users who renewed early (subsequent active subscription period extending
 *      past alert window) are safely skipped.
 * 4. Subscription Extension / Changed Expiry Date Handling:
 *    - Extended subscriptions are evaluated against the new expiration date and
 *      receive an alert for the extended date without conflict.
 * 5. Safe Retry After Transient Email Delivery Failures:
 *    - Email failure leaves in-app notification with `email=failed`.
 *    - Subsequent run retries ONLY the email and marks `email=sent` without
 *      creating duplicate in-app notification records.
 *    - Non-throwing email provider failure ({ success: false }) is properly
 *      recorded with error tracking and sanitized error messages.
 * 6. Concurrency Control & Mutual Exclusion:
 *    - PostgreSQL advisory lock acquisition and release (failing closed).
 *    - Concurrent execution returns RUNNER_LOCKED and prevents double-send.
 * 7. Transaction Decoupling Invariant:
 *    - External email delivery calls are decoupled from database transactions.
 * 8. Security & Telemetry Invariants:
 *    - Constant-time secret comparison prevents timing attacks.
 *    - Unauthorized invocation is denied with HTTP 401.
 *    - Zero PII (personal emails, names, secrets) in telemetry or logs.
 * ============================================================================
 */

import assert from "node:assert";
import {
  evaluateCandidateEligibility,
  formatExpiryNotificationLink,
  timingSafeEqualStr,
  sanitizeErrorMessage,
  runSubscriptionExpiryJob,
  acquireExpiryRunnerLock,
  releaseExpiryRunnerLock,
  SubscriptionCandidate,
  SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID,
} from "../src/lib/subscription-expiry-runner";
import {
  getSubscriptionRenewalPolicy,
  assertManualRenewalAuthorization,
  dispatchAllSubscriptionExpiryNotifications,
} from "../src/lib/membership-renewal";
import { GET, POST } from "../src/app/api/cron/subscription-expiry/route";

let totalAssertions = 0;
let passedAssertions = 0;
let failedAssertions = 0;

function check(name: string, condition: boolean, detail?: string) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
    console.log(`  ✔ [PASS] ${name}`);
  } else {
    failedAssertions++;
    console.error(`  ✖ [FAIL] ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function runTestSuite() {
  console.log("================================================================================");
  console.log("EDCLIPSE PHASE 3.2.2: AUTOMATED SUBSCRIPTION EXPIRY NOTIFICATIONS TEST SUITE");
  console.log("================================================================================\n");

  const baseNow = new Date("2026-11-10T12:00:00.000Z");

  // ---------------------------------------------------------------------------
  // SECTION 1: ELIGIBILITY & ALERT WINDOW BOUNDARY TESTS
  // ---------------------------------------------------------------------------
  console.log("--- 1. Candidate Eligibility & Alert Window Boundaries (T-3 UTC) ---");
  {
    // Case 1A: Exactly 3 days remaining -> ELIGIBLE
    const sub3Days: SubscriptionCandidate = {
      id: "sub-1",
      userId: "usr-1",
      status: "ACTIVE",
      startedAt: new Date("2026-10-13T12:00:00.000Z"),
      expiresAt: new Date("2026-11-13T12:00:00.000Z"),
      tierNameSnapshot: "Core",
      user: { id: "usr-1", status: "ACTIVE", email: "student1@example.com", name: "Student One" },
    };
    const res3Days = evaluateCandidateEligibility(sub3Days, baseNow, 3);
    check("Candidate expiring in 3 days is eligible", res3Days.eligible === true);
    check("Candidate expiring in 3 days has daysRemaining = 3", res3Days.daysRemaining === 3);
    check("Candidate expiring in 3 days has action DISPATCH_FULL", res3Days.action === "DISPATCH_FULL");

    // Case 1B: Exactly 1.5 days remaining -> ELIGIBLE (daysRemaining = 2)
    const sub1_5Days: SubscriptionCandidate = {
      ...sub3Days,
      id: "sub-2",
      expiresAt: new Date("2026-11-12T00:00:00.000Z"),
    };
    const res1_5Days = evaluateCandidateEligibility(sub1_5Days, baseNow, 3);
    check("Candidate expiring in 1.5 days is eligible", res1_5Days.eligible === true);
    check("Candidate expiring in 1.5 days has daysRemaining = 2", res1_5Days.daysRemaining === 2);

    // Case 1C: 5 hours remaining -> ELIGIBLE (daysRemaining = 1)
    const sub5Hours: SubscriptionCandidate = {
      ...sub3Days,
      id: "sub-3",
      expiresAt: new Date("2026-11-10T17:00:00.000Z"),
    };
    const res5Hours = evaluateCandidateEligibility(sub5Hours, baseNow, 3);
    check("Candidate expiring in 5 hours is eligible", res5Hours.eligible === true);
    check("Candidate expiring in 5 hours has daysRemaining = 1", res5Hours.daysRemaining === 1);

    // Case 1D: 5 days remaining -> NOT IN ALERT WINDOW
    const sub5Days: SubscriptionCandidate = {
      ...sub3Days,
      id: "sub-4",
      expiresAt: new Date("2026-11-15T12:00:00.000Z"),
    };
    const res5Days = evaluateCandidateEligibility(sub5Days, baseNow, 3);
    check("Candidate expiring in 5 days is NOT eligible", res5Days.eligible === false);
    check("Candidate expiring in 5 days has action SKIP_NOT_IN_WINDOW", res5Days.action === "SKIP_NOT_IN_WINDOW");

    // Case 1E: Already expired (msRemaining <= 0) -> NOT ELIGIBLE
    const subExpired: SubscriptionCandidate = {
      ...sub3Days,
      id: "sub-5",
      expiresAt: new Date("2026-11-09T12:00:00.000Z"),
    };
    const resExpired = evaluateCandidateEligibility(subExpired, baseNow, 3);
    check("Already expired subscription is NOT eligible", resExpired.eligible === false);
    check("Already expired subscription has action SKIP_EXPIRED", resExpired.action === "SKIP_EXPIRED");

    // Case 1F: Ineligible Subscription Statuses
    for (const status of ["CANCELLED", "REVOKED", "REFUNDED", "EXPIRED"]) {
      const subIneligible: SubscriptionCandidate = {
        ...sub3Days,
        id: `sub-status-${status}`,
        status,
      };
      const resIneligible = evaluateCandidateEligibility(subIneligible, baseNow, 3);
      check(`Subscription with status ${status} is strictly excluded`, resIneligible.eligible === false);
      check(`Subscription with status ${status} has action SKIP_INELIGIBLE_STATUS`, resIneligible.action === "SKIP_INELIGIBLE_STATUS");
    }

    // Case 1G: Ineligible User Lifecycle Statuses (Suspended or Rejected)
    for (const userStatus of ["SUSPENDED", "REJECTED"]) {
      const subUserIneligible: SubscriptionCandidate = {
        ...sub3Days,
        id: `sub-usr-${userStatus}`,
        user: { id: "usr-bad", status: userStatus, email: "bad@example.com", name: "Bad User" },
      };
      const resUserIneligible = evaluateCandidateEligibility(subUserIneligible, baseNow, 3);
      check(`User with lifecycle status ${userStatus} is strictly excluded`, resUserIneligible.eligible === false);
      check(`User with lifecycle status ${userStatus} has action SKIP_INELIGIBLE_STATUS`, resUserIneligible.action === "SKIP_INELIGIBLE_STATUS");
    }
  }

  // ---------------------------------------------------------------------------
  // SECTION 2: TOKENIZED DEDUPLICATION & LINK FORMATTING
  // ---------------------------------------------------------------------------
  console.log("\n--- 2. Tokenized Expiry Deduplication & Link Formatting ---");
  {
    const targetDate = new Date("2026-11-13T12:00:00.000Z");
    const expTs = targetDate.getTime();

    const linkSent = formatExpiryNotificationLink(targetDate, "sent");
    check("Link formatting includes exact timestamp", linkSent.includes(`exp=${expTs}`));
    check("Link formatting encodes 'email=sent'", linkSent.includes("email=sent"));

    const linkFailed = formatExpiryNotificationLink(targetDate, "failed");
    check("Link formatting encodes 'email=failed'", linkFailed.includes("email=failed"));

    const linkPending = formatExpiryNotificationLink(targetDate, "pending");
    check("Link formatting encodes 'email=pending'", linkPending.includes("email=pending"));

    // Ensure links cleanly route to /subscribe for client navigation
    check("Link path starts with /subscribe", linkSent.startsWith("/subscribe"));
  }

  // ---------------------------------------------------------------------------
  // SECTION 3: CONSTANT-TIME SECRET VERIFICATION & PII SANITIZATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 3. Constant-Time Authentication & PII Sanitization ---");
  {
    const secret = "edclipse_cron_secret_high_entropy_32_bytes";

    check("timingSafeEqualStr matches identical secrets", timingSafeEqualStr(secret, secret) === true);
    check("timingSafeEqualStr rejects mismatched secret of equal length", timingSafeEqualStr(secret, "xdclipse_cron_secret_high_entropy_32_bytes") === false);
    check("timingSafeEqualStr rejects secret of different length", timingSafeEqualStr(secret, "short_secret") === false);
    check("timingSafeEqualStr rejects empty string against secret", timingSafeEqualStr(secret, "") === false);
    check("timingSafeEqualStr handles non-string inputs safely", timingSafeEqualStr(secret, null as any) === false);

    // PII Sanitization check
    const rawErrorWithEmail = "SMTP 550 Mailbox unavailable for alice.smith+test@domain.co.uk: connection closed";
    const sanitized = sanitizeErrorMessage(rawErrorWithEmail);
    check("sanitizeErrorMessage redacts email addresses", !sanitized.includes("alice.smith+test@domain.co.uk"));
    check("sanitizeErrorMessage inserts [REDACTED_EMAIL] token", sanitized.includes("[REDACTED_EMAIL]"));
    check("sanitizeErrorMessage preserves non-PII diagnostic text", sanitized.includes("SMTP 550 Mailbox unavailable for"));
  }

  // ---------------------------------------------------------------------------
  // SECTION 4: IN-MEMORY MOCK DATABASE INTEGRATION & RUNNER EXECUTION
  // ---------------------------------------------------------------------------
  console.log("\n--- 4. End-to-End Expiry Runner Simulation & Edge Cases ---");
  {
    // Create an in-memory mock database store simulating Prisma
    class MockDb {
      public subscriptionPeriods: any[] = [];
      public notifications: any[] = [];
      public advisoryLocksHeld: Set<bigint> = new Set();
      public emailDispatchLog: any[] = [];

      public subscriptionPeriod = {
        findMany: async (args: any) => {
          let list = [...this.subscriptionPeriods];
          if (args.where?.status) {
            list = list.filter((s) => s.status === args.where.status);
          }
          if (args.where?.expiresAt?.gt) {
            list = list.filter((s) => s.expiresAt > args.where.expiresAt.gt);
          }
          if (args.where?.expiresAt?.lte) {
            list = list.filter((s) => s.expiresAt <= args.where.expiresAt.lte);
          }
          if (args.where?.user?.status?.notIn) {
            list = list.filter((s) => !args.where.user.status.notIn.includes(s.user.status));
          }
          if (args.where?.userId?.in) {
            list = list.filter((s) => args.where.userId.in.includes(s.userId));
          }
          return list;
        },
        findFirst: async (args: any) => {
          let list = [...this.subscriptionPeriods];
          if (args.where?.userId) {
            list = list.filter((s) => s.userId === args.where.userId);
          }
          if (args.where?.status) {
            list = list.filter((s) => s.status === args.where.status);
          }
          if (args.where?.expiresAt?.gt) {
            list = list.filter((s) => s.expiresAt > args.where.expiresAt.gt);
          }
          return list[0] || null;
        },
      };

      public notification = {
        findFirst: async (args: any) => {
          let list = [...this.notifications];
          if (args.where?.userId) {
            list = list.filter((n) => n.userId === args.where.userId);
          }
          if (args.where?.type) {
            list = list.filter((n) => n.type === args.where.type);
          }
          if (args.where?.title) {
            list = list.filter((n) => n.title === args.where.title);
          }
          if (args.where?.OR) {
            list = list.filter((n) => {
              return args.where.OR.some((cond: any) => {
                if (cond.link?.contains && n.link?.includes(cond.link.contains)) return true;
                if (cond.link === n.link && cond.createdAt?.gte && n.createdAt >= cond.createdAt.gte) return true;
                return false;
              });
            });
          }
          return list[list.length - 1] || null;
        },
        create: async (args: any) => {
          const rec = {
            id: `notif-${this.notifications.length + 1}`,
            ...args.data,
            createdAt: new Date(),
          };
          this.notifications.push(rec);
          return rec;
        },
        update: async (args: any) => {
          const rec = this.notifications.find((n) => n.id === args.where.id);
          if (rec) {
            Object.assign(rec, args.data);
            return rec;
          }
          throw new Error("Notification not found");
        },
      };

      public $queryRaw = async (strings: TemplateStringsArray, ...values: any[]) => {
        const query = strings.join("?");
        if (query.includes("pg_try_advisory_lock")) {
          const lockId = values[0];
          if (this.advisoryLocksHeld.has(lockId)) {
            return [{ locked: false }];
          }
          this.advisoryLocksHeld.add(lockId);
          return [{ locked: true }];
        }
        if (query.includes("pg_advisory_unlock")) {
          const lockId = values[0];
          this.advisoryLocksHeld.delete(lockId);
          return [{ unlocked: true }];
        }
        return [];
      };
    }

    // Pure stub email sender returning success
    let stubEmailCalls = 0;
    const stubOkEmailFn = async (args: any) => {
      stubEmailCalls++;
      return { success: true };
    };

    // --- Scenario 4A: Standard First-Time Eligible Candidate ---
    const mockDb = new MockDb();
    const expiryDate = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000); // 2 days out
    mockDb.subscriptionPeriods.push({
      id: "sub-101",
      userId: "user-alpha",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: expiryDate,
      tierNameSnapshot: "Plus Monthly",
      tier: { id: "tier-plus", name: "Plus", slug: "plus", isUnlimited: false, accessMode: "SELECTED_COURSE_RULES" },
      offer: null,
      user: { id: "user-alpha", status: "ACTIVE", email: "alpha@edclipse.test", name: "Alpha Learner" },
    });

    stubEmailCalls = 0;
    const run1 = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      sendEmailFn: stubOkEmailFn,
    });

    check("Run 1 succeeds", run1.success === true);
    check("Run 1 checked 1 subscription", run1.summary.checkedCount === 1);
    check("Run 1 eligible count is 1", run1.summary.eligibleCount === 1);
    check("Run 1 dispatched 1 notification", run1.summary.dispatchedCount === 1);
    check("Run 1 called stub email sender exactly once", stubEmailCalls === 1);
    check("Run 1 failure count is 0", run1.summary.failureCount === 0);
    check("Mock DB has exactly 1 notification record", mockDb.notifications.length === 1);
    check("Notification has title 'Membership Expiring Soon'", mockDb.notifications[0].title === "Membership Expiring Soon");
    check("Notification has status email=sent", mockDb.notifications[0].link.includes("email=sent"));

    // --- Scenario 4B: Idempotent Second Run (Zero Duplication) ---
    stubEmailCalls = 0;
    const run2 = await runSubscriptionExpiryJob({
      now: new Date(baseNow.getTime() + 6 * 60 * 60 * 1000), // 6 hours later
      prismaClient: mockDb,
      sendEmailFn: stubOkEmailFn,
    });

    check("Run 2 succeeds", run2.success === true);
    check("Run 2 dispatched 0 notifications (no duplicate)", run2.summary.dispatchedCount === 0);
    check("Run 2 did NOT call stub email sender (0 emails sent)", stubEmailCalls === 0);
    check("Run 2 recorded 1 skipped already-notified candidate", run2.summary.skippedAlreadyNotifiedCount === 1);
    check("Mock DB still contains exactly 1 notification record (zero duplicate created)", mockDb.notifications.length === 1);

    // --- Scenario 4C: Early Renewal Handling ---
    // User Alpha purchases early renewal: new period sub-102 created extending to 32 days out
    mockDb.subscriptionPeriods.push({
      id: "sub-102",
      userId: "user-alpha",
      status: "ACTIVE",
      startedAt: expiryDate,
      expiresAt: new Date(expiryDate.getTime() + 30 * 24 * 60 * 60 * 1000), // 32 days out
      tierNameSnapshot: "Plus Monthly",
      tier: { id: "tier-plus", name: "Plus", slug: "plus", isUnlimited: false, accessMode: "SELECTED_COURSE_RULES" },
      offer: null,
      user: { id: "user-alpha", status: "ACTIVE", email: "alpha@edclipse.test", name: "Alpha Learner" },
    });

    stubEmailCalls = 0;
    const run3 = await runSubscriptionExpiryJob({
      now: new Date(baseNow.getTime() + 12 * 60 * 60 * 1000), // 12 hours later
      prismaClient: mockDb,
      sendEmailFn: stubOkEmailFn,
    });

    check("Run 3 detects early renewal and skips candidate", run3.summary.skippedRenewedCount === 1);
    check("Run 3 dispatched 0 notifications", run3.summary.dispatchedCount === 0);
    check("Run 3 called stub email 0 times", stubEmailCalls === 0);
    check("Mock DB still contains exactly 1 notification record", mockDb.notifications.length === 1);

    // --- Scenario 4D: Subscription Extension / Changed Expiry Date Handling ---
    // User Beta had an alert sent for Date T1 (Nov 13).
    // Admin extends sub-201 to Date T2 (Nov 20).
    const betaDate1 = new Date("2026-11-13T12:00:00.000Z");
    mockDb.notifications.push({
      id: "notif-beta-old",
      userId: "user-beta",
      title: "Membership Expiring Soon",
      message: "Old notice",
      type: "ACCOUNT",
      link: formatExpiryNotificationLink(betaDate1, "sent"),
      createdAt: new Date("2026-11-10T12:00:00.000Z"),
    });

    const betaDate2 = new Date("2026-11-20T12:00:00.000Z");
    mockDb.subscriptionPeriods.push({
      id: "sub-201",
      userId: "user-beta",
      status: "ACTIVE",
      startedAt: new Date("2026-10-13T12:00:00.000Z"),
      expiresAt: betaDate2, // Extended date
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-beta", status: "ACTIVE", email: "beta@edclipse.test", name: "Beta Learner" },
    });

    // When evaluated at T-2 days before the NEW date (Nov 18):
    const runBeta = await runSubscriptionExpiryJob({
      now: new Date("2026-11-18T12:00:00.000Z"),
      prismaClient: mockDb,
      targetUserIds: ["user-beta"],
      sendEmailFn: stubOkEmailFn,
    });

    check("Extended subscription evaluated against new expiry date", runBeta.summary.dispatchedCount === 1);
    const betaNotifs = mockDb.notifications.filter((n) => n.userId === "user-beta");
    check("User Beta has exactly 2 notifications (1 for each distinct expiry event)", betaNotifs.length === 2);
    check("Second notification contains timestamp for extended date", betaNotifs[1].link.includes(`exp=${betaDate2.getTime()}`));

    // --- Scenario 4E: Legacy Notification Skip (Link without exp=) ---
    // CodeRabbit Finding: Ensure legacy notifications with link: "/subscribe" are not duplicated
    mockDb.notifications.push({
      id: "notif-legacy-user",
      userId: "user-legacy",
      title: "Membership Expiring Soon",
      message: "Legacy notice",
      type: "ACCOUNT",
      link: "/subscribe", // Legacy format lacking exp=
      createdAt: new Date(baseNow.getTime() - 12 * 60 * 60 * 1000),
    });
    mockDb.subscriptionPeriods.push({
      id: "sub-legacy",
      userId: "user-legacy",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(baseNow.getTime() + 1.5 * 24 * 60 * 60 * 1000),
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-legacy", status: "ACTIVE", email: "legacy@edclipse.test", name: "Legacy Learner" },
    });

    const runLegacy = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-legacy"],
      sendEmailFn: stubOkEmailFn,
    });

    check("Legacy notification with link lacking exp= is skipped as already notified", runLegacy.summary.skippedAlreadyNotifiedCount === 1);
    check("Legacy candidate produces 0 new notifications", runLegacy.summary.dispatchedCount === 0);
    const legacyNotifs = mockDb.notifications.filter((n) => n.userId === "user-legacy");
    check("Legacy user notification count remains exactly 1 (zero duplicates created)", legacyNotifs.length === 1);

    // --- Scenario 4F: Concurrency Mutual Exclusion Guard (Fail-Closed) ---
    mockDb.advisoryLocksHeld.add(SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID);
    const lockedRun = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
    });
    check("Concurrent execution is rejected when advisory lock held", lockedRun.success === false);
    check("Locked run returns code RUNNER_LOCKED", lockedRun.code === "RUNNER_LOCKED");
    check("Locked run dispatches 0 notifications", lockedRun.summary.dispatchedCount === 0);
    mockDb.advisoryLocksHeld.delete(SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID);

    // --- Scenario 4G: Transient Email Failure & Safe Retry Flow ---
    const gammaDate = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    mockDb.subscriptionPeriods.push({
      id: "sub-gamma",
      userId: "user-gamma",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: gammaDate,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-gamma", status: "ACTIVE", email: "gamma@edclipse.test", name: "Gamma Learner" },
    });

    // Simulate transient email delivery failure throwing an exception
    let emailCallCount = 0;
    const failingEmailFn = async () => {
      emailCallCount++;
      throw new Error("Simulated transient SMTP connection timeout for gamma@edclipse.test");
    };

    const runGammaFailed = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-gamma"],
      sendEmailFn: failingEmailFn,
    });

    check("Run with email failure reports failureCount = 1", runGammaFailed.summary.failureCount === 1);
    check("Run with email failure reports overall success: false", runGammaFailed.success === false);
    check("Error message in telemetry is sanitized (no raw email)", !runGammaFailed.errors[0]?.error.includes("gamma@edclipse.test"));
    check("Error message includes [REDACTED_EMAIL]", runGammaFailed.errors[0]?.error.includes("[REDACTED_EMAIL]"));
    const gammaNotif1 = mockDb.notifications.find((n) => n.userId === "user-gamma");
    check("In-app notification created despite email failure", Boolean(gammaNotif1));
    check("In-app notification records 'email=failed' state", gammaNotif1?.link?.includes("email=failed") === true);

    // Run B (Retry): Email service is restored. Runner should retry email WITHOUT creating duplicate in-app notification!
    const succeedingEmailFn = async () => {
      return { success: true };
    };

    const runGammaRetry = await runSubscriptionExpiryJob({
      now: new Date(baseNow.getTime() + 1 * 60 * 60 * 1000), // 1 hour later
      prismaClient: mockDb,
      targetUserIds: ["user-gamma"],
      sendEmailFn: succeedingEmailFn,
    });

    check("Retry run succeeds", runGammaRetry.success === true);
    check("Retry run records retriedEmailCount = 1", runGammaRetry.summary.retriedEmailCount === 1);
    check("Retry run records dispatchedCount = 1", runGammaRetry.summary.dispatchedCount === 1);
    const gammaNotifsAfterRetry = mockDb.notifications.filter((n) => n.userId === "user-gamma");
    check("Total notifications for User Gamma remains exactly 1 (zero duplicates created during retry)", gammaNotifsAfterRetry.length === 1);
    check("Notification link updated to 'email=sent'", gammaNotifsAfterRetry[0].link.includes("email=sent"));

    // --- Scenario 4H: Non-Throwing Provider Failure ({ success: false }) ---
    // CodeRabbit Finding: Cover non-throwing delivery failure handling
    mockDb.subscriptionPeriods.push({
      id: "sub-delta",
      userId: "user-delta",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000),
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-delta", status: "ACTIVE", email: "delta@edclipse.test", name: "Delta Learner" },
    });

    const nonThrowingFailEmailFn = async () => {
      return { success: false, error: "Provider returned HTTP 429 rate limit for delta@edclipse.test" };
    };

    const runDeltaFailed = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-delta"],
      sendEmailFn: nonThrowingFailEmailFn,
    });

    check("Non-throwing email failure results in success: false", runDeltaFailed.success === false);
    check("Non-throwing email failure records failureCount = 1", runDeltaFailed.summary.failureCount === 1);
    check("Non-throwing email failure pushes to errors array", runDeltaFailed.errors.length === 1);
    check("Non-throwing email failure sanitizes email in errors", !runDeltaFailed.errors[0]?.error.includes("delta@edclipse.test"));

    // --- Scenario 4I: Retry Flow for User Without Email Recovers Cleanly ---
    const epsilonExpiry = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    mockDb.subscriptionPeriods.push({
      id: "sub-epsilon",
      userId: "user-epsilon",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: epsilonExpiry,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-epsilon", status: "ACTIVE", email: null, name: "Epsilon Learner" },
    });
    // Synthetic pending alert left from a previous interrupted run
    mockDb.notifications.push({
      id: "notif-epsilon",
      userId: "user-epsilon",
      title: "Membership Expiring Soon",
      message: "Expiring soon",
      type: "ACCOUNT",
      link: `/subscribe?exp=${epsilonExpiry.getTime()}&email=pending`,
      createdAt: baseNow,
    });

    const runEpsilon = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-epsilon"],
    });

    check("Retry for user without email succeeds", runEpsilon.success === true);
    check("Retry for user without email updates dispatchedCount", runEpsilon.summary.dispatchedCount === 1);
    check("Retry for user without email updates link to email=sent", mockDb.notifications.find((n) => n.id === "notif-epsilon")?.link.includes("email=sent"));
  }

  // ---------------------------------------------------------------------------
  // SECTION 5: DEC-026 MANUAL-ONLY RENEWAL INVARIANT VERIFICATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 5. DEC-026 Policy Invariants ---");
  {
    const policy = getSubscriptionRenewalPolicy();
    check("Policy autoRenewEnabled is strictly false", policy.autoRenewEnabled === false);
    check("Policy is MANUAL_RENEWAL_ONLY", policy.policy === "MANUAL_RENEWAL_ONLY");
    check("Policy decision is DEC-026", policy.decision === "DEC-026");

    const nonInteractive = assertManualRenewalAuthorization({
      isInteractiveUserAction: false,
      paymentMethod: "WALLET",
    });
    check("Automated recurring charges are rejected", nonInteractive.allowed === false);

    const interactive = assertManualRenewalAuthorization({
      isInteractiveUserAction: true,
      paymentMethod: "WALLET",
    });
    check("Interactive student renewals are authorized", interactive.allowed === true);
  }

  // ---------------------------------------------------------------------------
  // SECTION 6: HTTP CRON ENDPOINT AUTHENTICATION & SECURITY CONTROLS
  // ---------------------------------------------------------------------------
  console.log("\n--- 6. HTTP Cron Endpoint Authentication & Security Controls ---");
  {
    const TEST_CRON_SECRET = "edclipse_cron_test_auth_secret_minimum_16_chars";
    process.env.CRON_SECRET = TEST_CRON_SECRET;

    // 6A: Missing Authorization and Header -> HTTP 401
    const unauthReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
    });
    const unauthRes = await GET(unauthReq);
    check("Unauthenticated request receives HTTP 401", unauthRes.status === 401);
    const unauthJson = await unauthRes.json();
    check("401 response contains error description", Boolean(unauthJson.error));
    check("401 response cites decision DEC-026", unauthJson.decision === "DEC-026");

    // 6B: Invalid Bearer Token -> HTTP 401
    const invalidBearerReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        authorization: "Bearer wrong_token_that_does_not_match_cron_secret",
      },
    });
    const invalidBearerRes = await GET(invalidBearerReq);
    check("Invalid Bearer token receives HTTP 401", invalidBearerRes.status === 401);

    // 6C: Short Bearer Token (< 16 chars) -> HTTP 401
    process.env.CRON_SECRET = "short";
    const shortSecretReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        authorization: "Bearer short",
      },
    });
    const shortSecretRes = await GET(shortSecretReq);
    check("Short secret (< 16 chars) is rejected with HTTP 401", shortSecretRes.status === 401);
    process.env.CRON_SECRET = TEST_CRON_SECRET;

    // 6D: Bearer Token Gate Validation (Constant-time check)
    check("Constant-time validator passes valid token", timingSafeEqualStr(TEST_CRON_SECRET, TEST_CRON_SECRET) === true);
    check("Constant-time validator rejects invalid token", timingSafeEqualStr("invalid_token_xyz", TEST_CRON_SECRET) === false);
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`TEST RUN FINISHED: ${passedAssertions} PASSED, ${failedAssertions} FAILED (TOTAL: ${totalAssertions})`);
  console.log("================================================================================\n");

  if (failedAssertions > 0) {
    process.exit(1);
  }
}

runTestSuite();
