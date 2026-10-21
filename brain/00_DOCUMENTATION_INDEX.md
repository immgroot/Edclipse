# Master Documentation Index & Sitemap — EDCLIPSE

**Audited Date:** October 21, 2026  
**Auditor:** Antigravity AI Engineering Pair & Founder  
**Baseline Main Branch:** `main` (Commit `e46cfdd`, PR #31 Merged)  
**Production Commit SHA:** `962cdc7` / `9749deb`  
**Production VPS Host:** Contabo Cloud VPS (`169.58.74.10`, Ubuntu 24.04)  

---

## 1. Master System Sources of Truth & Continuity (`brain/`)

The following files represent the permanent, living foundation of the Edclipse platform. Every AI pair and human developer must consult and maintain these documents:

| Document File | Category | Description & Purpose |
|---|---|---|
| [`EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md) | **Product Master** | **Canonical source of truth for all business and product rules**: Fixed 1-credit invariant, Starter 30-day non-stacking tier, 30-day paid memberships, YouTube-style pre-roll and 50% mid-roll video ads, 5 course access modes, and the 16 core platform systems. |
| [`00_DEVELOPMENT_MOTION_LOG.md`](00_DEVELOPMENT_MOTION_LOG.md) | **Audit Ledger** | Permanent chronological engineering ledger tracking every phase, milestone, branch, commit, PR, CI run, test assertion result, blocker, and next action across the 10 platform statuses. |
| [`EDCLIPSE_DECISION_REGISTER.md`](EDCLIPSE_DECISION_REGISTER.md) | **Decisions** | Chronological register of confirmed founder decisions (`DEC-001` through `DEC-030`), open founder decisions (`OPEN-DEC-06` through `OPEN-DEC-08`), and preserved historical superseded models. |
| [`EDCLIPSE_PHASE_HANDOFF.md`](EDCLIPSE_PHASE_HANDOFF.md) | **Handoff** | Context-resilient session handoff detailing active branches, PRs, verified test batteries, 4 unexecuted physical hardware release gates, and strict negative constraints ("What NOT to do"). |
| [`EDCLIPSE_PHASE_2_8_FOUNDER_DESIGN_DIRECTIVE.md`](EDCLIPSE_PHASE_2_8_FOUNDER_DESIGN_DIRECTIVE.md) | **Founder Directive** | Permanent record of founder design guidance across Phase 2.8 (initial exploration, rejection of speculative redesigns, mandatory motion polish, trimodal themes, and security carry-forward). |
| [`EDCLIPSE_DESIGN_SYSTEM.md`](EDCLIPSE_DESIGN_SYSTEM.md) | **Design System** | *(Draft — Awaiting Founder Approval)* Foundational design tokens (colors, semantic palettes, typography scale, spacing grids, elevation, shadows, radii, component state matrix). |
| [`EDCLIPSE_THEME_SPECIFICATION.md`](EDCLIPSE_THEME_SPECIFICATION.md) | **Themes** | *(Draft — Awaiting Founder Approval)* Strict Light Mode, Dark Mode, and System theme definitions with accessible contrast ratios (WCAG AA/AAA) and zero-FOUC startup. |
| [`EDCLIPSE_UI_UX_GUIDELINES.md`](EDCLIPSE_UI_UX_GUIDELINES.md) | **Guidelines** | *(Draft — Awaiting Founder Approval)* Reusable component standards, responsive layout breakpoints, interaction patterns, error states, and empty states. |
| [`EDCLIPSE_MOTION_SPECIFICATION.md`](EDCLIPSE_MOTION_SPECIFICATION.md) | **Motion** | *(Draft — Awaiting Founder Approval)* Restrained motion tokens (80–300ms), microinteractions, tactile controls, transitions, and `prefers-reduced-motion` fallbacks. |
| [`EDCLIPSE_SCREEN_INVENTORY.md`](EDCLIPSE_SCREEN_INVENTORY.md) | **Inventory** | Audited catalog of all 49 web routes, 21 desktop views, 24 interactive modals/drawers, and 36 design primitives. |
| [`EDCLIPSE_DESIGN_DECISION_LOG.md`](EDCLIPSE_DESIGN_DECISION_LOG.md) | **Design Log** | Permanent chronological ledger of visual, motion, brand, and interaction design decisions (DEC-013 through DEC-030). |
| [`00_MASTER_RULES.md`](00_MASTER_RULES.md) | **Governance** | Inviolable architectural, operational, financial, and security invariants. Includes Rule 17 for mandatory documentation synchronization and Rule 18 for permanent UI/UX design system governance. |
| [`EDCLIPSE_DEVELOPER_TOOLING_GUIDE.md`](EDCLIPSE_DEVELOPER_TOOLING_GUIDE.md) | **Tooling Manual** | Engineering workflow architecture and operational manual for installed developer tools (Playwright MCP, 21st.dev MCP, Compound Engineering, Graphify). |
| [`00_PROJECT_STATUS.md`](00_PROJECT_STATUS.md) | **Living Status** | Authoritative status across the 10 platform lifecycle states for every platform component. |
| [`01_UNIFIED_MASTER_ROADMAP.md`](01_UNIFIED_MASTER_ROADMAP.md) | **Roadmap** | Complete multi-phase master roadmap (Phases 0–7 and Systems 1–16) with dependencies and complexity ratings. |
| [`00_DOCUMENTATION_INDEX.md`](00_DOCUMENTATION_INDEX.md) | **Index** | This master sitemap and document catalog. |

---

## 2. Technical & Domain Specifications (`brain/`)

| Document File | Category | Description & Purpose |
|---|---|---|
| [`01_ARCHITECTURE.md`](01_ARCHITECTURE.md) | Architecture | Complete system architecture: Next.js App Router, Tauri v2, local RTX 5080 Faster-Whisper, Bunny CDN. |
| [`02_DATABASE_SCHEMA.md`](02_DATABASE_SCHEMA.md) | Data Layer | Relational data model covering all 78 Prisma models across 8 functional domains. |
| [`02_FEATURE_IMPLEMENTATION_INVENTORY.md`](02_FEATURE_IMPLEMENTATION_INVENTORY.md)| Features | Feature domains classified under the 10 authoritative platform lifecycle statuses. |
| [`03_AUTHENTICATION_AND_ACCOUNTS.md`](03_AUTHENTICATION_AND_ACCOUNTS.md)| Security | Multi-device sessions, Dual MFA, Step-Up, Desktop PKCE, and device revocation. |
| [`03_WEBSITE_DESKTOP_INTEGRATION_MATRIX.md`](03_WEBSITE_DESKTOP_INTEGRATION_MATRIX.md)| Parity | Parity matrix between Web and Desktop, detailing all 20 desktop views and 15 desktop services. |
| [`04_MEMBERSHIP_AND_DURATIONS.md`](04_MEMBERSHIP_AND_DURATIONS.md) | Subscriptions | 30-day membership periods (supersedes 45d), Starter 30-day cycle, non-stacking rules, and allowance snapshots. |
| [`05_COURSE_ACCESS_AND_ENROLLMENTS.md`](05_COURSE_ACCESS_AND_ENROLLMENTS.md)| Entitlements | 5 course access modes (`FREE`, `PAID`, `CREDIT_ONLY`, `PAID_OR_CREDITS`, `MEMBERSHIP_INCLUDED`), fixed 1-credit cost. |
| [`06_PRICING_AND_PAID_ACCESS.md`](06_PRICING_AND_PAID_ACCESS.md) | Commerce | Multi-currency regional pricing (PKR/INR/USD), 64-bit micro FX rates, and wallet debit invariants. |
| [`07_ADMIN_SYSTEM_AND_OVERRIDES.md`](07_ADMIN_SYSTEM_AND_OVERRIDES.md) | Operations | Administrative capabilities, complimentary overrides, and moderation workflows. |
| [`08_SERVER_AUTHORIZATION_ENGINE.md`](08_SERVER_AUTHORIZATION_ENGINE.md)| Authorization | Server-side entitlement resolvers and RBAC 4.0 capability checking engine. |
| [`09_MEDIA_SECURITY_AND_STREAMING.md`](09_MEDIA_SECURITY_AND_STREAMING.md)| Media | Bunny Stream CDN integration, direct TUS upload signatures, URL masking. |
| [`10_VIDEO_PLAYER_ARCHITECTURE.md`](10_VIDEO_PLAYER_ARCHITECTURE.md) | Player | Responsive HLS video player, dynamic watermarks (`EDCLIPSE@<username>`), notes, and video ad slots. |
| [`11_PROGRESS_TRACKING_AND_STATE.md`](11_PROGRESS_TRACKING_AND_STATE.md)| Learning | One-way lecture progress completion invariant and analytics synchronization. |
| [`12_STUDENT_EXPERIENCE_AND_PAGES.md`](12_STUDENT_EXPERIENCE_AND_PAGES.md)| UX | Student dashboard, personal library, notes, bookmarks, reviews, rewards. |
| [`13_ADMIN_EXPERIENCE_AND_PAGES.md`](13_ADMIN_EXPERIENCE_AND_PAGES.md)| UX | 20 dedicated admin sub-consoles under `/admin/` and 4 native desktop operational consoles. |
| [`13_TESTING_AND_RELEASE_STATUS.md`](13_TESTING_AND_RELEASE_STATUS.md)| Quality | Automated test suites inventory (502 passing assertions, 144 Vitest tests), CI matrix, rollback procedures. |
| [`14_DATA_FLOWS_AND_LIFECYCLES.md`](14_DATA_FLOWS_AND_LIFECYCLES.md)| Architecture | End-to-end data lifecycle diagrams for auth, checkout, course import, subtitles. |
| [`14_PRODUCTION_CHECKLIST.md`](14_PRODUCTION_CHECKLIST.md) | Operations | Production preflight checklist for releases and infrastructure maintenance. |
| [`15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md`](15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md)| Security | Living register of active security protections, student PII redaction, and technical debt. |
| [`16_VERIFICATION_AND_TEST_CASES.md`](16_VERIFICATION_AND_TEST_CASES.md)| Quality | Test cases and verification scenarios across core workflows. |
| [`17_DECISIONS.md`](17_DECISIONS.md) | ADRs | Historical Architecture Decision Records (ADR-001 through ADR-042). |
| [`18_NEON_TO_OVH_MIGRATION_RUNBOOK.md`](18_NEON_TO_OVH_MIGRATION_RUNBOOK.md)| Historical | Historical database migration runbook. |
| [`CHANGELOG.md`](../CHANGELOG.md) | Releases | Comprehensive chronological release notes up to v1.14.0-dev. |
| [`README.md`](../README.md) | Storefront | Public repository overview, architecture highlights, and setup guide. |

---

## 3. Historical & Phase Delivery Documentation (`docs/`)

The `docs/` directory preserves historical delivery reports, acceptance gates, and legacy phase plans from Phases D1, D2, D2.5, D3.1–D3.7, and Edclipse 7.0:
- Desktop D1 & D2 Core Reports: `EDCLIPSE_DESKTOP_D1_*`, `EDCLIPSE_DESKTOP_D2_*`
- Desktop D3 Series (Bunny, Subtitles, Workspace): `EDCLIPSE_DESKTOP_D3_*`
- Smart Course Importer Specifications: `EDCLIPSE_SMART_COURSE_IMPORTER_*`
- Production Runbooks & Release Gates: `PRODUCTION_DEPLOYMENT_RUNBOOK.md`, `EDCLIPSE_DESKTOP_D3_4_FINAL_GO_NO_GO.md`

All historical documents remain preserved for audit compliance. Future development must reference and update the living documents in `brain/`.
