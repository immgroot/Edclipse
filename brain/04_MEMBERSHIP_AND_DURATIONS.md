# Membership & Duration System — VAULT LEARN

This document details the membership system, platform access windows, expiration rules, duration calculations, and administrative controls in **VAULT LEARN**.

---

## 1. Membership Concept

Membership controls **overall platform access** and eligibility to use free course allowance slots. It is decoupled from individual course entitlements.

### 1.1 Membership Types

1. **Standard Time-Limited (`membershipType: "NORMAL"`)**:
   - Accounts are granted a defined access window (default: **45 days** upon approval or creation).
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

## 3. Administrative Membership Controls

Administrators manage user memberships via `POST /api/admin/users/[id]/membership`:

| Action | Parameters | Description |
| :--- | :--- | :--- |
| `EXTEND` | `{ days: number }` | Adds N days (e.g. +30, +45, +90) to the current expiration date (or from today if already expired). |
| `SET_DATE` | `{ customDate: string }`| Sets an exact calendar expiration timestamp. |
| `RENEW` | *none* | Resets the start date to now and grants a full fresh 45-day window. |
| `MAKE_UNLIMITED` | *none* | Converts the account to `UNLIMITED` with `membershipExpiresAt = null`. |
| `EXPIRE` | *none* | Immediately sets `membershipExpiresAt = now() - 1s`, cutting access instantly. |

---

## 4. Student Visibility

On the student account page (`/account`) and dashboard (`/`), the student sees:
- A prominent status badge: `Active • X days remaining` or `Unlimited Access`.
- Exact calendar expiration date (`Access valid until MM/DD/YYYY`).
- Transparent warning when fewer than 5 days remain.
