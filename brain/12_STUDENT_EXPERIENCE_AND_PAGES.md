# Student Experience & Frontend Pages — VAULT LEARN

This document details the student-facing user interface, page routes, client components, and UX behaviors in **VAULT LEARN**.

---

## 1. Student Page Sitemap

| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/login` | `src/app/login/page.tsx` | Email & password authentication with pending approval handling |
| `/register` | `src/app/register/page.tsx` | Account registration request form |
| `/pending-approval`| `src/app/pending-approval/page.tsx`| Explanatory waiting room with real-time status check |
| `/account` | `src/app/account/page.tsx` | Concise Account Overview dashboard linking to dedicated subpages |
| `/account/security`| `src/app/account/security/page.tsx`| Dedicated security controls: 2FA (TOTP), Device Policy, Active Sessions, Remote Revocation |
| `/wallet` | `src/app/wallet/page.tsx` | Authoritative wallet balance, manual top-up requests, transactions ledger, top-up history |
| `/rewards` | `src/app/rewards/page.tsx` | Loyalty points balance, reward catalog, one-click redemption, referral code & invites tracking |
| `/subscribe` | `src/app/subscribe/page.tsx` | Platform subscription store, membership offers, single-pending order protection, receipts |
| `/` | `src/app/page.tsx` | "My Learning" dashboard, hero resume banner, course catalog |
| `/courses/[slug]` | `src/app/courses/[slug]/page.tsx` | Course overview, syllabus, pricing, and free allowance enrollment |
| `/learn/[slug]/[id]`| `src/app/learn/[slug]/[lectureId]/page.tsx`| Dual-engine video player, notes tab, attachments, curriculum sidebar |
| `/bookmarks` | `src/app/bookmarks/page.tsx` | Saved lectures across all courses |
| `/notes` | `src/app/notes/page.tsx` | Timestamped personal study notes |

---

## 2. Key Pages & Features

### 2.1 Desktop & Mobile Navbar Structure
- **Left Group / Primary Navigation**: `Edclipse` brand + `My Learning` + `Subscribe` + `Bookmarks` + `Notes` + `Account` + `Help & FAQ`.
- **Right Group / Account & Admin**: `Admin Panel` (admin only) + `Wallet Balance` (links directly to `/wallet`) + `Notifications` + `User/Role` + `Logout`.
- Strictly styled with `whitespace-nowrap shrink-0` across all links to prevent multiline wrapping on 1024px–1366px screens.
- Mobile menu slides down cleanly with all links accessible and zero horizontal overflow.

### 2.2 Account Overview Dashboard (`/account`)
- Clean, modular overview without oversized vertical stacking:
  - **Profile Header**: Name, email, role, status badge.
  - **Membership Snapshot**: Current access tier, days remaining, link to `/subscribe`.
  - **Wallet Snapshot**: Available stored balance ($XX.XX), link to `/wallet`.
  - **Security Snapshot**: 2FA status, active device count, link to `/account/security`.
  - **Rewards Snapshot**: Loyalty points balance, referral count, link to `/rewards`.
  - **Enrolled Courses**: Course cards with progress percentage and resume link.

### 2.3 Account Security & Devices (`/account/security`)
- Dedicated security management:
  - **Two-Factor Authentication (2FA)**: RFC 6238 TOTP matrix QR generator, manual key fallback, 6-digit verification, and password-protected disable flow.
  - **Device Sign-In Policy**: Real-time server switch between `SINGLE_DEVICE` and `TWO_DEVICES`.
  - **Active Sessions Ledger**: Lists device category, browser, OS, privacy-safe country, and last seen date.
  - **Remote Revocation**: Sign out individual devices or "Sign Out All Other Devices".

### 2.4 Edclipse Wallet (`/wallet`)
- Dedicated student wallet center:
  - **Server-Authoritative Balance**: Rendered in minor units ($20.00).
  - **Top-Up Wallet Modal**: Presets ($10, $20, $50, $100) or custom amount ($5 – $1,000).
  - **Single Pending Top-Up Invariant**: At most one active pending request (`AWAITING_PAYMENT`, `SUBMITTED`, `UNDER_REVIEW`). Displays `EDC-TOP-XXXXXX` banner with Discord instructions, copy button, and student cancel option.
  - **Wallet Ledger Transactions**: Full chronological credit/debit audit trail.
  - **Top-Up Requests History**: Complete record of past top-up orders with status badges and admin notes.

### 2.5 Rewards & Referrals (`/rewards`)
- Dedicated loyalty center:
  - Available points balance.
  - Referral code & direct registration link with copy feedback.
  - Rewards catalog with points costs, anti-stacking guards, and instant redemption.
  - Redemption history and referred students tracking.

### 2.4 My Learning Dashboard (`/`)
- Top membership notification banner with days remaining and quota summary.
- **"Continue Learning" Hero Card**:
  - Highlights most recently accessed course.
  - Shows progress bar, completed lectures count, and "Resume from MM:SS" button.
- **Course Catalog**:
  - Shows course thumbnail, title, category, lectures count, and duration.
  - If enrolled: green **"Enrolled"** badge and **"Continue"** button.
  - If unenrolled: pricing tag (e.g. `$49.00` or `Free`) and **"Enroll"** button.

### 2.5 Course Overview & Syllabus (`/courses/[slug]`)
- Expandable curriculum sections with duration and lecture counts.
- **If Enrolled**:
  - Top CTA displays **"Enrolled"** and **"Start Course"** / **"Continue Course"**.
  - All lectures link directly to the player.
- **If Unenrolled**:
  - CTA displays pricing and access duration (e.g. `$49.00 • 90 Days Access`).
  - Button: **"Enroll with Free Allowance (X slots left)"** or **"Enroll Free"**.
  - Lectures display **Locked** status with lock icon.
