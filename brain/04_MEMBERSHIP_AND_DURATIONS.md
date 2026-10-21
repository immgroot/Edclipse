# Membership & Duration System — EDCLIPSE

This document details the membership system, platform access windows, expiration rules, duration calculations, and administrative controls in **EDCLIPSE** ("Premium learning. Within reach.").

---

> [!IMPORTANT]
> **AUTHORITATIVE RECONCILIATION NOTICE (October 20, 2026; Reconciled October 21, 2026)**:
> Per founder decisions `DEC-001`, `DEC-004`, `DEC-007`, and `DEC-026` through `DEC-030` in [`brain/EDCLIPSE_DECISION_REGISTER.md`](EDCLIPSE_DECISION_REGISTER.md) and [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md):
> 1. All platform membership periods are standardized to **30 DAYS** (Starter, Core, Plus, Elite). Historical 45-day duration periods described below are **SUPERSEDED**.
> 2. The legacy "One-Time 24-Hour Trial" and 0-allowance model is **SUPERSEDED** by the permanent **Starter Free Tier** (1 credit upon email verification, 1 credit per rolling 30-day account cycle, strictly non-stacking with max balance 1, manual redemption, and YouTube-style pre-roll and 50% mid-roll video ads).
> 3. Unused Starter credits expire at 30-day cycle boundaries. Learning progress, notes, and history remain 100% preserved. Ads NEVER award credits.
> 4. Paid tiers (Core, Plus, Elite) have distinct first-purchase and renewal allowances, **admin-editable** (Starter: 1/1, Core: 2/1, Plus: 5/3, Elite: 8/5 confirmed baseline catalog defaults per `DEC-030`).
> 5. **Manual Renewal Only (`DEC-026` / `OPEN-DEC-01`)**: Subscriptions do NOT auto-renew or charge cards/wallets every 30 days. Pre-expiry notifications alert learners.
> 6. **Starter Pause During Paid Subscriptions (`DEC-027` / `OPEN-DEC-02`)**: Starter credit issuance pauses during active paid subscriptions; no deferred accumulation; resumes deterministically post-expiry.
> 7. **30-Day Course Access Duration on Redemption (`DEC-028` / `OPEN-DEC-03`)**: Each redeemed credit grants strictly **30 full days** from redemption timestamp (`now + 30 days`), independent of membership cycle boundary.
> 8. **Cash Purchases 100% Ad-Free (`DEC-029` / `OPEN-DEC-04`)**: Directly purchased courses are 100% ad-free during valid access period, even on Starter accounts.
> 9. The historical specifications below are preserved for architectural and database migration auditability. New engineering must conform to [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md).

---

## 1. Product Model & Membership Architecture

In **EDCLIPSE**, account approval is decoupled from paid subscriptions.

### 1.1 Corrected Product Model: Approval $\to$ Free Tier
> [!IMPORTANT]
> **Account approval is NOT a paid subscription!**
> A newly approved student enters the **Free Tier**:
> - `membershipType = "NONE"`
> - `membershipStartedAt = null`
> - `membershipExpiresAt = null`
> - `freeCourseAllowance = 0`
> 
> Approval merely verifies student identity and unlocks platform access. It does NOT automatically grant a paid 45-day membership or free course allowances.
> To access course curricula, Free Tier students have three clear paths:
> 1. **One-Time 24-Hour Trial**: Exactly 1 lifetime trial for 1 course (timer begins on student activation).
> 2. **Paid Subscription / Offer**: (e.g. Welcome Offer $5.99 for 45 days + included course quota).
> 3. **Individual Course Purchase**: Paid independently using stored wallet balance or direct payment (remains active even if subscriptions expire).

### 1.2 Membership Types

1. **Free Tier (`membershipType: "NONE"`)**:
   - Newly approved students, or students whose paid subscriptions have expired.
   - Holds 0 subscription allowance, but retains wallet balance, notes, bookmarks, and independently purchased courses.
   - Eligible for the lifetime one-time 24-hour course trial.

2. **Standard Time-Limited (`membershipType: "NORMAL"`)**:
   - Activated only when a student purchases an eligible offer (e.g. Welcome Offer) or redeems loyalty points.
   - Starts at `membershipStartedAt` and terminates at `membershipExpiresAt` (e.g. 45 days).
   - Allowance is snapshotted into `SubscriptionPeriod`. Unused allowance expires with the subscription.

3. **Unlimited / Permanent (`membershipType: "UNLIMITED"`)**:
   - Granted to administrators, instructors, VIP students, or permanent accounts.
   - `membershipExpiresAt` is `null`.
   - Never expires; `daysRemaining` evaluates to `Infinity`.

---

## 2. Expiration Logic & Evaluation Function

The central authorization engine provides `checkMembershipActive(user)` in `src/lib/auth-server.ts`:

```typescript
export function checkMembershipActive(user: {
  membershipType: string;
  membershipExpiresAt: Date | null;
}): {
  isActive: boolean;
  isUnlimited: boolean;
  daysRemaining: number;
} {
  if (user.membershipType === "UNLIMITED") {
    return { isActive: true, isUnlimited: true, daysRemaining: Infinity };
  }

  if (!user.membershipExpiresAt) {
    return { isActive: false, isUnlimited: false, daysRemaining: 0 };
  }

  const now = new Date();
  const diffMs = user.membershipExpiresAt.getTime() - now.getTime();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const isActive = diffMs > 0;

  return { isActive, isUnlimited: false, daysRemaining };
}
```

---

## 3. Canonical Membership State Machine

To prevent UI and authorization contradictions (e.g. badge showing `EXPIRED` while expiration date shows `No expiry`), the system follows four strict state rules:

| Condition | Canonical Status | UI Badge | Display Expiry |
| :--- | :--- | :--- | :--- |
| `UNLIMITED` + `null` | **Permanent / Unlimited** | `UNLIMITED` (violet) | `No expiry (Unlimited)` |
| `NORMAL` + `expiresAt > now` | **Active** | `X DAYS LEFT` (emerald) | `MM/DD/YYYY` |
| `NORMAL` + `expiresAt <= now` | **Expired / Inactive** | `EXPIRED` (rose) | `MM/DD/YYYY` (past date) |
| `NORMAL` + `null` | **Expired / Inactive** | `EXPIRED` (rose) | `Not set / Expired` |

> [!NOTE]
> `No expiry (Unlimited)` is **strictly reserved** for `membershipType === "UNLIMITED"`. A standard account with a missing or elapsed date is never displayed as unlimited.

---

## 4. Administrative Membership Controls & Transitions

Administrators manage user memberships via `POST /api/admin/users/[id]/membership`:

| Action | Parameters | Transition Behavior | Resulting State |
| :--- | :--- | :--- | :--- |
| `EXTEND` | `{ days: number }` | Adds N days (+30, +45, +90). If account is active, extends from `currentExpiry`. If expired or unlimited, extends from `now`. Converts `UNLIMITED` &rarr; `NORMAL`. | `NORMAL` + future date |
| `SET_DATE` | `{ customDate: string }`| Sets custom date (end-of-day 23:59:59.999 for YYYY-MM-DD). Converts `UNLIMITED` &rarr; `NORMAL`. | `NORMAL` + specified date |
| `RENEW` | *none* | Sets `membershipStartedAt = now` and `membershipExpiresAt = now + 45 days`. Converts `UNLIMITED` &rarr; `NORMAL`. | `NORMAL` + 45 days |
| `MAKE_UNLIMITED` | *none* | Atomically sets `membershipType = "UNLIMITED"` and `membershipExpiresAt = null`. | `UNLIMITED` + `null` |
| `EXPIRE` / `EXPIRE_NOW` | *none* | Atomically sets `membershipType = "NORMAL"` and `membershipExpiresAt = now - 60s` (elapsed timestamp). Converts `UNLIMITED` &rarr; `NORMAL`. | `NORMAL` + past date (EXPIRED) |

All membership modifications record structured `AccountAction` events for historical auditing.

---

## 5. Re-Approval & Membership Refresh

When an administrator reviews a previously `REJECTED` account and clicks "Re-Approve Account":
1. The user's account transitions to `ACTIVE`.
2. The system checks if `membershipExpiresAt` is null or in the past.
3. If elapsed or unset, it initializes a fresh 45-day membership window (`membershipStartedAt = now()`, `membershipExpiresAt = now() + 45 days`).
4. An `AccountAction` of type `RE_APPROVE` is logged with administrative context.
5. An approval confirmation email is dispatched to the learner.

---

## 6. Student Visibility

On the student account page (`/account`) and dashboard (`/`), the student sees:
- A prominent status badge: `Active • X days remaining` or `Unlimited Access`.
- Exact calendar expiration date (`Access valid until MM/DD/YYYY`).
- Transparent warning when fewer than 5 days remain.
- Active subscription plan name (`Welcome Offer`, `Standard Membership`).
- Free course allowance quota with exact used and remaining counts (`X of Y used`).
- Loyalty points balance, personal referral link, and reward catalog with one-click redemption.

---

## 7. Subscription Period & Offer Architecture

To decouple marketing promotions from historical user access, the system introduces a two-tier subscription architecture:
1. **`Offer`**: Defines the promotional package in the catalog (`code`, `durationDays`, `baseAllowance`, `bonusAllowance`, `priceMinor`, `currency`, `bonusLoyaltyPoints`, `eligibility`).
2. **`SubscriptionPeriod`**: Stores an active or historical grant for a student.

### 7.1 Immutable Benefit Snapshots
`SubscriptionPeriod` captures immutable benefit snapshots at activation time:
- `offerNameSnapshot`
- `durationDaysSnapshot`
- `baseAllowanceSnapshot`
- `bonusAllowanceSnapshot`
- `totalAllowanceSnapshot`
- `priceSnapshot`
- `currencySnapshot`

> [!IMPORTANT]
> If an administrator alters or pauses an Offer in `/admin/offers`, existing active and historical student subscriptions **never change**. The student keeps exactly what was granted.

---

## 8. Anti-Stacking, Course Expiration & Paid Course Independence

### 8.1 Strict Anti-Stacking Rule
To prevent double-billing and overlapping quotas, a student may hold **at most ONE active subscription period** at any given time.
- Attempting to subscribe while holding an active subscription period immediately returns `{ error: "ACTIVE_SUBSCRIPTION_EXISTS" }`.
- Renewals and plan switches occur seamlessly when the active subscription expires.

### 8.2 Subscription-Tied Course Expiration (SUPERSEDED BY DEC-028)
> [!WARNING]
> **SUPERSEDED BY DEC-028 / OPEN-DEC-03 (October 21, 2026)**:
> The historical rule below setting `expiresAt = subscriptionPeriod.expiresAt` is **SUPERSEDED**. Per `DEC-028`, each course unlocked via credit redemption grants strictly **30 full days** from the exact timestamp of redemption (`Enrollment.expiresAt = now + 30 days`), completely independent of when the active subscription period ends.
> *Implementation Discrepancy Note*: In the existing codebase, `src/app/api/courses/[slug]/enroll/route.ts` lines 266 and 279 currently set `expiresAt: activeSub.expiresAt`. In the upcoming business logic implementation phase, this must be updated to `expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)` along with regression test updates.

- *(Historical Rule - Preserved for Audit)*: Courses enrolled via subscription allowances have `consumesFreeSlot = true` and `subscriptionPeriodId = period.id`.
- *(Historical Rule - Preserved for Audit)*: The enrollment's `expiresAt` was originally set directly to `subscriptionPeriod.expiresAt`.
- Unused course allowance slots expire with the subscription period and do not roll over.

### 8.3 Paid Course Independence
- Courses purchased independently (`enrollmentType: "PAID"`) consume **0 subscription allowance slots**.
- Paid enrollments have independent durations (e.g. 90 days or unlimited) and **remain fully accessible** even if the student's platform membership or subscription period expires.

---

## 9. Loyalty & Referral System

### 9.1 Referral Flow & Anti-Abuse
1. Every user is provisioned a unique referral code (`referralCode`).
2. Students share their referral link: `${APP_URL}/register?ref=${code}`.
3. Registration creates a `PENDING` referral record in `prisma.referral`. **0 points are awarded**.
4. **Anti-Abuse Qualification**: Points (+50) are only awarded when the referred friend activates an eligible subscription or purchases a course.
5. All points are recorded in the `LoyaltyTransaction` immutable ledger.

### 9.2 Reward Redemption Catalog
- Pre-seeded rewards:
  - **Free 45-Day Subscription Extension** (100 points, `FREE_SUBSCRIPTION`): Extends active membership by 45 days.
  - **Bonus Course Selection** (40 points, `BONUS_COURSE_ALLOWANCE`): Grants +1 bonus course allowance slot immediately.
- Administrators can manually adjust points via `POST /api/admin/loyalty/adjust` with audit trail recording.

---

## 10. Secure Subscription Purchase Flow & Quick Purchase Architecture

### 10.1 Authoritative Wallet Purchase (`/api/offers/[id]/subscribe` & `/purchase-with-wallet`)
- **Server-Authoritative**: Executes `purchaseOfferWithWallet(userId, offerId)` where offer details and pricing are pulled strictly from the database. Client prices are never trusted.
- **Anti-Stacking**: Rejects requests if student holds an active subscription period (`expiresAt > now`).
- **Strict Balance Enforcement**:
  - If `offer.priceMinor > 0` and `user.walletBalanceMinor < offer.priceMinor`, immediately returns:
    `{ success: false, code: "INSUFFICIENT_FUNDS", error: "...", requiredMinor, currentBalanceMinor }`
  - Zero database mutations occur (no subscription period, no allowance change, no loyalty points, no balance change).
- **Atomic Transaction**:
  1. Validates funds and atomically decrements `walletBalanceMinor`.
  2. Creates verified `Payment` record with unique order receipt (`EDC-PAY-XXXXXX`).
  3. Records `SUBSCRIPTION_PURCHASE` in `WalletTransaction` ledger.
  4. Creates `SubscriptionPeriod` with immutable snapshots (`durationDaysSnapshot`, `baseAllowanceSnapshot`, `totalAllowanceSnapshot`, etc.).
  5. Updates user membership duration and course allowance quota.
  6. Awards loyalty bonus points and records in `LoyaltyTransaction`.
  7. Increments offer redemptions, generates notification, and records `AuditLog`.

### 10.2 Quick Purchase Flow (`/api/offers/[id]/quick-purchase`)
- Designed for learners paying externally via Discord support tickets or manual bank/crypto transfers.
- Generates an `AWAITING_PAYMENT` order (`EDC-SUB-XXXXXX`).
- Snapshots offer name, regular price, purchase price, duration days, allowance, and loyalty bonus.
- **Critical Security Invariant**: Quick Purchase does **NOT** grant memberships, activate allowances, or increment loyalty points. The student remains in their current state until manual admin verification.
- Pre-verification receipts are prominently stamped **"Order / Payment Request"** (not a paid receipt) and provide copyable order numbers and direct Discord ticket instructions.

### 10.3 Admin Verification & Rejection
- **Verification (`POST /api/admin/payments/[id]/verify`)**:
  - Atomically marks payment `VERIFIED`, creates `SubscriptionPeriod`, sets user membership dates and allowance, awards loyalty bonus, and qualifies referrals.
  - Idempotent: repeated calls safely return without duplicate activations.
- **Rejection (`POST /api/admin/payments/[id]/reject`)**:
  - Requires mandatory rejection reason from administrator.
  - Marks payment `REJECTED`, records rejection timestamp and admin ID, and notifies the student.

