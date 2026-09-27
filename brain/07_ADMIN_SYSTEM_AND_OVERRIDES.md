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

### 3.8 Free Tier & 24-Hour Trial Admin Inspection
- `/admin/users` and `/admin/users/[id]` provide dedicated cards and badges for Free Tier and Trial learners:
  - **Plan Name**: Cleanly renders `"None (Free Tier)"` when no active membership subscription exists (eliminating "Standard Membership" confusion).
  - **Trial Status Card**:
    - Usage: `0 / 1 used` (Available) or `1 / 1 used` (Active / Expired).
    - Status Badge: `Available`, `Active Trial` (amber pulse), or `Trial Expired`.
    - Live Countdown: Displays exact hours and minutes remaining while trial is active.
    - Start & End Timestamps: Accurately reflects 24-hour window.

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

### 4.3 Support & External Payment Settings
- `discordSupportUrl`: Configurable link to the official community/support server (defaults to `https://discord.gg/edclipse`).
- `paymentInstructions`: General payment instructions displayed on receipts and checkout screens.
- `paymentTicketInstructions`: Specific instructions for opening Discord tickets for Quick Purchase verification.

---

## 5. Payments & Order Requests Management (`/admin/payments`)

The administrative payment console manages both verified wallet transactions and awaiting external payment orders:
- **Filtering Tabs**: `ALL`, `AWAITING_PAYMENT`, `UNDER_REVIEW`, `VERIFIED`, `REJECTED`, `VOIDED`.
- **Metrics Bar**: Highlights real-time count of orders `Awaiting Verification`.
- **Order Details Modal**:
  - Displays Order Number (`EDC-SUB-XXXXXX` or `EDC-PAY-XXXXXX`).
  - Snapshots of offer name, regular price, purchase price, duration days, and course allowance.
  - External references and admin notes.
- **Verification Workflow (`POST /api/admin/payments/[id]/verify`)**:
  - Transitions payment to `VERIFIED`.
  - Atomically creates `SubscriptionPeriod`, updates user membership and course allowance, and awards loyalty points.
  - Idempotent: safe against duplicate clicks.
- **Rejection Workflow (`POST /api/admin/payments/[id]/reject`)**:
  - Opens modal requiring mandatory structured rejection reason.
  - Transitions payment to `REJECTED`, recording admin ID and rejection timestamp.

---

## 6. FAQ / Help Center Management (`/admin/faq`)

Administrators curate the platform's self-service knowledge base:
- **Metrics**: Total FAQs, Published, Draft, and Category Breakdown.
- **Category Tabs**: Filter by 8 core categories (`ALL`, `FREE_TRIAL`, `MEMBERSHIPS`, `COURSES`, `WALLET_AND_PAYMENTS`, `LOYALTY_AND_REFERRALS`, `ACCOUNT_AND_SECURITY`, `TECHNICAL_SUPPORT`).
- **Live Search**: Instant keyword search matching questions and answers.
- **Status Toggle**: One-click toggle between `PUBLISHED` and `DRAFT`.
- **CRUD Operations**:
  - Create new FAQ with category, question, rich markdown answer, and display order.
  - Edit existing FAQ with instant live preview.
  - Delete obsolete FAQs with confirmation modal.

---

## 7. Platform Staff & Super Admin Owner Claim (`/admin/platform-team`, `/admin/claim-owner`)

### 7.1 Single Super Admin Owner Claim
- **One-Time Bootstrap Transition**: Replaces default/legacy admin credentials with an authoritative owner verification flow.
- **Verification Flow**:
  1. Mailbox verification with a 6-digit cryptographic code valid for 15 minutes.
  2. Setting a strong new password (minimum 8 characters).
  3. Mandatory setup of RFC 6238 TOTP two-factor authentication.
  4. Generation and display of 10 single-use recovery codes (`XXXX-XXXX` format).
- **Security Invariant**: Once claimed, legacy bootstrap passcodes are permanently disabled.
- **Database Guarantee**: Partial unique index `unique_super_admin_idx` prevents duplicate Super Admin creation under any condition.

### 7.2 Staff Invitations (`/admin/platform-team`)
- Single-use, 48-hour cryptographically hashed invitation tokens.
- Role restricted to `PLATFORM_ADMIN`, `BILLING_ADMIN`, or `SUPPORT_AGENT`. Super Admin cannot be created or invited.
- Recipient accepts via `/invite/accept?token=...`, sets credentials and optional MFA, immediately activating as platform staff.

---

## 8. Role Permissions Matrix & Staff Overrides

### 8.1 Centralized Permission Registry
- Defines 39 permissions across 10 functional domains.
- Locked Owner-Only capabilities (`staff.assign_super_admin`, `owner.change_email`, `security.master_bypass`, `audit.purge`) cannot be enabled for lower roles.

### 8.2 Dynamic Role Defaults & Individual Overrides
- Super Admin can configure baseline role defaults via `/admin/platform-team`.
- Individual staff members can receive 3-state overrides (`ALLOW`, `DENY`, or `DEFAULT`).
- Overrides take immediate effect via `sessionVersion` increments.

---

## 9. First-Party Support Desk (`/admin/support` & `/support`)

- Integrated ticketing and conversational support hub.
- Filter queues by Status (`Waiting on Staff`, `Waiting on Student`, `Resolved`, `Closed`), Priority, and Staff Assignment.
- Strict IDOR isolation: students only see their own tickets; staff require `support.view` or `support.resolve`.
- External Discord community links maintained alongside first-party tickets.

---

## 10. Feature Control Center & Circuit Breakers (`/admin/features`)

- Authoritative runtime toggles for platform modules (`feature.custom_player`, `feature.google_drive`, `feature.bunny_stream`, `feature.notes`, etc.).
- **Emergency Kill Switch**: Instantly trips circuit breakers across all clients during outages, superseding all global states and beta overrides.
- **User Beta Overrides**: Allows granular enablement for specific learner IDs with optional expiration dates.

---

## 11. Staff Edge Routing, Navigation & Access Guards

### 11.1 Universal Staff Role Checking
- In legacy versions, edge middleware and client navigation tested `session.role !== "ADMIN"` or `user.role === "ADMIN"`. When the owner claimed the `SUPER_ADMIN` role, edge middleware redirected requests to `/` and the navbar hid the "Admin Panel" link.
- Modern implementation standardizes on:
  - `isPlatformStaffRole(role)`: Returns true for `SUPER_ADMIN`, `PLATFORM_ADMIN`, `BILLING_ADMIN`, and `SUPPORT_AGENT`.
  - Used in: `src/middleware.ts` (edge path protection for `/admin*` and `/api/admin*`), `src/components/Navbar.tsx` (desktop & mobile Admin Panel links), and all `/api/admin/*` route handlers.

### 11.2 Content Entitlement Bypass
- `SUPER_ADMIN` and `PLATFORM_ADMIN` automatically receive global entitlement bypass for all course curriculum, video playback, and lecture attachments in `src/lib/auth-server.ts`:
  - `checkCourseEntitlement`: Staff always returns `{ allowed: true, reason: "ADMIN_OVERRIDE" }`.
  - `checkLectureEntitlement`: Staff always returns `{ allowed: true, reason: "ADMIN_OVERRIDE" }`.
  - `checkAttachmentEntitlement`: Staff always returns `{ allowed: true, reason: "ADMIN_OVERRIDE" }`.

---

## 12. Global Site Settings Management (`/admin/settings`)

- **Single Source of Truth**: Full administrative console for controlling global parameters:
  - **Support & Channels**: Support display name, support email, support offline notice, Discord invite URL, Discord button label, Discord enabled toggle.
  - **Branding & Presentation**: Platform name, site description, tagline, copyright notice.
  - **Player Defaults**: Default playback speed (1.0x), autoplay next lecture toggle, forensic video watermark toggle.
- **Propagation Matrix**: Interactive table in `/admin/settings` illustrating real-time consumer touchpoints across Floating Support Widget, Universal Footer, Help & FAQ, Contact Us, and Account pages.
- **Strict Validation**: Server-side URL format verification (`https://discord.gg/...`, `https://discord.com/...`) and valid email format verification with comprehensive audit logging upon mutation.

---

## 13. Course Tag & Taxonomy Management (`/admin/courses` & `/api/admin/tags`)

- **Central Tag Repository**: Platform staff can create, edit, and delete normalized tags with display names, lowercase slugs, and aesthetic color badges.
- **Course Editor Integration**: Admins assign and unassign tags directly within the Course Edit modal in `/admin/courses`.
- **Duplicate Prevention**: Backed by unique constraints on `Tag.slug` and composite primary key on `CourseTag(courseId, tagId)`.




