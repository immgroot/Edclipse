# EDCLIPSE — PHASE 2.8 BATCH 3 DESIGN SPECIFICATION
## Student Learning Space & Authentication / Onboarding UI (Stage 1 Design Exploration)

**Document Type:** Formal UI/UX Design Contract & Visual Architecture  
**Authorizing Milestone:** Phase 2.8 Batch 3 (Stage 1)  
**Governance:** Mandatory Invariant Rules 17 & 18  
**Design System:** Sovereign Amethyst & Horizon E Canonical Brand  
**Active Working Branch:** `feat/ui-phase-2-8-batch-3-learner-space`  
**Prototype Studio Path:** `prototypes/phase-2-8-batch-3/index.html`  
**Screenshot Proofs Directory:** `prototypes/phase-2-8-batch-3/screenshots/`  

---

## 1. Executive Summary & Mission

Phase 2.8 Batch 3 advances the Antigravity Sovereign Amethyst UI/UX redesign into the core authenticated student experience:
1. **Authentication & Onboarding Workstream**: Modern, conversion-focused registration (`/register`), cryptographic token verification (`/verify-email`), dynamic multi-state diagnostic hub (`/account-status`), status polling holding room (`/pending-approval`), and 30-day membership tier comparison matrix (`/subscribe`).
2. **Student Learning Space Workstream**: Personalized learner workspace (`/my-learning`), personal master library with live entitlement chips (`/my-learning/library`), cinematic 16:9 Bunny Stream player environment with subtle drifting anti-piracy watermarking (`/learn/[slug]/[lectureId]`), timestamped video bookmarks with instant seek deep-links (`/bookmarks`), and centralized markdown study notebook (`/notes`).

All interfaces adhere strictly to the Sovereign Amethyst palette, 12px/8px radii, WCAG AA contrast compliance, and authentic Horizon E identity.

---

## 2. Inviolable Architectural & Business Rules

### A. Strict Billing Rule: Fixed Regional Residency (No Student Currency Switching)
- **Mandate**: Students **must not** manually select or toggle payment currencies.
- **Rule**: The verified student billing residency determines the payment currency permanently:
  - **Pakistan Profile**: `PKR (₨)`
  - **India Profile**: `INR (₹)`
  - **Global / International Profile**: `USD ($)`
- **UI Implementation**: Displayed prominently as a fixed metadata badge:  
  `📍 Verified Student Billing Residency: Pakistan (PKR ₨) — Pricing is fixed per institutional profile. Students cannot modify currency.`
- **Exchange Rates & Pricing**: Admin-controlled exchange rates and tier pricing matrices remain authoritative. No client-side override is permitted.

### B. Membership & Entitlement Policies (DEC-026 through DEC-030)
- **DEC-026 (Manual Renewal)**: All 30-day passes require explicit manual renewal. No automated card or wallet charges occur upon expiry.
- **DEC-027 (Starter Credit Pause)**: Starter credit accrual pauses automatically during active paid memberships (Core, Plus, Elite) and resumes upon conclusion without debt backlog.
- **DEC-028 (30-Day Course Access)**: Each redeemed credit grants 30 days of course streaming, independent of underlying subscription expiration.
- **DEC-029 (100% Ad-Free Direct Purchases)**: Direct cash/wallet purchases receive permanent ad-free streaming.
- **DEC-030 (Catalog Allowances Baseline)**: Baseline limits: Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5.

### C. Video Security & Forensic Watermarking
- **Anti-Piracy Watermark**: Renders semi-transparent floating identifier `UID: usr_89f2a • IP: 182.180.12.94 • Timestamp` with continuous 24s non-repeating drift to preserve video forensic traceability without obstructing code legibility.

---

## 3. Screen Inventory & Component Specifications

| Screen / Route | View Key in Studio | Core UI Primitives & Interactions | Verification Viewports |
| :--- | :--- | :--- | :--- |
| **Registration** (`/register`) | `register` | Horizon E mark, invite code verification (`ED-LAUNCH26`), 4-stage dynamic password meter, terms agreement, specular submit button. | Desktop (1440px), Mobile (375px), Mobile Narrow (320px) |
| **Account Status** (`/account-status`) | `account-status` | Dynamic state machine panel: `UNVERIFIED` (60s resend timer), `PENDING` (polling status), `ACTIVE` (wallet & credit chips), `REJECTED`, `SUSPENDED`. | Desktop (1440px), Dark |
| **Membership Matrix** (`/subscribe`) | `subscribe` | 4-Tier comparison grid (Starter, Core, Plus, Elite), regional pricing presentation (PKR, INR, USD), DEC-026 to DEC-029 guarantee cards. | Desktop (1440px), Mobile (375px), Light & Dark |
| **My Learning** (`/my-learning`) | `my-learning` | Continue Watching hero card with last position seek CTA, progress rings, filter tabs (All, In Progress, Completed), search suggestions. | Wide (1920px), Desktop (1440px), Tablet (768px), Mobile (375px) |
| **Personal Library** (`/my-learning/library`) | `library` | Personalized catalog with entitlement chips: `ENROLLED`, `1-CREDIT UNLOCK`, `INCLUDED IN PLUS`, `DIRECT CASH`. | Desktop (1440px), Light & Dark |
| **Learning Player** (`/learn/...`) | `player` | 16:9 Bunny Stream cinema frame, drifting anti-piracy watermark, collapsible syllabus sidebar, overview downloads (PDF/ZIP), markdown notes editor. | Desktop (1440px), Tablet (768px), Mobile (375px) |
| **Bookmarks** (`/bookmarks`) | `bookmarks` | Timestamped bookmark cards (`08:42`), 1-click jump-to-time deep-links, delete actions. | Desktop (1440px), Dark |
| **Study Notes** (`/notes`) | `notes` | Centralized markdown notes notebook, timestamp badges, course filters, export markdown CTA. | Desktop (1440px), Dark |
| **Design Specs** | `specs` | Design token table, color contrast swatches, button states, regional pricing parity matrix. | Desktop (1440px), Dark |

---

## 4. Visual Proofs Registry (26 Captured Proofs)

All proofs captured via Playwright with 2x retina scale factor into `prototypes/phase-2-8-batch-3/screenshots/` and synchronized to the conversation artifacts directory:

1. `01-batch-3-mylearning-dark-1440px.png` — My Learning Dashboard (Dark, Desktop 1440px)
2. `02-batch-3-mylearning-light-1440px.png` — My Learning Dashboard (Light, Desktop 1440px)
3. `03-batch-3-subscribe-matrix-dark-1440px.png` — Subscription Matrix (Pakistan PKR, Dark 1440px)
4. `04-batch-3-subscribe-matrix-light-1440px.png` — Subscription Matrix (Pakistan PKR, Light 1440px)
5. `05-batch-3-subscribe-matrix-inr-dark-1440px.png` — Subscription Matrix (India INR, Dark 1440px)
6. `06-batch-3-subscribe-matrix-usd-dark-1440px.png` — Subscription Matrix (Global USD, Dark 1440px)
7. `07-batch-3-register-dark-1440px.png` — Register Form with Password Meter (Dark 1440px)
8. `08-batch-3-register-light-1440px.png` — Register Form (Light 1440px)
9. `09-batch-3-account-status-active-dark-1440px.png` — Account Status: ACTIVE (Dark 1440px)
10. `10-batch-3-account-status-unverified-dark-1440px.png` — Account Status: UNVERIFIED with Resend Timer (Dark 1440px)
11. `11-batch-3-account-status-pending-dark-1440px.png` — Account Status: PENDING Review with Polling (Dark 1440px)
12. `12-batch-3-account-status-suspended-dark-1440px.png` — Account Status: SUSPENDED Single-Device Violation (Dark 1440px)
13. `13-batch-3-player-cinema-dark-1440px.png` — Learning Player with Watermark & Syllabus (Dark 1440px)
14. `14-batch-3-player-notes-dark-1440px.png` — Learning Player Inline Markdown Notes Editor (Dark 1440px)
15. `15-batch-3-library-entitlements-dark-1440px.png` — Personal Library Catalog with Entitlement Chips (Dark 1440px)
16. `16-batch-3-library-entitlements-light-1440px.png` — Personal Library Catalog (Light 1440px)
17. `17-batch-3-bookmarks-dark-1440px.png` — Student Bookmarks Center with Seek CTAs (Dark 1440px)
18. `18-batch-3-notes-notebook-dark-1440px.png` — Study Notes Notebook (Dark 1440px)
19. `19-batch-3-design-specs-dark-1440px.png` — Design Specs & Governance Matrix (Dark 1440px)
20. `20-batch-3-tablet-768px-mylearning-dark.png` — Tablet 768px: My Learning Dashboard
21. `21-batch-3-tablet-768px-player-dark.png` — Tablet 768px: Learning Player & Drawer
22. `22-batch-3-mobile-375px-mylearning-dark.png` — Mobile 375px: My Learning Dashboard
23. `23-batch-3-mobile-375px-subscribe-light.png` — Mobile 375px: Subscription Matrix (Light)
24. `24-batch-3-mobile-375px-player-dark.png` — Mobile 375px: Learning Player & Collapsed Syllabus
25. `25-batch-3-mobile-320px-register-dark.png` — Extreme Narrow 320px: Registration Card
26. `26-batch-3-wide-1920px-mylearning-dark.png` — Ultra-Wide 1920px: My Learning Dashboard

---

## 5. Dual-Track Governance & Rule 18 Safety

1. **Codex Independence**: The separate Codex directory `E:\AI Ideas\Edclipse-Codex-UI` was strictly untouched (0 reads, 0 writes).
2. **Physical Release Gates (Founder Gated)**:
   - Gate 1 (Bunny Interrupted Upload): `BLOCKED`
   - Gate 2 (Windows App Cold Start): `BLOCKED`
   - Gate 3 (Session Switching & Queue Isolation): `BLOCKED`
   - Gate 4 (RTX 5080 CUDA Stress): `BLOCKED`
3. **Stage 1 Constraint**: Zero production application route changes, zero API alterations, zero database schema mutations.
4. **Stop Condition**: Stage 1 development complete. Paused for founder visual review.
