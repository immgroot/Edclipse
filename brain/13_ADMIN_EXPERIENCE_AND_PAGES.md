# Admin Experience & Management Pages — VAULT LEARN

This document details the administrative console pages, tools, modals, and management interfaces in **VAULT LEARN**.

---

## 1. Admin Page Sitemap

| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/admin` | `src/app/admin/page.tsx` | Overview dashboard with learner statistics and course counts |
| `/admin/users` | `src/app/admin/users/page.tsx` | User directory with status tabs, quick approve, search, and Add User modal |
| `/admin/users/[id]`| `src/app/admin/users/[id]/page.tsx` | Granular student management, membership controls, quota, and course grants |
| `/admin/payments` | `src/app/admin/payments/page.tsx` | Payments ledger and manual payment verification modal |
| `/admin/courses` | `src/app/admin/courses/page.tsx` | Course editor, pricing ($X.XX), access duration (days), publish toggles |
| `/admin/content` | `src/app/admin/content/page.tsx` | Multi-section curriculum tree editor, lecture video config, attachments |
| `/admin/progress`| `src/app/admin/progress/page.tsx`| Cross-course learner progress reports and completion stats |
| `/admin/settings`| `src/app/admin/settings/page.tsx`| Environment variables, passcodes, and system diagnostics |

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
