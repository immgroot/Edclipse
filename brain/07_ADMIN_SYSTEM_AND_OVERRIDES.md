# Administrative Console & Overrides — VAULT LEARN

This document describes the administrative capabilities, user management tools, access overrides, payment verification, and curriculum controls available to administrators in **VAULT LEARN**.

---

## 1. Administrative Capabilities Overview

Administrators hold universal bypass access (`user.role === "ADMIN"`). In addition to universal viewing privileges, the console provides granular management of all learners and content.

```
/admin
├── /admin/users             # User directory, status filtering, "+ Add User" modal
├── /admin/users/[id]        # Granular learner profile, membership & course grants
├── /admin/payments          # Verified payments ledger & automated paid enrollment
├── /admin/courses           # Course catalog, pricing, access duration, publish status
├── /admin/content           # Multi-section curriculum tree editor & attachments
├── /admin/progress          # Cross-course student progress and completion analytics
└── /admin/settings          # Platform configuration & credentials
```

---

## 2. Learner Account Management (`/admin/users`)

1. **Status Filtering**:
   - Filter tabs: **All Users**, **Pending**, **Active**, **Suspended**, **Rejected**.
   - Real-time search by student name or email.
2. **One-Click Quick Actions**:
   - **Approve**: Immediately transitions `PENDING` &rarr; `ACTIVE` and activates a 45-day membership.
   - **Reject**: Transitions `PENDING` &rarr; `REJECTED`.
   - **Suspend**: Cuts off access for an active user.
   - **Reactivate**: Restores access for a suspended user.
3. **Manual User Creation**:
   - Administrators can manually create accounts with predefined passwords, roles, status, membership duration, and free course allowances.

---

## 3. Deep Learner Management (`/admin/users/[id]`)

### 3.1 Force Logout
- Clicking **"Force Logout"** increments `user.sessionVersion`.
- Every active session token held by the student on any browser or mobile device becomes immediately invalid on their next request.

### 3.2 Membership Manager
- Extend membership by **+30**, **+45**, or **+90 days** (extends from current expiry if active, or from `now` if expired/unlimited).
- Set an exact calendar expiration date with automatic end-of-day boundary adjustment.
- Convert account to **Unlimited / Permanent Access** (`membershipType: "UNLIMITED"`, `membershipExpiresAt: null`).
- **Expire Now** (`EXPIRE_NOW` / `EXPIRE`): Immediately sets `membershipType = "NORMAL"` and `membershipExpiresAt = now - 60s`, cleanly expiring both standard and unlimited accounts without state contradictions.
- Real-time notification banners capture and surface backend API error details.

### 3.3 Free Course Allowance Manager
- Dynamically adjust the student's free course allowance (e.g. increase from 5 to 10).
- Toggle unlimited free course enrollments.

### 3.4 Password Reset
- Administrator can directly assign a new password without needing the current password.

### 3.5 Course Access Overrides & Complimentary Grants
- Modal allows selecting any course.
- Configure duration (custom days or unlimited).
- **"Consumes Free Slot"** toggle (defaults to `false` for VIP/complimentary grants).
- Revoke access with 1 click.

---

## 4. Payments Ledger (`/admin/payments`)

- Table of all recorded payments with student name, email, course, amount ($XX.XX), payment method, external reference/receipt number, and verification date.
- Recording a payment instantly grants access to the specified course without consuming the student's free allowance.
