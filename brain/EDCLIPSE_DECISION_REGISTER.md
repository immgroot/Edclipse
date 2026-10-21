# Edclipse Platform Decision Register

**Document Type:** Permanent Audited Architecture & Product Decision Register  
**Current Date:** October 21, 2026  
**Repository:** `immgroot/Edclipse`  
**Author:** Antigravity AI Engineering Pair & Founder  
**Status Standard:** `CONFIRMED` | `PROPOSAL` | `SUPERSEDED` | `OPEN`  

---

## 1. Decision Register Governance Standard

Every architectural, product, commercial, and security decision governing the Edclipse platform is recorded in this register. Decisions carry one of four unambiguous lifecycle statuses:
- **`CONFIRMED`**: Formally approved by the founder; serves as an binding invariant for engineering.
- **`PROPOSAL`**: Under active architectural design; awaiting formal founder sign-off before implementation.
- **`SUPERSEDED`**: A historical decision or assistant proposal that has been explicitly replaced by a later confirmed decision. Historical text is preserved for auditability; implementation must not follow superseded rules.
- **`OPEN`**: An identified question, edge case, or policy requiring explicit founder decision. Defaults must NOT be fabricated.

---

## 2. Chronological Decision Records

### DEC-001: 30-Day Standardized Membership Periods
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: All platform memberships (Starter, Core, Plus, and Elite) operate strictly on standardized **30-day periods**.
- **Supersedes**: Earlier assistant and planning proposals for 45-day membership durations (`DEC-HIST-001`).
- **Implementation Impact**: Living documentation in `/brain` updated; database `MembershipTier.durationDays` set to 30; historical `Offer.durationDays: 45` marked for catalog migration.

---

### DEC-002: Fixed 1-Credit Course Redemption Invariant
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Every credit-eligible course redemption costs **exactly 1 course-access credit** across all tiers.
- **Supersedes**: Erroneous assistant proposals suggesting variable course credit costs (e.g. 2, 3, or 5 credits for advanced courses).
- **Implementation Impact**: Course pricing is binary for credits: eligible or not eligible. Tier access is managed by eligibility rules, never variable credit costs.

---

### DEC-003: Mandatory Manual Credit Redemption
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Credit redemption requires an **explicit, manual confirmation action** by the learner. The platform must never automatically spend, debit, or roll over credits into course access.
- **Supersedes**: Automatic course renewal proposals (`DEC-HIST-003`).
- **Implementation Impact**: UI must present explicit "Unlock Course" confirmation modals; backend must enforce atomic, idempotent redemption transactions.

---

### DEC-004: Starter Tier Monthly Cycle & Non-Stacking Credits
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: The free Starter tier awards **1 credit immediately upon email verification**, then **1 credit per rolling 30-day account cycle**. Starter credit balance is capped at **1** (strictly non-stacking). Unused credits expire at cycle boundaries. Historical progress, notes, and bookmarks remain 100% preserved.
- **Supersedes**: Legacy 5-free-course allowance (`DEC-HIST-004`) and lifetime 24-hour single-course trial (`DEC-HIST-005`).
- **Implementation Impact**: Replaces free course allowance counter; requires dedicated periodic credit ledger in database.

---

### DEC-005: YouTube-Style Video Ads for Starter Tier
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Starter students see display ads across public/dashboard surfaces and **two video ad breaks per lecture**: (1) **Pre-roll** prior to lecture playback, and (2) **Mid-roll at exactly 50% of lecture duration**. Longer ads skippable after 5 seconds; short non-skippable permitted. Paid tiers (Core, Plus, Elite) are 100% ad-free.
- **Supersedes**: Earlier proposal to exclude video ads from lecture playback (`DEC-HIST-006`).
- **Implementation Impact**: Requires client-side player controller integration around Bunny Stream embed/HLS player; Admin Advertising Manager controls.

---

### DEC-006: Advertisements Never Award Credits
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Viewing advertisements monetizes free access only. **Viewing ads NEVER awards course credits**.
- **Supersedes**: Assistant concept of rewarded ads / ad-earned credits (`DEC-HIST-007`).
- **Implementation Impact**: Inviolable financial invariant; zero logic linking ad impressions to credit ledger balances.

---

### DEC-007: Admin-Editable Tier Credit Allowances
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Paid tiers have distinct first-purchase and renewal credit allowances, and **administrators must be able to edit these allowances easily**. The figures Core (2 first / 1 renewal), Plus (5 first / 3 renewal), and Elite (8 first / 5 renewal) are starting proposals, not hardcoded constants.
- **Supersedes**: Static, hardcoded tier allowance proposals (`DEC-HIST-008`).
- **Implementation Impact**: Allowance fields stored in database with admin pricing management console and audit logging.

---

### DEC-008: Native Desktop Control Center Full Admin Parity
- **Date**: 2026-10-18
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: The Desktop Control Center must ultimately provide **full native functional coverage** of the website Admin Panel (Support Desk, Payments & Ledger, Staff & Access Matrix, Bank Accounts, Audit Logs). Web browser SSO deep-links are strictly an interim convenience during rollout.
- **Supersedes**: Desktop-as-media-only tool limitation (`DEC-HIST-009`).
- **Implementation Impact**: Native desktop consoles built and delivered across Phases 2.2, 2.4, 2.6, and 2.7.

---

### DEC-009: Single-Tenant Platform Sovereignty
- **Date**: 2026-10-17
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: The Edclipse ecosystem is strictly dedicated to single-tenant high-performance operation. Speculative multi-tenancy is completely removed from the primary roadmap.
- **Supersedes**: Speculative multi-tenant architecture proposals (`DEC-HIST-010`).
- **Implementation Impact**: Database schema remains clean; zero organization partitioning overhead.

---

### DEC-010: Local Hardware RTX 5080 AI Sovereignty
- **Date**: 2026-10-17
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Neural speech-to-text transcription runs 100% locally on workstation hardware (NVIDIA GeForce RTX 5080 with 16GB VRAM via Faster-Whisper and CTranslate2). Zero audio bytes or API fees may leak to cloud transcription services.
- **Supersedes**: Cloud AI speech transcription proposals (`DEC-HIST-011`).
- **Implementation Impact**: Python sidecar embedded in Tauri v2 desktop application with physical CUDA verification.

---

### DEC-011: Server-Authoritative Regional Pricing (Payments 5.3.2)
- **Date**: 2026-10-12
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Student accounts are authoritatively bound to regional currency at registration (PK &rarr; PKR, IN &rarr; INR, Global &rarr; USD). Decoupled cross-currency settlement converts via 64-bit integer micro math without substituting local discount prices. Client currency selectors are disabled.
- **Supersedes**: Client-selected currency toggles (`DEC-HIST-012`).
- **Implementation Impact**: Payments 5.3.2 engine deployed in production.

---

### DEC-012: Dual-Method MFA & Session Limits (Master Hotfix v2)
- **Date**: 2026-10-17
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Decision**: Simultaneous TOTP and Email OTP support; AES-256-GCM secret encryption; 64-bit recovery codes; 5-minute step-up; session concurrency limits (1-2 students, 5 staff); 60-second fail-closed desktop watchdog.
- **Supersedes**: Single-method SMS/OTP proposals (`DEC-HIST-013`).
- **Implementation Impact**: Fully deployed and verified on Contabo VPS (`169.58.74.10`).

---

### DEC-013: Universal Visual & Interaction UI/UX Redesign and Design System Governance
- **Date**: 2026-10-20
- **Owner**: Founder
- **Status**: **`CONFIRMED`**
- **Implementation State**: **IMPLEMENTED & READY FOR PR (DEC-023)** (Active branch `feat/brand-horizon-e-implementation`, PR #30 opened targeting `main`)
- **Decision**: A complete visual and interaction redesign of BOTH the Edclipse website (storefront, learning space, account, and 20 web admin consoles) and the Windows Desktop Control Center (all 15+ native views) is approved as the next major development priority following the review and merge of Phase 2.7, subject to a short security and architecture checkpoint.
- **Key Principles & Requirements**:
  1. **Unified Design Identity**: One shared, premium Edclipse design identity across website and desktop, respecting platform ergonomics.
  2. **Theme Completeness**: Full Light Mode, Dark Mode, and System theme support with robust preference persistence.
  3. **Zero Functional Regression**: Every existing feature, RBAC permission, administrative workflow, security invariant, and backend contract must be preserved with 100% fidelity.
  4. **Canonical Design Governance**: Implementation must be guided by five permanent design documents (`EDCLIPSE_DESIGN_SYSTEM.md`, `EDCLIPSE_THEME_SPECIFICATION.md`, `EDCLIPSE_UI_UX_GUIDELINES.md`, `EDCLIPSE_SCREEN_INVENTORY.md`, `EDCLIPSE_DESIGN_DECISION_LOG.md`) and Invariant Rule 18.
  5. **Founder Design Review Gate**: Multiple visual concepts must be presented for explicit founder review and selection before any code implementation.
  6. **Staged Batch Delivery**: Execution must proceed in controlled, independently tested batches with visual, accessibility, and functional regression verification.
- **Supersedes**: Fragmented view-by-view cosmetic tweaks and dark-only desktop constraint (`DEC-HIST-014`).
- **Implementation Impact**: Added to master roadmap as Phase 2.8; establishes Rule 18 in `00_MASTER_RULES.md`; planned documents cataloged in `00_DOCUMENTATION_INDEX.md`. Initial planned state now fulfilled and superseded by `DEC-023` implementation.

---

### DEC-014: Preferred Visual Direction for Phase 2.8 (Direction 1 Foundation + Refinements)
- **Date**: October 20, 2026
- **Status**: **SUPERSEDED & REJECTED** (Superseded by DEC-016 & DEC-019)
- **Decision**: Direction 1 (**Obsidian & Amethyst**) is approved as the preferred visual foundation for further exploration across the platform.
- **Selective Refinements**:
  1. Borrow **Direction 2 (Nordic Precision)** operational density, clear tabular layouts, and compact information hierarchy for staff/admin consoles and desktop views.
  2. Borrow **Direction 3 (Editorial Alabaster)** comfortable long-form reading typography, balanced line lengths, and low-distraction learning layouts for course pages, lecture notes, and transcripts.
  3. Maintain **ONE cohesive Edclipse brand and design token system** across storefront, student learning, web admin, and Windows desktop.
- **Supersedes**: Unrefined single-direction silos.
- **Reference**: brain/EDCLIPSE_PHASE_2_8_FOUNDER_DESIGN_DIRECTIVE.md, EDCLIPSE_PHASE_2_8_VISUAL_DESIGN_EXPLORATION.md.

---

### DEC-015: Mandatory Motion, Microinteractions & Interaction Polish Scope
- **Date**: October 20, 2026
- **Status**: **CONFIRMED (FOUNDER DIRECTIVE)** (Approved as design requirement; exact prototypes subject to founder review)
- **Decision**: Motion is a first-class, mandatory scope within the shared web/desktop design system, not decorative afterthought.
- **Principles & Standards**:
  1. **Restrained Timings**: Instant feedback 80–120ms; hover/focus 120–180ms; dropdowns/tooltips 140–200ms; dialogs/drawers 200–300ms.
  2. **Tactile Controls**: Buttons require polished hover, press, focus-visible, loading, disabled, success, and destructive states.
  3. **Zero Layout Shifts**: Skeleton loaders and transitions must not induce reflow jumps or scroll glitches.
  4. **Accessibility First**: Full prefers-reduced-motion support, visible focus rings, full keyboard controllability.
  5. **No Heavy Bloat**: Use CSS transitions and existing primitives first; no unapproved heavyweight animation libraries.
- **Reference**: brain/EDCLIPSE_PHASE_2_8_FOUNDER_DESIGN_DIRECTIVE.md, brain/EDCLIPSE_MOTION_SPECIFICATION.md.

---

### DEC-016 through DEC-024: Phase 2.8 Design Evolution & Shared UI Implementation
- **DEC-016**: Rejection of speculative Obsidian & Amethyst iteration.
- **DEC-017**: Three experimental redesign directions explored (Cinematic Aurora, Architectural Swiss, Editorial Kyoto).
- **DEC-018**: Direction D (The Sovereign Studio) prototype exploration.
- **DEC-019**: Founder Decision: Experimental redesigns rejected; re-anchoring to existing Edclipse visual foundation.
- **DEC-020**: Founder Guidance: Preliminary design preferences (Precision Corona preferred candidate, 12px/8px radii, 8-course shelves, 36–40px admin tables).
- **DEC-021**: UI/UX Design Consultation: Direction B (Sovereign Amethyst) selected as foundation; refine logo visibility.
- **DEC-022**: Sovereign Amethyst Final Visual Refinement: Master design system baseline established.
- **DEC-023**: Official Horizon E Brand Identity Implementation: Concept 2 — Horizon E (Refined) approved, merged into main via PR #30 (commit cda3feb / 2d3ca42).
- **DEC-024**: Sovereign Amethyst Shared UI Foundation (Batch 1): Implemented reusable UI primitives (`Button`, `Badge`, `Input`, `Textarea`, `Select`, `SearchInput`, `Checkbox`, `Radio`, `Card`, `CourseCardBase`, `Tabs`, `EmptyState`) in `src/components/ui/`, harmonized desktop tokens and controls, integrated on representative screens (`/login`, `/notes`, `AdminNav`, `AboutView`), generated 8 Playwright visual proofs, verified test battery (144 desktop, 25 theme unit, 26 E2E, 46 security). Branch: `feat/ui-phase-2-8-batch-1-sovereign-amethyst`; Rule 18 hold active.
- **DEC-024.1**: Batch 1 Founder Refinements & PR #31 CodeRabbit Remediation: Resolved all 19 founder visual, architectural, and accessibility review items plus CodeRabbit PR #31 findings, Radio group synchronization, and quality polish (async clipboard with unmount cleanup in AboutView, Checkbox & Radio controlled/uncontrolled state tracking with group-synchronized radio state, dynamic CourseCardBase SVG pattern ID avoiding collisions, dedicated overlay badge variants, getButtonClassName non-nested Link hierarchy in /notes & AdminNav, admin sidebar high-contrast text, configurable screenshot artifact path, SearchInput focus restoration & WebKit cancel reset, Tabs focusable tab guarantee & shared prefix, 109/109 refinement unit assertions passing, 162/162 desktop vitest tests passing across 15 files). Squash-merged into `main` via PR #31 (commit `e46cfdd`). Post-merge CI Run #39478067236 passed 100% green. Rule 18 hold active.
- **DEC-025**: Sovereign Amethyst Public Website & Course Catalog Redesign (Batch 2 Refined Exploration): Founder approved visual direction (max 8 courses per shelf, 4×2 desktop grid, horizontal catalog filters with mobile drawer, sticky pricing rail, accessible accordion curriculum); held for production implementation pending credit/membership audit. Refined prototype at `prototypes/phase-2-8-batch-2/index.html` separates APPROVED VISUAL DESIGN from VERIFIED BUSINESS RULES: (1) Verified Fixed 1-Credit Invariant (DEC-002: exactly 1 credit = 1 course unlock; variable pricing prohibited); (2) Verified Starter Free Tier (DEC-004: 1 credit on verification, 1 credit/30d rolling cycle, strictly non-stacking with max balance 1, pre & 50% mid-roll ads, ads NEVER award credits per DEC-006, learning progress preserved); (3) Verified Manual Redemption (DEC-003: explicit student confirmation required); (4) Verified 5 Course Access Modes (FREE, PAID, CREDIT_ONLY, PAID_OR_CREDITS, MEMBERSHIP_INCLUDED); (5) Verified Ledger Isolation (Course Credits ≠ Monetary Wallet Funds ≠ Loyalty Points); (6) Verified Regional Currency Binding (PKR, INR, USD; tier prices are starting catalog proposals per OPEN-DEC-05; currency toggles prohibited on buyer surfaces); (7) Refined prototype controls: mobile catalog filter drawer, interactive pagination, simulation toggles for skeleton shimmer loading and empty states, regional pricing preview (USD/PKR/INR), demonstration data disclaimers. 20 Playwright proofs captured. Zero production routes modified. Branch: `feat/ui-phase-2-8-batch-2-storefront-design`; Rule 18 release hold strictly active.
- **DEC-026**: Manual Subscription Renewal Only (Initial Release Policy Confirmed; Implementation Pending — formerly OPEN-DEC-01): Paid memberships operate under manual renewal only for initial release. The platform must NOT automatically charge students every 30 days. Pre-expiry notifications must alert users before membership expiration via existing notification models. Expired memberships must not silently renew or charge the monetary wallet. Future auto-renewal requires an explicit, separate founder decision.
- **DEC-027**: Starter Credit Issuance Paused During Active Paid Memberships (Policy Confirmed; Implementation Pending — formerly OPEN-DEC-02): Starter 30-day credit issuance is paused while a qualifying paid membership (Core, Plus, Elite) is active. The system does not accumulate or defer Starter credits during paid periods. Starter issuance resumes after the paid membership ends using a documented, deterministic cycle rule anchored to the original verification timestamp. All legitimate existing course entitlements and learning progress remain 100% preserved.
- **DEC-028**: Course Credit Redemption Grants 30 Days Independent of Membership Expiry (Policy Confirmed; Implementation Pending — formerly OPEN-DEC-03): Each redeemed credit grants strictly 30 full days of course access from the exact timestamp of redemption (`Enrollment.expiresAt = now + 30 days`). Course access does NOT expire merely because the user's membership cycle or subscription period ends. When course access expires, learning progress, completed lectures, personal notes, bookmarks, and quiz scores remain 100% preserved.
- **DEC-029**: Ad Exemption for Directly Purchased Courses (Policy Confirmed; Implementation Pending — formerly OPEN-DEC-04): Courses purchased directly via monetary payment (cash, card, wire, or wallet) are 100% ad-free during their valid access window, even for accounts currently on the Starter tier. The presence of Starter video ads is strictly confined to free Starter catalog consumption and credit-unlocked courses; monetary purchases bypass all video and display ad breaks.
- **DEC-030**: Initial Membership Tier Catalog & Renewal Allowances Baseline (Policy Confirmed; Implementation Pending — formerly OPEN-DEC-05): Initial baseline catalog configuration approved for Admin Pricing Manager: Starter (Free permanently, 1 credit/30d), Core (USD $2.49 / PKR Rs 400, 2 initial / 1 renewal), Plus (USD $3.99 / PKR Rs 699, 5 initial / 3 renewal), Elite (USD $7.49 / PKR Rs 1,499, 8 initial / 5 renewal). All tier prices, durations, and allowances must be easily editable by platform administrators via the Admin Pricing Manager. Client-facing currency toggles remain strictly disabled on buyer surfaces; prices and allowances must not be hardcoded in storefront code.
- **Governing Log**: See `brain/EDCLIPSE_DESIGN_DECISION_LOG.md` for complete text and verification logs.

---

## 3. Open Founder Decisions Ledger (Awaiting Confirmation)

The following decisions are tracked in this ledger. Decisions `OPEN-DEC-01` through `OPEN-DEC-05` have been formally confirmed by the founder (recorded in `DEC-026` through `DEC-030`) with implementation pending. Decisions `OPEN-DEC-06` through `OPEN-DEC-08` remain officially **`OPEN`**:

| Decision ID | Domain | Topic | Policy Confirmation & Options | Status |
|:---:|---|---|---|:---:|
| **`OPEN-DEC-01`** | Commerce / Billing | Automatic vs Manual Billing Renewal for Paid Memberships | Manual renewal only for initial release. No auto-charge every 30 days. Pre-expiry notifications. Zero silent wallet charges. (Elevated to `DEC-026`). | **`CONFIRMED (IMPLEMENTATION PENDING)`** |
| **`OPEN-DEC-02`** | Memberships / Credits | Starter Credit Issuance During Active Paid Subscriptions | Pause Starter credit issuance while active paid membership exists. Do not accumulate deferred credits. Resume deterministically after paid period ends. Entitlements and progress preserved. (Elevated to `DEC-027`). | **`CONFIRMED (IMPLEMENTATION PENDING)`** |
| **`OPEN-DEC-03`** | Entitlements | Course Access Expiration Alignment on Redemption | Each redeemed credit grants strictly 30 full days from redemption timestamp (`Enrollment.expiresAt = now + 30d`). Does NOT expire with membership cycle. Learning progress preserved. (Elevated to `DEC-028`). | **`CONFIRMED (IMPLEMENTATION PENDING)`** |
| **`OPEN-DEC-04`** | Advertising | Ad Exemption for Individually Purchased Courses | Directly purchased courses are 100% ad-free during valid access period, even on Starter tier accounts. (Elevated to `DEC-029`). | **`CONFIRMED (IMPLEMENTATION PENDING)`** |
| **`OPEN-DEC-05`** | Catalog Pricing | Baseline Admin-Configured Tier Allowances | Approved initial catalog configuration: Starter (Free, 1/1), Core ($2.49/Rs 400, 2/1), Plus ($3.99/Rs 699, 5/3), Elite ($7.49/Rs 1499, 8/5). Admin-configurable; no buyer currency toggles. (Elevated to `DEC-030`). | **`CONFIRMED (IMPLEMENTATION PENDING)`** |
| **`OPEN-DEC-06`** | Student Identity | Student Unique Username Migration Strategy | How should existing accounts lacking unique `username` values be migrated? (e.g. auto-slugification from name/email with one-time prompt to customize upon login). | **`OPEN`** |
| **`OPEN-DEC-07`** | Referrals / Loyalty | Referral Points Re-Benchmarking for 30-Day Plans | Historical plan awarded 250 points for 45-day subscriptions. Should subscription-qualified rewards be re-benchmarked to e.g. 200 points for 30-day plans? | **`OPEN`** |
| **`OPEN-DEC-08`** | Video Player / Ads | Bunny Stream Video Ad Provider & Player Feasibility Spike | Schedule a technical spike to evaluate VAST/VPAID providers, player overlay hooks, and regional consent mechanisms around Bunny Stream before coding System 5? | **`OPEN`** |

---

## 4. Historical Superseded Decisions Archive

Preserved for audit compliance. **Do not implement.**

- **`DEC-HIST-001`**: 45-day membership duration windows (Superseded by `DEC-001`).
- **`DEC-HIST-002`**: Variable 2/3/5 credit costs per course (Superseded by `DEC-002`).
- **`DEC-HIST-003`**: Automatic credit rollover and auto-spending on renewal (Superseded by `DEC-003`).
- **`DEC-HIST-004`**: Initial 5-free-course allowance per student (`freeCourseAllowance: 5`) (Superseded by `DEC-004`).
- **`DEC-HIST-005`**: Single-use 24-hour course trial with 0 free allowance (Superseded by `DEC-004`).
- **`DEC-HIST-006`**: Ad model strictly excluding in-lecture video ads (Superseded by `DEC-005`).
- **`DEC-HIST-007`**: Optional ads awarding course credits (Superseded by `DEC-006`).
- **`DEC-HIST-008`**: Fixed, non-editable tier credit allowances (Superseded by `DEC-007`).
- **`DEC-HIST-009`**: Desktop Control Center limited to media-only tasks without admin consoles (Superseded by `DEC-008`).
- **`DEC-HIST-010`**: Speculative multi-tenant platform architecture (Superseded by `DEC-009`).
- **`DEC-HIST-011`**: Third-party cloud AI speech-to-text API integration (Superseded by `DEC-010`).
- **`DEC-HIST-012`**: Buyer-facing currency selector toggles on storefront (Superseded by `DEC-011`).
- **`DEC-HIST-013`**: SMS-only MFA verification (Superseded by `DEC-012`).
- **`DEC-HIST-014`**: Fragmented view-by-view styling and dark-only desktop constraint (Superseded by `DEC-013`).
