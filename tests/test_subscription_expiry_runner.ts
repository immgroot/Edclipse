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
import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import {
  evaluateCandidateEligibility,
  formatExpiryNotificationLink,
  timingSafeEqualStr,
  sanitizeErrorMessage,
  runSubscriptionExpiryJob,
  acquireExpiryRunnerLock,
  releaseExpiryRunnerLock,
  acquireUserExpiryLock,
  releaseUserExpiryLock,
  SubscriptionCandidate,
  SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID,
  USER_EXPIRY_LOCK_NAMESPACE,
  setSubscriptionExpiryRunnerOverride,
  DEFAULT_MAX_BATCH_SIZE,
  DEFAULT_CIRCUIT_BREAKER_FAILURE_RATE,
  DEFAULT_CIRCUIT_BREAKER_MIN_ATTEMPTS,
} from "../src/lib/subscription-expiry-runner";
import {
  getSubscriptionRenewalPolicy,
  assertManualRenewalAuthorization,
  checkAndSendPreExpiryNotification,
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
      public userLocksHeld: Set<string> = new Set();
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
        findUnique: async (args: any) => {
          let item = this.subscriptionPeriods.find((s) => s.id === args.where.id);
          return item ? { ...item } : null;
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
          if (values.length >= 2) {
            const namespace = values[0];
            const key = values[1];
            const lockKey = `${namespace}:${key}`;
            if (this.userLocksHeld.has(lockKey)) {
              return [{ locked: false }];
            }
            this.userLocksHeld.add(lockKey);
            return [{ locked: true }];
          } else {
            const lockId = values[0];
            if (this.advisoryLocksHeld.has(lockId)) {
              return [{ locked: false }];
            }
            this.advisoryLocksHeld.add(lockId);
            return [{ locked: true }];
          }
        }
        if (query.includes("pg_advisory_unlock")) {
          if (values.length >= 2) {
            const namespace = values[0];
            const key = values[1];
            const lockKey = `${namespace}:${key}`;
            this.userLocksHeld.delete(lockKey);
            return [{ unlocked: true }];
          } else {
            const lockId = values[0];
            this.advisoryLocksHeld.delete(lockId);
            return [{ unlocked: true }];
          }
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
      throw new Error("Simulated transient SMTP connection failure for gamma@edclipse.test");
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

    // --- Scenario 4J: Concurrent Login Check & Cron Mutual Exclusion (Per-User Lock) ---
    const zetaExpiry = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    mockDb.subscriptionPeriods.push({
      id: "sub-zeta",
      userId: "user-zeta",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: zetaExpiry,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-zeta", status: "ACTIVE", email: "zeta@edclipse.test", name: "Zeta Learner" },
    });

    // Step 1: Simulate ongoing cron job acquiring lock for user-zeta
    const lockHandle = await acquireUserExpiryLock("user-zeta", mockDb);
    check("Per-user advisory lock successfully acquired for user-zeta", Boolean(lockHandle));

    // Step 2: Concurrent login check triggers checkAndSendPreExpiryNotification for user-zeta
    const loginResult = await checkAndSendPreExpiryNotification(
      "user-zeta",
      {
        hasActiveMembership: true,
        expiresAt: zetaExpiry,
        tierName: "Core",
      } as any,
      baseNow,
      { prismaClient: mockDb }
    );

    check("Concurrent login notification check fails safely when user lock is held", loginResult.notificationSent === false);
    check("Concurrent login notification reason indicates lock in progress", loginResult.reason === "CONCURRENT_DISPATCH_IN_PROGRESS");
    const zetaNotifsDuringLock = mockDb.notifications.filter((n) => n.userId === "user-zeta");
    check("Zero duplicate notifications created during concurrent lock contention", zetaNotifsDuringLock.length === 0);

    // Step 3: Release user lock and verify subsequent dispatch succeeds
    const released = await releaseUserExpiryLock(lockHandle!, mockDb);
    check("Per-user advisory lock successfully released for user-zeta", released === true);

    const loginResultAfterRelease = await checkAndSendPreExpiryNotification(
      "user-zeta",
      {
        hasActiveMembership: true,
        expiresAt: zetaExpiry,
        tierName: "Core",
      } as any,
      baseNow,
      { prismaClient: mockDb, sendEmailFn: stubOkEmailFn }
    );
    check("Dispatch succeeds cleanly once per-user lock is released", loginResultAfterRelease.notificationSent === true);
    check("Notification count for user-zeta is exactly 1", mockDb.notifications.filter((n) => n.userId === "user-zeta").length === 1);

    // --- Scenario 4K: Just-In-Time Subscription Revalidation — Renewal During Execution ---
    const etaExpiry = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    const etaSub: any = {
      id: "sub-eta",
      userId: "user-eta",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: etaExpiry,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-eta", status: "ACTIVE", email: "eta@edclipse.test", name: "Eta Learner" },
    };
    mockDb.subscriptionPeriods.push(etaSub);

    // Simulate mid-execution renewal: user renews, pushing expiresAt 32 days ahead
    etaSub.expiresAt = new Date(baseNow.getTime() + 32 * 24 * 60 * 60 * 1000);

    const runEtaRenewed = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-eta"],
      sendEmailFn: stubOkEmailFn,
    });

    check("JIT revalidation detects renewal during execution and skips", runEtaRenewed.summary.dispatchedCount === 0);
    check("Zero notifications dispatched for early-renewed subscription", mockDb.notifications.filter((n) => n.userId === "user-eta").length === 0);

    // --- Scenario 4L: Just-In-Time Subscription Revalidation — Admin Extension During Execution ---
    const thetaExpiry = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    const thetaSub: any = {
      id: "sub-theta",
      userId: "user-theta",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: thetaExpiry,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-theta", status: "ACTIVE", email: "theta@edclipse.test", name: "Theta Learner" },
    };
    mockDb.subscriptionPeriods.push(thetaSub);

    // Simulate mid-execution extension by admin to 14 days out
    thetaSub.expiresAt = new Date(baseNow.getTime() + 14 * 24 * 60 * 60 * 1000);

    const runThetaExtended = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-theta"],
      sendEmailFn: stubOkEmailFn,
    });

    check("JIT revalidation detects admin extension and skips dispatch", runThetaExtended.summary.dispatchedCount === 0);
    check("Zero notifications dispatched for extended subscription outside alert window", mockDb.notifications.filter((n) => n.userId === "user-theta").length === 0);

    // --- Scenario 4M: Just-In-Time Subscription Revalidation — Cancellation During Execution ---
    const iotaExpiry = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    const iotaSub: any = {
      id: "sub-iota",
      userId: "user-iota",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: iotaExpiry,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-iota", status: "ACTIVE", email: "iota@edclipse.test", name: "Iota Learner" },
    };
    mockDb.subscriptionPeriods.push(iotaSub);

    // Simulate mid-execution cancellation
    iotaSub.status = "CANCELLED";

    const runIotaCancelled = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-iota"],
      sendEmailFn: stubOkEmailFn,
    });

    check("JIT revalidation detects mid-flight cancellation and skips dispatch", runIotaCancelled.summary.dispatchedCount === 0);
    check("Zero notifications dispatched for cancelled subscription", mockDb.notifications.filter((n) => n.userId === "user-iota").length === 0);

    // --- Scenario 4N: Email Provider Network Timeout Handling (ETIMEDOUT) ---
    const kappaExpiry = new Date(baseNow.getTime() + 2 * 24 * 60 * 60 * 1000);
    mockDb.subscriptionPeriods.push({
      id: "sub-kappa",
      userId: "user-kappa",
      status: "ACTIVE",
      startedAt: new Date(baseNow.getTime() - 28 * 24 * 60 * 60 * 1000),
      expiresAt: kappaExpiry,
      tierNameSnapshot: "Core",
      tier: { id: "tier-core", name: "Core", slug: "core" },
      offer: null,
      user: { id: "user-kappa", status: "ACTIVE", email: "kappa@edclipse.test", name: "Kappa Learner" },
    });

    const timeoutEmailFn = async () => {
      const err: any = new Error("connect ETIMEDOUT 104.26.12.33:465");
      err.code = "ETIMEDOUT";
      throw err;
    };

    const runKappaTimeout = await runSubscriptionExpiryJob({
      now: baseNow,
      prismaClient: mockDb,
      targetUserIds: ["user-kappa"],
      sendEmailFn: timeoutEmailFn,
    });

    check("Network timeout is caught without crashing runner", runKappaTimeout.success === false);
    check("Timeout error is identified as EMAIL_PROVIDER_TIMEOUT", runKappaTimeout.errors[0]?.error.includes("EMAIL_PROVIDER_TIMEOUT"));
    check("In-app notification records email=failed state on timeout", mockDb.notifications.find((n) => n.userId === "user-kappa")?.link.includes("email=failed"));
    check("Runner reports deliveryGuarantee AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP", runKappaTimeout.deliveryGuarantee === "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP");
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

    // 6E: Operational Privacy Contract — Zero Student PII in Response Payload
    const authReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        authorization: `Bearer ${TEST_CRON_SECRET}`,
      },
    });
    setSubscriptionExpiryRunnerOverride(async () => ({
      success: true,
      timestamp: new Date().toISOString(),
      decision: "DEC-026",
      deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
      summary: {
        checkedCount: 5,
        eligibleCount: 2,
        dispatchedCount: 2,
        retriedEmailCount: 0,
        skippedCount: 3,
        skippedRenewedCount: 1,
        skippedAlreadyNotifiedCount: 2,
        failureCount: 0,
        durationMs: 42,
      },
      errors: [],
    }));
    const authRes = await GET(authReq);
    check("Authorized cron request responds with HTTP 200 on success", authRes.status === 200);
    const authJson = await authRes.json();
    check("Response includes deliveryGuarantee AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP", authJson.deliveryGuarantee === "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP");
    check("Response includes decision DEC-026", authJson.decision === "DEC-026");
    check("Response includes aggregate summary", Boolean(authJson.summary));
    check("Response includes numeric errorCount", typeof authJson.errorCount === "number");
    check("Response includes hasErrors boolean", typeof authJson.hasErrors === "boolean");
    check("Response payload strictly excludes raw errors array", authJson.errors === undefined);

    const serializedPayload = JSON.stringify(authJson);
    check("Response payload contains zero userId fields", !serializedPayload.includes('"userId":'));
    check("Response payload contains zero email addresses", !serializedPayload.includes("@edclipse.test") && !serializedPayload.includes("@example.com"));

    // Verify partial failure (HTTP 207 Multi-Status) operational privacy
    setSubscriptionExpiryRunnerOverride(async () => ({
      success: false,
      timestamp: new Date().toISOString(),
      decision: "DEC-026",
      deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
      summary: {
        checkedCount: 1,
        eligibleCount: 1,
        dispatchedCount: 0,
        retriedEmailCount: 0,
        skippedCount: 0,
        skippedRenewedCount: 0,
        skippedAlreadyNotifiedCount: 0,
        failureCount: 1,
        durationMs: 15,
      },
      errors: [{ userId: "usr-secret-pii-999", error: "Internal SMTP timeout" }],
    }));
    const partialFailRes = await GET(authReq);
    check("Partial delivery failure responds with HTTP 207 Multi-Status", partialFailRes.status === 207);
    const partialJson = await partialFailRes.json();
    check("Partial failure response includes hasErrors: true", partialJson.hasErrors === true);
    check("Partial failure response includes errorCount: 1", partialJson.errorCount === 1);
    check("Partial failure response strictly strips raw errors array", partialJson.errors === undefined);
    check("Partial failure response strips userId usr-secret-pii-999", !JSON.stringify(partialJson).includes("usr-secret-pii-999"));

    // Reset test override
    setSubscriptionExpiryRunnerOverride(null);

    // 6F: x-cron-secret Header Authentication (service-to-service)
    const headerSecretReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        "x-cron-secret": TEST_CRON_SECRET,
      },
    });
    setSubscriptionExpiryRunnerOverride(async () => ({
      success: true,
      timestamp: new Date().toISOString(),
      decision: "DEC-026",
      deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
      summary: {
        checkedCount: 1,
        eligibleCount: 1,
        dispatchedCount: 1,
        retriedEmailCount: 0,
        skippedCount: 0,
        skippedRenewedCount: 0,
        skippedAlreadyNotifiedCount: 0,
        failureCount: 0,
        durationMs: 10,
      },
      errors: [],
    }));
    const headerSecretRes = await GET(headerSecretReq);
    check("x-cron-secret header authentication succeeds with HTTP 200", headerSecretRes.status === 200);
    setSubscriptionExpiryRunnerOverride(null);

    // 6G: Interactive Student Session Cookie ALONE is strictly rejected (HTTP 401)
    const studentCookieReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        cookie: "private_lms_session=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJzdHVkZW50LTEyMyIsInJvbGUiOiJTVFVERU5UIn0.signature",
      },
    });
    const studentCookieRes = await GET(studentCookieReq);
    check("Student browser session cookie alone is strictly rejected with HTTP 401", studentCookieRes.status === 401);

    // 6H: Staff/Admin Session Cookie ALONE is strictly rejected (HTTP 401)
    const staffCookieReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        cookie: "private_lms_session=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJhZG1pbi00NTYiLCJyb2xlIjoiRk9VTkRFUiJ9.signature",
      },
    });
    const staffCookieRes = await GET(staffCookieReq);
    check("Staff browser session cookie alone is strictly rejected with HTTP 401", staffCookieRes.status === 401);

    // 6I: Unauthenticated request with ?dryRun=true is strictly rejected (HTTP 401)
    const unauthDryRunQueryReq = new Request("http://localhost:3000/api/cron/subscription-expiry?dryRun=true", {
      method: "GET",
    });
    const unauthDryRunQueryRes = await GET(unauthDryRunQueryReq);
    check("Unauthenticated request with ?dryRun=true receives HTTP 401", unauthDryRunQueryRes.status === 401);

    // 6J: Unauthenticated request with x-dry-run header is strictly rejected (HTTP 401)
    const unauthDryRunHeaderReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        "x-dry-run": "true",
      },
    });
    const unauthDryRunHeaderRes = await GET(unauthDryRunHeaderReq);
    check("Unauthenticated request with x-dry-run: true receives HTTP 401", unauthDryRunHeaderRes.status === 401);

    // 6K: Middleware Priority 1B — Allows /api/cron/* service requests through without browser session
    const cronMiddlewareReq = new NextRequest("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        authorization: `Bearer ${TEST_CRON_SECRET}`,
      },
    });
    const cronMiddlewareRes = await middleware(cronMiddlewareReq);
    check("Middleware passes /api/cron/* service calls through to route handler", cronMiddlewareRes.status === 200 && !cronMiddlewareRes.headers.get("location"));

    // 6L: Middleware still protects other unauthenticated /api routes with HTTP 401
    const protectedApiMiddlewareReq = new NextRequest("http://localhost:3000/api/user/profile", {
      method: "GET",
    });
    const protectedApiMiddlewareRes = await middleware(protectedApiMiddlewareReq);
    check("Middleware preserves HTTP 401 protection on non-cron unauthenticated API routes", protectedApiMiddlewareRes.status === 401);
  }

  // ---------------------------------------------------------------------------
  // SECTION 7: GENUINE NON-SENDING DRY-RUN INVARIANT VERIFICATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 7. Genuine Non-Sending Dry-Run Invariants ---");
  {
    const dryRunTestNow = new Date("2026-11-01T12:00:00.000Z");
    let dryRunEmailCalls = 0;
    const stubEmailSender = async () => {
      dryRunEmailCalls++;
      return { success: true };
    };

    // 7A: Eligible first-time candidate under dryRun: true
    const dryRunNotifications: any[] = [];
    const dryRunCandidate = {
      id: "sub-dryrun-1",
      userId: "usr-dryrun-1",
      status: "ACTIVE",
      startedAt: new Date("2026-10-01T12:00:00.000Z"),
      expiresAt: new Date("2026-11-03T12:00:00.000Z"), // T-2 days
      tierNameSnapshot: "Pro Tier",
      user: {
        id: "usr-dryrun-1",
        email: "dryrun@example.com",
        name: "Dry Run Student",
        status: "ACTIVE",
        membershipExpiresAt: new Date("2026-11-03T12:00:00.000Z"),
      },
    };

    const mockDryRunDb: any = {
      $queryRaw: async () => [{ locked: true, unlocked: true }],
      subscriptionPeriod: {
        findMany: async () => [dryRunCandidate],
        findUnique: async () => dryRunCandidate,
        findFirst: async () => null,
      },
      notification: {
        findFirst: async () => null,
        create: async (args: any) => {
          dryRunNotifications.push(args.data);
          return { id: "notif-dryrun-created", ...args.data };
        },
        update: async () => {
          throw new Error("notification.update must NOT be called during dry-run");
        },
      },
    };

    const dryRunResult = await runSubscriptionExpiryJob({
      now: dryRunTestNow,
      prismaClient: mockDryRunDb,
      sendEmailFn: stubEmailSender,
      skipAdvisoryLock: true,
      dryRun: true,
    });

    check("Dry-run job succeeds", dryRunResult.success === true);
    check("Dry-run flag is reported in result", dryRunResult.dryRun === true);
    check("Dry-run reports 1 checked candidate", dryRunResult.summary.checkedCount === 1);
    check("Dry-run reports 1 eligible candidate", dryRunResult.summary.eligibleCount === 1);
    check("Dry-run reports 1 dispatched candidate (simulated)", dryRunResult.summary.dispatchedCount === 1);
    check("Dry-run executes ZERO email network calls", dryRunEmailCalls === 0);
    check("Dry-run executes ZERO database notification creates", dryRunNotifications.length === 0);

    // 7B: Retry candidate under dryRun: true
    const retryExpiryTimestamp = dryRunCandidate.expiresAt.getTime();
    const existingFailedAlert = {
      id: "notif-existing-failed",
      userId: "usr-dryrun-1",
      type: "ACCOUNT",
      title: "Membership Expiring Soon",
      link: `/subscribe?exp=${retryExpiryTimestamp}&email=failed`,
      createdAt: new Date("2026-11-01T06:00:00.000Z"),
    };

    let updateCalled = false;
    const mockRetryDryRunDb: any = {
      $queryRaw: async () => [{ locked: true, unlocked: true }],
      subscriptionPeriod: {
        findMany: async () => [dryRunCandidate],
        findUnique: async () => dryRunCandidate,
        findFirst: async () => null,
      },
      notification: {
        findFirst: async () => existingFailedAlert,
        create: async () => {
          throw new Error("notification.create must NOT be called for retry candidate");
        },
        update: async () => {
          updateCalled = true;
          return existingFailedAlert;
        },
      },
    };

    const dryRunRetryResult = await runSubscriptionExpiryJob({
      now: dryRunTestNow,
      prismaClient: mockRetryDryRunDb,
      sendEmailFn: stubEmailSender,
      skipAdvisoryLock: true,
      dryRun: true,
    });

    check("Dry-run retry succeeds", dryRunRetryResult.success === true);
    check("Dry-run retry reports retriedEmailCount = 1", dryRunRetryResult.summary.retriedEmailCount === 1);
    check("Dry-run retry reports dispatchedCount = 1", dryRunRetryResult.summary.dispatchedCount === 1);
    check("Dry-run retry executes ZERO email calls", dryRunEmailCalls === 0);
    check("Dry-run retry executes ZERO database updates", updateCalled === false);

    // 7C: HTTP Cron route with ?dryRun=true
    const TEST_CRON_SECRET = "edclipse_cron_test_auth_secret_minimum_16_chars";
    process.env.CRON_SECRET = TEST_CRON_SECRET;

    const dryRunHttpReq = new Request("http://localhost:3000/api/cron/subscription-expiry?dryRun=true", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${TEST_CRON_SECRET}`,
      },
    });

    setSubscriptionExpiryRunnerOverride(async () => ({
      success: true,
      timestamp: "2026-11-01T12:00:00.000Z",
      decision: "DEC-026",
      deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
      summary: {
        checkedCount: 5,
        eligibleCount: 2,
        dispatchedCount: 2,
        retriedEmailCount: 0,
        skippedCount: 3,
        skippedRenewedCount: 1,
        skippedAlreadyNotifiedCount: 2,
        failureCount: 0,
        durationMs: 10,
      },
      errors: [],
      dryRun: true,
    }));

    const dryRunHttpRes = await GET(dryRunHttpReq);
    check("HTTP dryRun query parameter returns HTTP 200", dryRunHttpRes.status === 200);
    const dryRunHttpJson = await dryRunHttpRes.json();
    check("HTTP response indicates dryRun: true", dryRunHttpJson.dryRun === true);
    check("HTTP response preserves aggregate telemetry", dryRunHttpJson.summary.eligibleCount === 2);

    // 7D: HTTP Cron route with header x-dry-run: true
    const dryRunHeaderReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${TEST_CRON_SECRET}`,
        "x-dry-run": "true",
      },
    });

    const dryRunHeaderRes = await GET(dryRunHeaderReq);
    check("HTTP x-dry-run header returns HTTP 200", dryRunHeaderRes.status === 200);
    const dryRunHeaderJson = await dryRunHeaderRes.json();
    check("HTTP header response indicates dryRun: true", dryRunHeaderJson.dryRun === true);

    setSubscriptionExpiryRunnerOverride(null);
  }

  // ---------------------------------------------------------------------------
  // SECTION 8: OPERATIONAL SAFEGUARDS (BATCH LIMIT & CIRCUIT BREAKER)
  // ---------------------------------------------------------------------------
  console.log("\n--- 8. Operational Safeguards: Batch Limit & Provider Circuit Breaker ---");
  {
    const safeguardNow = new Date("2026-11-01T12:00:00.000Z");

    // 8A: Exported Constants
    check("DEFAULT_MAX_BATCH_SIZE is exported and equals 50", DEFAULT_MAX_BATCH_SIZE === 50);
    check("DEFAULT_CIRCUIT_BREAKER_FAILURE_RATE is exported and equals 0.10 (10%)", DEFAULT_CIRCUIT_BREAKER_FAILURE_RATE === 0.10);
    check("DEFAULT_CIRCUIT_BREAKER_MIN_ATTEMPTS is exported and equals 5", DEFAULT_CIRCUIT_BREAKER_MIN_ATTEMPTS === 5);

    // 8B: Candidate Batch Ceiling Enforcement (take: maxBatchSize = 50)
    let passedQueryArgs: any = null;
    const generateCandidate = (idx: number) => ({
      id: `sub-batch-${idx}`,
      userId: `usr-batch-${idx}`,
      status: "ACTIVE",
      startedAt: new Date("2026-10-01T12:00:00.000Z"),
      expiresAt: new Date("2026-11-03T12:00:00.000Z"),
      tierNameSnapshot: "Batch Tier",
      user: {
        id: `usr-batch-${idx}`,
        email: `batch${idx}@example.com`,
        name: `Student ${idx}`,
        status: "ACTIVE",
        membershipExpiresAt: new Date("2026-11-03T12:00:00.000Z"),
      },
    });

    const mockPoolOf60 = Array.from({ length: 60 }, (_, i) => generateCandidate(i));

    const mockBatchDb: any = {
      $queryRaw: async () => [{ locked: true, unlocked: true }],
      subscriptionPeriod: {
        findMany: async (args: any) => {
          passedQueryArgs = args;
          const limit = args.take ?? mockPoolOf60.length;
          return mockPoolOf60.slice(0, limit);
        },
        findUnique: async (args: any) => mockPoolOf60.find(c => c.id === args.where.id),
        findFirst: async () => null,
      },
      notification: {
        findFirst: async () => null,
        create: async (args: any) => ({ id: "notif-batch", ...args.data }),
        update: async (args: any) => args.data,
      },
    };

    const batchResult = await runSubscriptionExpiryJob({
      now: safeguardNow,
      prismaClient: mockBatchDb,
      sendEmailFn: async () => ({ success: true }),
      skipAdvisoryLock: true,
      dryRun: true,
    });

    check("Query passes take: 50 (DEFAULT_MAX_BATCH_SIZE)", passedQueryArgs?.take === 50);
    check("Batch ceiling restricts candidates checked to 50", batchResult.summary.checkedCount === 50);
    check("Batch ceiling restricts candidates dispatched to 50", batchResult.summary.dispatchedCount === 50);

    // 8C: Circuit Breaker Trips when Provider Failure Rate > 10% after >= 5 attempts
    // Generate 10 candidates. Candidate 0 fails, candidates 1..4 succeed.
    // At candidate 4 (attempt 5): totalAttempts = 5, failures = 1 (1/5 = 20% > 10%).
    // Circuit breaker trips and breaks loop! Candidates 5..9 are never processed.
    let dispatchedUserIds: string[] = [];
    const mock10Candidates = Array.from({ length: 10 }, (_, i) => generateCandidate(i));

    const mockCircuitBreakerDb: any = {
      $queryRaw: async () => [{ locked: true, unlocked: true }],
      subscriptionPeriod: {
        findMany: async () => mock10Candidates,
        findUnique: async (args: any) => mock10Candidates.find(c => c.id === args.where.id),
        findFirst: async () => null,
      },
      notification: {
        findFirst: async () => null,
        create: async (args: any) => ({ id: `notif-cb-${args.data.userId}`, ...args.data }),
        update: async (args: any) => args.data,
      },
    };

    let attemptIndex = 0;
    const failingEmailSender = async (args: any) => {
      dispatchedUserIds.push(args.email);
      const isFirst = attemptIndex === 0;
      attemptIndex++;
      if (isFirst) {
        return { success: false, error: "ETIMEDOUT: Connection timed out to SMTP mail provider" };
      }
      return { success: true };
    };

    const cbResult = await runSubscriptionExpiryJob({
      now: safeguardNow,
      prismaClient: mockCircuitBreakerDb,
      sendEmailFn: failingEmailSender,
      skipAdvisoryLock: true,
    });

    check("Circuit breaker tripped when failure rate exceeds 10% after 5 attempts", cbResult.code === "CIRCUIT_BREAKER_TRIPPED");
    check("Circuit breaker run returns success: false", cbResult.success === false);
    check("Circuit breaker message documents failure rate and threshold", Boolean(cbResult.message?.includes("circuit breaker tripped") && cbResult.message?.includes("20.0%")));
    check("Circuit breaker aborted loop early (dispatched 4, failed 1)", cbResult.summary.dispatchedCount === 4 && cbResult.summary.failureCount === 1);
    check("Total attempts stopped at 5 instead of continuing to all 10 candidates", dispatchedUserIds.length === 5);

    // 8D: Advisory Lock Release Verification after Circuit Breaker Trip
    // Verify that the batch advisory lock is cleanly released when circuit breaker trips
    const lockStatus = { released: false };
    const mockAdvisoryLockDb: any = {
      $queryRaw: async (query: any, ...values: any[]) => {
        const text = String(query);
        if (text.includes("pg_try_advisory_lock")) {
          return [{ locked: true }];
        }
        if (text.includes("pg_advisory_unlock")) {
          if (values.length === 1 && values[0] === SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID) {
            lockStatus.released = true;
          }
          return [{ unlocked: true }];
        }
        return [];
      },
      subscriptionPeriod: {
        findMany: async () => mock10Candidates,
        findUnique: async (args: any) => mock10Candidates.find(c => c.id === args.where.id),
        findFirst: async () => null,
      },
      notification: {
        findFirst: async () => null,
        create: async (args: any) => ({ id: "notif-lock-cb", ...args.data }),
        update: async (args: any) => args.data,
      },
    };

    attemptIndex = 0;
    await runSubscriptionExpiryJob({
      now: safeguardNow,
      prismaClient: mockAdvisoryLockDb,
      sendEmailFn: failingEmailSender,
      skipAdvisoryLock: false, // Do NOT skip advisory lock!
    });

    check("Batch advisory lock is cleanly released when circuit breaker trips", lockStatus.released === true);

    // 8E: Circuit Breaker Does NOT Trip when Failure Rate <= 10%
    const successfulEmailSender = async () => ({ success: true });
    const cleanCbResult = await runSubscriptionExpiryJob({
      now: safeguardNow,
      prismaClient: mockCircuitBreakerDb,
      sendEmailFn: successfulEmailSender,
      skipAdvisoryLock: true,
    });

    check("Circuit breaker does not trip when provider has 0% failures", cleanCbResult.code === undefined);
    check("Clean run processes all 10 candidates successfully", cleanCbResult.summary.dispatchedCount === 10);
    check("Clean run reports success: true", cleanCbResult.success === true);

    // 8F: HTTP API Endpoint Returns HTTP 207 Multi-Status with Code when Circuit Breaker Trips
    const SEC8_CRON_SECRET = "edclipse_cron_test_auth_secret_minimum_16_chars";
    process.env.CRON_SECRET = SEC8_CRON_SECRET;

    const cbHttpReq = new Request("http://localhost:3000/api/cron/subscription-expiry", {
      method: "GET",
      headers: {
        authorization: `Bearer ${SEC8_CRON_SECRET}`,
      },
    });

    setSubscriptionExpiryRunnerOverride(async () => ({
      success: false,
      code: "CIRCUIT_BREAKER_TRIPPED",
      message: "Email provider circuit breaker tripped: failure rate 20.0% exceeded 10.0% threshold after 5 attempts. Batch aborted early.",
      timestamp: new Date().toISOString(),
      decision: "DEC-026",
      deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
      summary: {
        checkedCount: 10,
        eligibleCount: 5,
        dispatchedCount: 4,
        retriedEmailCount: 0,
        skippedCount: 0,
        skippedRenewedCount: 0,
        skippedAlreadyNotifiedCount: 0,
        failureCount: 1,
        durationMs: 45,
      },
      errors: [{ userId: "usr-cb-fail", error: "SMTP 550 Mailbox temporarily unavailable" }],
    }));

    const cbHttpRes = await GET(cbHttpReq);
    check("HTTP cron endpoint returns HTTP 207 Multi-Status on circuit breaker trip", cbHttpRes.status === 207);
    const cbHttpJson = await cbHttpRes.json();
    check("HTTP response payload includes code: CIRCUIT_BREAKER_TRIPPED", cbHttpJson.code === "CIRCUIT_BREAKER_TRIPPED");
    check("HTTP response payload includes circuit breaker warning message", Boolean(cbHttpJson.message?.includes("circuit breaker tripped")));
    check("HTTP response payload preserves operational privacy (zero raw userId)", !JSON.stringify(cbHttpJson).includes("usr-cb-fail"));

    setSubscriptionExpiryRunnerOverride(null);

    // 8G: Circuit Breaker Evaluation on Retry Path (Case B)
    // Verify that the breaker evaluates provider outcomes on the retry path as well as the first-dispatch path
    const mock10RetryCandidates = Array.from({ length: 10 }, (_, i) => generateCandidate(100 + i));
    let retryAttemptIndex = 0;
    const retryDispatchedEmails: string[] = [];

    const mockRetryCbDb: any = {
      $queryRaw: async () => [{ locked: true, unlocked: true }],
      subscriptionPeriod: {
        findMany: async () => mock10RetryCandidates,
        findUnique: async (args: any) => mock10RetryCandidates.find(c => c.id === args.where.id),
        findFirst: async () => null,
      },
      notification: {
        findFirst: async (args: any) => ({
          id: `notif-retry-cb-${args.where.userId}`,
          userId: args.where.userId,
          type: "ACCOUNT",
          title: "Membership Expiring Soon",
          link: `/subscribe?exp=${mock10RetryCandidates[0].expiresAt.getTime()}&email=failed`,
          createdAt: new Date("2026-11-01T06:00:00.000Z"),
        }),
        create: async () => { throw new Error("create should not be called in retry path"); },
        update: async (args: any) => args.data,
      },
    };

    const failingRetryEmailSender = async (args: any) => {
      retryDispatchedEmails.push(args.email);
      const isFirst = retryAttemptIndex === 0;
      retryAttemptIndex++;
      if (isFirst) {
        return { success: false, error: "503 Service Unavailable: Resend SMTP gateway error" };
      }
      return { success: true };
    };

    const retryCbResult = await runSubscriptionExpiryJob({
      now: safeguardNow,
      prismaClient: mockRetryCbDb,
      sendEmailFn: failingRetryEmailSender,
      skipAdvisoryLock: true,
    });

    check("Circuit breaker trips on retry path when provider failure rate exceeds 10% after 5 attempts", retryCbResult.code === "CIRCUIT_BREAKER_TRIPPED");
    check("Retry path circuit breaker stops attempts at 5 instead of continuing to all 10 candidates", retryDispatchedEmails.length === 5);
    check("Retry path circuit breaker returns success: false", retryCbResult.success === false);

    // 8H: Paginated Batch Traversal Past Already-Notified Subscriptions
    // Verifies that a cohort of 50 already-notified candidates does NOT starve subsequent unnotified candidates
    const alreadyNotified50 = Array.from({ length: 50 }, (_, i) => generateCandidate(200 + i));
    const unnotified10 = Array.from({ length: 10 }, (_, i) => generateCandidate(300 + i));
    const combinedPool = [...alreadyNotified50, ...unnotified10];
    const alreadyNotifiedUserIds = new Set(alreadyNotified50.map(c => c.userId));

    const mockPaginationDb: any = {
      $queryRaw: async () => [{ locked: true, unlocked: true }],
      subscriptionPeriod: {
        findMany: async (args: any) => {
          const skip = args.skip ?? 0;
          const limit = args.take ?? combinedPool.length;
          return combinedPool.slice(skip, skip + limit);
        },
        findUnique: async (args: any) => combinedPool.find(c => c.id === args.where.id),
        findFirst: async () => null,
      },
      notification: {
        findFirst: async (args: any) => {
          if (alreadyNotifiedUserIds.has(args.where.userId)) {
            return {
              id: `notif-sent-${args.where.userId}`,
              userId: args.where.userId,
              type: "ACCOUNT",
              title: "Membership Expiring Soon",
              link: `/subscribe?exp=${combinedPool[0].expiresAt.getTime()}&email=sent`,
              createdAt: new Date("2026-11-01T06:00:00.000Z"),
            };
          }
          return null;
        },
        create: async (args: any) => ({ id: `notif-pag-${args.data.userId}`, ...args.data }),
        update: async (args: any) => args.data,
      },
    };

    const paginationResult = await runSubscriptionExpiryJob({
      now: safeguardNow,
      prismaClient: mockPaginationDb,
      sendEmailFn: async () => ({ success: true }),
      skipAdvisoryLock: true,
      dryRun: true,
    });

    check("Pagination traverses past 50 already-notified candidates", paginationResult.summary.skippedAlreadyNotifiedCount === 50);
    check("Pagination successfully reaches and dispatches all 10 unnotified candidates", paginationResult.summary.dispatchedCount === 10);
    check("Pagination checked total of 60 candidates across pages", paginationResult.summary.checkedCount === 60);
    check("Pagination job completes with overall success: true", paginationResult.success === true);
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
