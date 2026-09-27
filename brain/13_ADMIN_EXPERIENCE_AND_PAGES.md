# Admin Experience & Management Pages — EDCLIPSE

This document details the administrative console pages, tools, modals, and management interfaces in **EDCLIPSE**.

---

## 1. Admin Page Sitemap

| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/admin` | `src/app/admin/page.tsx` | Overview dashboard with learner statistics and course counts |
| `/admin/users` | `src/app/admin/users/page.tsx` | User directory with status tabs, quick approve, search, and Add User modal |
| `/admin/users/[id]`| `src/app/admin/users/[id]/page.tsx` | Granular student management, membership controls, quota, and course grants |
| `/admin/payments` | `src/app/admin/payments/page.tsx` | Payments ledger and manual payment verification modal |
| `/admin/courses` | `src/app/admin/courses/page.tsx` | Course editor, pricing ($X.XX), access duration (days), normalized tag manager |
| `/admin/content` | `src/app/admin/content/page.tsx` | Curriculum tree editor, stream readiness badges (Bunny / Google), attachments |
| `/admin/progress`| `src/app/admin/progress/page.tsx`| Cross-course learner progress reports and completion stats |
| `/admin/settings`| `src/app/admin/settings/page.tsx`| Global site settings single source of truth, propagation matrix, diagnostics |
| `/admin/platform-team` | `src/app/admin/platform-team/page.tsx` | Platform staff directory, role permissions matrix, and 3-state overrides |
| `/admin/support` | `src/app/admin/support/page.tsx` | Staff support center, ticket queues, triage, and conversation threads |
| `/admin/features` | `src/app/admin/features/page.tsx` | Feature control center, runtime switches, and emergency kill switches |
| `/admin/claim-owner` | `src/app/admin/claim-owner/page.tsx` | Guided 3-step Super Admin one-time Owner Claim wizard |
| `/invite/accept` | `src/app/invite/accept/page.tsx` | Single-use staff invitation acceptance & credential setup |
| `/support` | `src/app/support/page.tsx` | Student conversational support desk and ticket thread hub |

---

## 2. Key Pages & Features

### 2.1 User Directory (`/admin/users`)
- **Metrics Cards**: Total Users, Pending Approvals, Active Accounts, Suspended.
- **Filter Tabs**: All, Pending, Active, Suspended, Rejected.
- **Live Search**: Filters by name or email in real-time.
- **Quick Actions**:
  - `Approve` button immediately activates pending student and assigns 45-day membership.
  - `Reject` button updates status to `REJECTED`.
  - `Suspend` / `Reactivate` toggle.
- **Add User Modal**: Allows creating student or admin accounts with custom initial passwords, membership duration, and free course allowances.

### 2.2 Deep Learner Detail (`/admin/users/[id]`)
- **Account Actions**:
  - Status toggle buttons (Approve, Suspend, Reactivate, Reject).
  - **Force Logout Button**: Displays current `sessionVersion` and invalidates active tokens.
- **Membership Manager**:
  - Quick extensions: `+30 Days`, `+45 Days`, `+90 Days`.
  - Date Picker: Set specific expiration date.
  - `Make Unlimited Access` toggle.
  - `Expire Now` button.
- **Free Allowance Manager**:
  - Input field to customize free course quota (default: 5).
- **Password Reset**:
  - Assign new password directly.
- **Course Access Table & Grant Modal**:
  - Lists all active and historical course enrollments.
  - **"+ Grant Course Access" Modal**:
    - Course selection dropdown.
    - Duration in days or Unlimited checkbox.
    - **"Consumes Free Slot" checkbox** (default unchecked so complimentary grants do not deduct from the student's 5 free allowance).
    - Administrative notes field.
  - **Revoke Access** button removes course entitlement.

### 2.3 Payments Ledger (`/admin/payments`)
- Overview cards: Total payments count, Total value collected in USD.
- **"+ Record Payment" Modal**:
  - Select student from dropdown.
  - Select course from dropdown (auto-fills course price).
  - Amount in USD.
  - Payment method (Bank Transfer, Cash, PayPal, Stripe, Crypto, Other).
  - External reference / receipt number.
  - Access duration in days (default 90).
  - Submitting automatically creates a `VERIFIED` payment and auto-grants `PAID` course access without touching the student's free allowance.

### 2.4 Staff & Permissions Management (`/admin/platform-team`)
- **Staff Directory Tab**: Lists platform staff with role badges (`SUPER_ADMIN`, `PLATFORM_ADMIN`, `BILLING_ADMIN`, `SUPPORT_AGENT`), active status, last login, and count of overrides.
- **Role Permissions Matrix Tab**: Accessible to Super Admin to toggle default role permissions across 39 registry capabilities. Displays locked indicator for Owner-Only permissions.
- **3-State Overrides Modal**: Allows Super Admin to configure individual staff overrides with `ALLOW`, `DENY`, or `DEFAULT`.
- **Invitations Tab & Modal**: Generates cryptographic single-use 48-hour invitation links.

### 2.5 Staff Support Center (`/admin/support`)
- **Triage & Queue Filtering**: Filters by status (`Waiting on Staff`, `Waiting on Student`, `Resolved`, `Closed`), priority (`Urgent`, `High`, `Normal`, `Low`), and assignment (`Me`, `Unassigned`, `All`).
- **Non-Disruptive Silent Real-Time Polling**:
  - Background 4s polling executes silently (`isSilent = true`), never triggering `loadingThread(true)` or unmounting the thread component.
  - Staff typing drafts, text cursor position, and input focus remain completely stable and uninterrupted.
  - Smart scroll preservation maintains reading position, auto-scrolling to newest messages only if the user was already scrolled near the bottom ($< 120\text{px}$).
- **Staff Image Attachments & Lightbox**:
  - Staff can attach screenshots/diagrams up to 5 MB (`image/jpeg`, `image/png`, `image/webp`) directly into replies.
  - Preview bubbles with instant full-resolution Lightbox viewer.
- **5-Hour Retention Purge Synchronization**:
  - Resolving a ticket schedules attachment file purging for `resolvedAt + 5 hours`.
  - Reopening a ticket automatically cancels pending purge dates.
  - Purged attachments display clean 410 tombstone badges ("Attachment expired & purged").
- **Assignment & Resolution**: Staff can assign tickets or mark as resolved/closed.

### 2.6 Feature Controls & Circuit Breakers (`/admin/features`)
- **Global Toggles**: Enable or disable modules dynamically at runtime.
- **Emergency Circuit Breaker**: Trip kill switch during upstream provider incidents to immediately drop feature globally.
- **Search & Categories**: Instant filter across player, billing, support, and authentication modules.

### 2.7 Super Admin Owner Claim (`/admin/claim-owner`)
- **Guided 3-Step Wizard**:
  1. Real owner email verification (6-digit OTP code, 15m expiration).
  2. Setting strong new password + TOTP 2FA QR code scan & verification.
  3. One-time display of 10 single-use recovery codes with copy and `.txt` download options.
- **Security Lock**: Permanently disables legacy bootstrap passcodes upon completion and activates the database partial unique index.

### 2.8 Global Site Settings Console (`/admin/settings`)
- **Responsive Layout & Width Fix**:
  - Expanded page container from `max-w-4xl` (896px) to `w-full max-w-6xl` (1152px), eliminating horizontal truncation of the 7th tab (`Admin 2FA Security`).
  - Tab rail configured with `overflow-x-auto scroll-smooth` and auto-scrolling `scrollIntoView({ block: "nearest", inline: "nearest" })` upon tab selection.
  - Header `Save All Changes` button stacks responsively (`w-full sm:w-auto`) on smaller screens without overflowing.
- **Tabbed Configuration Panels**:
  - **Support & Channels**: Support display name, support email, offline notice, Discord invite URL, Discord button label, Discord enabled switch.
  - **Branding & Footer**: Platform name, site description, tagline, copyright line.
  - **Video & Player**: Default playback speed, autoplay next lecture, forensic watermark toggle.
  - **System Diagnostics**: Server environment variables, database connectivity, and runtime metrics.
- **Propagation Matrix**: Interactive table displaying exact consumer touchpoints (Floating Support Widget, Universal Footer, Help & FAQ, Contact Us, Account Page) and their active configuration values.

### 2.9 Normalized Course Tag Manager (`/admin/courses`)
- Direct tag management in Course Edit modal:
  - Add existing tags from dropdown or create new normalized tags inline.
  - Color-accented badge rendering with remove (x) button.
  - Unique slug validation and database composite key mapping (`CourseTag`).
- Tag display in course card grid for instant catalog overview.

### 2.10 Curriculum Stream Readiness Badges (`/admin/content`)
- Each lecture item in the curriculum tree displays stream readiness pills:
  - `Bunny: Ready` (emerald) or `Bunny: None` (slate).
  - `Google: Ready` (emerald) or `Google: None` (slate).
  - `0 Sources (Unavailable)` warning pill if a published lecture lacks playable streams.
- Missing stream alert banner displayed inside lecture editor to prevent accidental broken video releases.


