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
- **Compact Hero Banner**: Personal greeting ("Welcome back, [Name] • Continue where you left off") with quick membership snapshot.
- **Live Autocomplete Search**:
  - Debounced input querying `/api/courses/search?q=...`.
  - Accessible dropdown with full keyboard navigation (ArrowDown, ArrowUp, Enter, Escape).
  - Highlights title matches, descriptions, categories, and associated tag pills.
- **Authoritative "Continue Learning" Section**:
  - Automatically highlights the most relevant active course.
  - Displays overall progress percentage, completed lectures count, and "Resume Lecture" button with last-watched title.
- **Course Status Tabs & Tag Filters**:
  - Status filters: `All`, `In Progress`, `Completed`, `Not Started`.
  - Normalized Tag Filter Chips: Dynamically populated from course tags (e.g. `Cybersecurity`, `Ethical Hacking`, `Networking`, `Linux`).
  - Polished cards with category badges, duration, progress indicators, and instant access CTAs.

### 2.5 Course Overview & Syllabus (`/courses/[slug]`)
- Expandable curriculum sections with duration and lecture counts.
- **If Enrolled**:
  - Top CTA displays **"Enrolled"** and **"Start Course"** / **"Continue Course"**.
  - All lectures link directly to the player.
- **If Unenrolled**:
  - CTA displays pricing and access duration (e.g. `$49.00 • 90 Days Access`).
  - Button: **"Enroll with Free Allowance (X slots left)"** or **"Enroll Free"**.
  - Lectures display **Locked** status with lock icon.

### 2.6 Account Overview & Help Section (`/account`)
- Profile overview, subscription status, active allowance slots.
- **Help & Community Support Section**: Fixed at bottom of page, providing direct access to:
  - First-party Support Desk (`/support`)
  - Community Discord Server (`discordInviteUrl`)
  - Platform Help & FAQ (`/faq`)

---

## 3. Public & Legal Pages

### 3.1 Contact Us (`/contact`)
- Publicly accessible contact center.
- Channels overview: First-party support tickets, Discord community server, and direct email inquiries.
- Direct contact inquiry form submitting to configured `contactEmail`.
- Displays honest support availability notice (`supportOfflineMessage`).

### 3.2 Help & FAQ (`/faq`)
- Comprehensive student guide organized by categories: Getting Started, Free Trial, Memberships, Courses, Wallet & Payments, Loyalty & Rewards, Account & Security, and Support.
- Dynamic Discord community button and offline support message powered by `SiteSettings`.

### 3.3 Terms of Service (`/terms`)
- Rigorously tailored for Edclipse private LMS:
  - Strict invite/approval-based access model.
  - Prohibition of account sharing, credentials resale, and automated scraping.
  - Explicit agreement to forensic video watermarking.
  - Wallet top-up terms, two-phase payment verification, and non-refundable digital goods policy.

### 3.4 Privacy Policy (`/privacy`)
- Comprehensive disclosure of data handling practices:
  - Account data, active sessions, and trusted device tracking (IP, User-Agent, device family).
  - Anti-piracy forensic watermarking notice.
  - Third-party sub-processors: Bunny Stream (video CDN), Neon (PostgreSQL), Resend (transactional email), Cloudflare (DNS/DDoS).
  - Explicit commitment: Zero sale of student PII.
  - Student rights: Right to account review, export, and permanent deletion.

### 3.5 Copyright & DMCA Policy (`/copyright`)
- Protection of proprietary curriculum and video materials.
- Forensic watermarking evidence utilization in copyright enforcement.
- Formal DMCA notice submission requirements and contact address.

---

## 4. Universal Platform Footer (`src/components/Footer.tsx`)

- Modern 4-column responsive footer rendered across all public and student pages:
  - **Column 1 (Brand)**: Official Edclipse celestial logo, platform tagline (`footerTagline`), and Discord community link.
  - **Column 2 (Learning)**: Links to My Learning, Courses, Wallet, and Rewards.
  - **Column 3 (Support & Help)**: Links to Support Desk, Help & FAQ, Contact Us, and Account Security.
  - **Column 4 (Legal)**: Links to Terms of Service, Privacy Policy, and Copyright & DMCA.
- Bottom bar renders dynamic copyright string (`copyrightText`).
- Fully reactive: updates made in `/admin/settings` reflect immediately without code deployment.

---

## 5. Floating Support Widget (`src/components/support/FloatingSupportWidget.tsx`)

- Persistent bottom-right circular launcher with glowing ambient animation.
- Expands into a compact quick-action panel:
  - **Chat with Support**: Quick link to `/support`.
  - **Join Discord**: Direct link to community server with dynamic label.
  - **Help & FAQ**: Quick link to `/faq`.
  - **Contact Us**: Quick link to `/contact`.
  - **Availability Notice**: Displays authoritative `supportOfflineMessage`.
- **Playback Route Suppression**: Automatically hides on `/learn/*` routes to prevent obstructing video player controls, subtitles, or fullscreen viewing.

