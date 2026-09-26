# Membership & Duration System — EDCLIPSE

This document details the membership system, platform access windows, expiration rules, duration calculations, and administrative controls in **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Membership Concept

Membership controls **overall platform access** and eligibility to use free course allowance slots. It is decoupled from individual course entitlements.

### 1.1 Inviolable Membership Timing Rule
> [!IMPORTANT]
> The **45-day membership duration strictly begins upon administrator approval**, NEVER upon initial registration or email verification.
> During the `UNVERIFIED` and `PENDING` states, `membershipStartedAt` and `membershipExpiresAt` remain uninitialized (`null`). When an administrator clicks "Approve" (or "Re-Approve"), the system atomically sets:
> - `membershipStartedAt = now()`
> - `membershipExpiresAt = now() + 45 days` (unless pre-configured otherwise)

### 1.2 Membership Types

1. **Standard Time-Limited (`membershipType: "NORMAL"`)**:
   - Accounts are granted a defined access window (default: **45 days** upon approval).
   - Starts at `membershipStartedAt` and terminates at `membershipExpiresAt`.
   - Access remains active as long as `membershipExpiresAt > now()`.

2. **Unlimited / Permanent (`membershipType: "UNLIMITED"`)**:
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

### 8.2 Subscription-Tied Course Expiration
- Courses enrolled via subscription allowances have `consumesFreeSlot = true` and `subscriptionPeriodId = period.id`.
- The enrollment's `expiresAt` is set directly to `subscriptionPeriod.expiresAt`.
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
