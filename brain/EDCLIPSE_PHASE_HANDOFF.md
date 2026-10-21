# EDCLIPSE — PHASE 2.8 HANDOFF & PLATFORM STATE

**Current Baseline Commit**: `e46cfdd` (`main`)  
**Active Working Branch**: `feat/ui-phase-2-8-batch-2-storefront-design`  
**Current Milestone**: Phase 2.8 Batch 2 — Sovereign Amethyst Public Website & Course Catalog Redesign & Business Decisions Finalization (DEC-025 through DEC-030)  
**Status**: **`BATCH 2 PROTOTYPES & BUSINESS DECISIONS FINALIZED (DEC-025 to DEC-030); POLICY CONFIRMED; PRODUCTION IMPLEMENTATION PENDING UNDER RULE 18`**  
**Last Synchronized**: 2026-10-21  

---

## 1. Executive Summary & Current Platform State

1. **PR #30 (DEC-023: Official Horizon E Branding) is MERGED into `main`**:
   - Squash merge commit on `main`: `cda3feb` / `2d3ca42`.
   - Post-merge CI Run #39447953148 passed 100% green.
   - 25/25 theme unit, 26/26 Playwright E2E, 144/144 Vitest, 46/46 security assertions passed.
   - Official Horizon E brand identity preserved 100% intact.
2. **Phase 2.8 Batch 1 Implemented, Refined, & Hardened (DEC-024 & DEC-024.1)**:
   - Branch: `feat/ui-phase-2-8-batch-1-sovereign-amethyst`.
   - Implemented centralized, accessible, reusable UI primitives in `src/components/ui/`: `Button`, `Badge`, `Input`, `Textarea`, `Select`, `SearchInput`, `Checkbox`, `Radio`, `Card`, `CourseCardBase`, `Tabs`, `EmptyState`, and `index.ts`.
   - Harmonized tokens in `apps/edclipse-desktop/src/index.css` and desktop primitives in `apps/edclipse-desktop/src/components/ui/`.
   - Executed controlled integration on representative screens:
     * Public website: `src/app/login/page.tsx` adopting `Button` and `Input`.
     * Student platform: `src/app/notes/page.tsx` adopting `Button`, `Badge`, `Card`, and `EmptyState`.
     * Admin console: `src/components/admin/AdminNav.tsx` adopting `Button` and `Badge`.
     * Companion desktop: `apps/edclipse-desktop/src/views/AboutView.tsx` adopting `Button`, `Badge`, and `Card`.
   - Built visual verification studio `prototypes/phase-2-8-batch-1/index.html` and captured 16 high-resolution proofs in `prototypes/phase-2-8-batch-1/screenshots/` and `brain/screenshots/` covering studio and real web/desktop app surfaces in both dark and light modes.
   - Addressed all 19 founder visual, architectural, and accessibility review items + 2 pre-PR checks:
     * Compound Tabs & TabPanel DOM ID Synchronization: `TabsContainer` context with matching `aria-controls` and `aria-labelledby` IDs, validated via rendered component DOM test in `tests/test_batch_1_refinements.ts`.
     * CourseCardBase thumbnail accessibility: removed `tabIndex={-1}` and `aria-hidden="true"`, added `aria-label={`View course: ${title}`}`, visible focus ring, and reused canonical `HorizonESymbol` vector mark from `@/components/brand/EdclipseLogo.tsx`.
     * Primary button imperial amethyst tone (7.10:1 contrast).
     * Disabled button legibility (&ge; 3.0:1 contrast, no washed out text, zero active glow).
     * Outline borders refined to solid `border-stone-300`.
     * Muted metadata contrast elevated to `text-stone-600` (7.30:1) and `text-zinc-400` (7.76:1).
     * Sticky header capture fix.
     * UseId form linkage with role="alert".
     * 320px responsiveness verified.
   - Addressed all 10 CodeRabbit PR #31 review findings:
     * Async clipboard write with try/catch and unmount timer cleanup in `AboutView.tsx`.
     * Checkbox controlled/uncontrolled state synchronization via `internalChecked` and `defaultChecked`.
     * Radio controlled/uncontrolled state synchronization via `internalChecked` and `defaultChecked`.
     * CourseCardBase dynamic `card-grid-${cardInstanceId}` SVG pattern ID avoiding paint server ID collisions.
     * Dedicated `"overlay"` and `"overlay-brand"` badge variants on web and desktop.
     * Non-nested interactive hierarchy via `getButtonClassName` on semantic `<Link>` in `/notes` and `AdminNav`.
     * Admin sidebar contrast hardening (`text-zinc-100` on fixed dark sidebar).
     * Configurable screenshot artifact directory via `process.env.SCREENSHOT_ARTIFACT_DIR`.
     * Reconciled DEC-024.1 test counts in `01_UNIFIED_MASTER_ROADMAP.md`.
     * Synchronized design decision log footer status.
     * Radio Group Synchronization: resolved uncontrolled radio group state tracking via group-synchronized pub/sub, DOM change listeners, and form reset hooks; verified with 3-radio interaction tests across mouse, keyboard, label clicks, reset, and disabled states.
   - Rigorous automated verification (100% green):
     * Web TypeScript: 0 errors.
     * Desktop TypeScript: 0 errors.
     * Refinement Test Suite (`tests/test_batch_1_refinements.ts`): 109/109 assertions passing (up from 81/81).
     * Desktop Vitest Suite (`apps/edclipse-desktop/src/test/`): 15/15 files, 162/162 tests passing (up from 156/156).
     * Theme Unit Tests: 25/25 passed.
     * Real Playwright Chromium E2E: 26/26 passed.
     * Focused Backend Security: 46/46 passed.
     * Desktop Production Build: Vite production build succeeded in 1.97s.
     * Web Production Build: Next.js production build succeeded across all 39 routes.
3. **Batch 2 Refined Exploration & Business Decisions Finalized (`DEC-025` through `DEC-030`)**:
   - Refined prototype studio delivered at `prototypes/phase-2-8-batch-2/index.html` with 20 high-resolution visual proofs.
   - Founder approved all five business policies:
     * `DEC-026` (`OPEN-DEC-01`): Manual subscription renewal only for initial release; no silent recurring debits; pre-expiry alerts.
     * `DEC-027` (`OPEN-DEC-02`): Pause Starter credit issuance during active paid subscriptions; no deferred accumulation; deterministic resume post-expiry.
     * `DEC-028` (`OPEN-DEC-03`): Course credit redemption grants strictly **30 full days** from timestamp of redemption (`now + 30 days`), independent of membership cycle end date.
     * `DEC-029` (`OPEN-DEC-04`): Individually purchased courses are **100% ad-free** during valid access period, even on Starter accounts.
     * `DEC-030` (`OPEN-DEC-05`): Initial membership catalog configuration confirmed: Starter (Free, 1/1), Core ($2.49 / Rs 400, 2 initial / 1 renewal), Plus ($3.99 / Rs 699, 5 initial / 3 renewal), Elite ($7.49 / Rs 1,499, 8 initial / 5 renewal). Allowances are admin-configurable; no buyer currency toggles.
   - Codebase audit completed: identified critical enrollment expiration discrepancy in `src/app/api/courses/[slug]/enroll/route.ts` to be resolved in production implementation.
   - Living documentation synchronized under Rule 17.
4. **Rule 18 Boundaries & Stop Condition**:
   - Baseline on `main` is commit `e46cfddc4b3e8e67f1c940415e7670ea77ef33b9` (PR #31 merged).
   - Active working branch: `feat/ui-phase-2-8-batch-2-storefront-design`.
   - No merge to `main`.
   - No deployment to Contabo VPS (`169.58.74.10`).
   - No publication of desktop installers.
   - All 4 physical release gates remain OPEN.
   - Production implementation held pending explicit founder implementation authorization.

---

## 2. DEC-019: Existing Design Baseline & Quality Refinement Scope

1. **Visual Baseline Preservation**:
   - **Canvas & Surfaces**: Deep zinc/slate (`#09090b` / `#121216`), elevated cards (`#18181b` / `#27272a`), subtle 1px borders (`#27272a` / `#3f3f46`).
   - **Primary Accent**: Royal violet/purple (`#8b5cf6` / `#7c3aed`) with high-contrast light mode counterpart.
   - **Page Structures**: Preserves familiar top navbar, storefront hero, course catalog grid, student sidebar, and administrative layouts.

2. **Core Refinement Deliverables in Proposal (`brain/EDCLIPSE_EXISTING_DESIGN_REFINEMENT_PROPOSAL.md`)**:
   - **Centralized Button System**: Shared `<Button />` component in `src/components/ui/` unifying variants, sizes, focus rings, loading states, and touch accessibility across web and desktop.
   - **Typography & Spacing Scale**: Standardized heading hierarchy, body readability, and 4px/8px layout grid.
   - **Course Cards & Content Discovery**: Crisp 16:9 thumbnails, metadata badges, content limits (4/8 items), and clean "View All" flows.
   - **Navigation & Forms Polish**: Unified sticky navbar with backdrop blur, centered auth forms, clean MFA inputs with explicit feedback.
   - **High-Density Admin Consoles**: 36px table row height, quick filters, clear capability overrides, and confirmation dialogs.
   - **Desktop Control Center Parity**: Native ergonomics, RTX 5080 Whisper queue feedback, and replacing desktop sidebar placeholder with official logo.
   - **Brand & Logo Modernization**: 3 refined concepts ("Precision Corona", "Eclipse Monolith", "Sovereign Horizon") with Dark/Light previews, favicon, and Windows desktop application icons.

---

## 3. Outstanding Physical Release Gates (Founder Gated)

1. **Gate 1 — Live Bunny Stream Interrupted-Upload Recovery**:
   - *Status*: **`BLOCKED`** / Gated.
2. **Gate 2 — Standalone Windows Packaged Application Cold Start**:
   - *Status*: **`BLOCKED`** / Gated.
3. **Gate 3 — Live Multi-Account Session Switching & Queue Isolation**:
   - *Status*: **`BLOCKED`** / Gated.
4. **Gate 4 — Extended RTX 5080 CUDA Stress & Multi-File Batching**:
   - *Status*: **`BLOCKED`** / Gated.

---

## 4. Inviolable Governance Constraints (Rules 17 & 18)

1. PR #30 is **MERGED** into `main` at commit `cda3feb`.
2. **DO NOT** deploy the website to the Contabo production VPS (`169.58.74.10`) without separate founder authorization.
3. **DO NOT** publish or release the Windows desktop installer.
4. **DO NOT** mark the four physical release gates as passed; all 4 gates remain explicitly OPEN.
3. **DO NOT** alter the 1-credit course pricing invariant, 30-day membership durations, or regional pricing matrices (USD/PKR/INR).
4. **DO NOT** touch database migrations or schema; all schema and migrations remain untouched.
7. **STOP** after merge and post-merge verification under Rule 18 release boundaries. Production deployment requires separate founder authorization.
