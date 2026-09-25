# Administrative Console & Overrides — EDCLIPSE

This document describes the administrative capabilities, user management tools, access overrides, security auditing, payment verification, and platform controls in **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Administrative Console Map

Administrators hold universal bypass access (`user.role === "ADMIN"`). In addition to universal viewing privileges, the console provides granular management of all learners and content.

```
/admin
├── /admin/users             # User directory, status filtering (UNVERIFIED, PENDING, ACTIVE, SUSPENDED, REJECTED)
├── /admin/users/[id]        # Granular learner profile, membership controls, course grants, audit trail
├── /admin/payments          # Verified payments ledger & automated paid enrollment
├── /admin/courses           # Course catalog, pricing, access duration, publish status
├── /admin/content           # Multi-section curriculum tree editor & attachments
├── /admin/progress          # Paginated cross-course student progress and completion analytics + drill-downs
└── /admin/settings          # Platform configuration, watermark toggle & administrator TOTP MFA
```

---

## 2. Learner Account Management (`/admin/users`)

1. **Status Filtering**:
   - Filter tabs: **All Users**, **Unverified**, **Pending**, **Active**, **Suspended**, **Rejected**.
   - Real-time search by student name or email.
2. **Administrative Transitions**:
   - **Approve**: Immediately transitions `PENDING` &rarr; `ACTIVE`, logs `AccountAction` (`APPROVE`), dispatches notification email, and starts 45-day membership.
   - **Reject Modal**: Opens a modal requiring the administrator to specify a structured rejection reason. Sets status to `REJECTED`, saves reason and admin ID, logs `AccountAction` (`REJECT`), and sends notification email.
   - **Suspend Modal**: Opens a modal requiring a structured suspension reason. Transitions `ACTIVE` &rarr; `SUSPENDED`, saves reason and admin ID, increments `sessionVersion` (immediate device eviction), logs `AccountAction` (`SUSPEND`), and sends notification email.
   - **Reactivate**: Restores access for a suspended user to `ACTIVE`, clearing suspension metadata.
   - **Re-Approve**: Restores access for a rejected user to `ACTIVE`, initializing 45-day membership if expired.

---

## 3. Deep Learner Management (`/admin/users/[id]`)

### 3.1 Status & Reason Banners
- If a user is `REJECTED`, a prominent rose banner displays the rejection timestamp, the administrator who performed the action, and the exact structured reason. A **"Re-Approve Account"** button is provided to restore active status.
- If a user is `SUSPENDED`, an amber banner displays the suspension timestamp, administrator, reason, and a **"Reactivate Account"** button.

### 3.2 Single-Click Force Logout
- Clicking **"Force Logout"** increments `user.sessionVersion` and logs `AccountAction` (`FORCE_LOGOUT`).
- Every active session token held by the student on any browser or mobile device becomes immediately invalid on their next request.

### 3.3 Membership Manager
- Extend membership by **+30**, **+45**, or **+90 days** (extends from current expiry if active, or from `now` if expired/unlimited).
- Set an exact calendar expiration date with automatic end-of-day boundary adjustment (`23:59:59.999`).
- Convert account to **Unlimited / Permanent Access** (`membershipType: "UNLIMITED"`, `membershipExpiresAt: null`).
- **Expire Now** (`EXPIRE_NOW` / `EXPIRE`): Immediately sets `membershipType = "NORMAL"` and `membershipExpiresAt = now - 60s`, cleanly expiring both standard and unlimited accounts without state contradictions.

### 3.4 Free Course Allowance Manager
- Dynamically adjust the student's free course allowance (e.g. increase from 5 to 10).
- Toggle unlimited free course enrollments (`isUnlimitedFreeCourses`).

### 3.5 Course Access Overrides & Complimentary Grants
- Modal allows selecting any published course.
- Configure duration (custom days or unlimited).
- **"Consumes Free Slot"** toggle (defaults to `false` for VIP/complimentary grants).
- Live progress column shows the student's completion percentage and completed lecture count.
- Revoke access with 1 click.

### 3.6 Account Actions & Security Audit Trail
- Dedicated audit table rendering historical lifecycle events for the learner:
  - Timestamp, Action (`REGISTER`, `VERIFY_EMAIL`, `LOGIN`, `APPROVE`, `REJECT`, `SUSPEND`, `FORCE_LOGOUT`, `MEMBERSHIP_EXTEND`, etc.)
  - Performed By (Admin Name / Email or System/Self)
  - Reason / Notes
  - IP Address and User Agent

### 3.7 Danger Zone & Permanent Account Deletion
- Located at the bottom of `/admin/users/[id]` in a dedicated red-bordered Danger Zone card.
- Initiates permanent deletion of the learner's account.
- **Strict Verification Modal**: The action button remains disabled until the administrator explicitly types `DELETE` into the confirmation field.
- **Self-Deletion Guard**: Administrators cannot delete their own account (`admin.id === targetUser.id` returns `400 Bad Request`).
- **Atomic Deletion Transaction**:
  - `Payment` records are anonymized (`userId: null`, notes set to `[Account Deleted - Anonymized Financial Record]`) to preserve revenue accounting and financial reporting.
  - All user-owned records are permanently deleted: `Progress`, `Note`, `Bookmark`, `Enrollment`, `EmailVerificationToken`, and `AccountAction`.
  - An immutable `AuditLog` entry is recorded with action `USER_DELETED_PERMANENTLY` and metadata containing the deleted user's details and the acting administrator's ID.
  - The `User` record is deleted.
- **Re-Registration**: The deleted email is immediately available for clean re-registration as a fresh user.

---

## 4. Settings & Security Management (`/admin/settings`)

### 4.1 Anti-Piracy Video Watermark Control
- Master toggle for `videoWatermarkEnabled`.
- When enabled, all student video streams display a drifting, low-opacity watermark containing student email and ID.

### 4.2 Administrator TOTP MFA
- Administrators can set up RFC 6238 two-factor authentication.
- Displays standard Base32 secret key with copy helper.
- Requires verifying a 6-digit TOTP code before activating `mfaEnabled: true`.
- Allows disabling MFA by confirming with the current TOTP code.
