# Master System Rules & Invariants — EDCLIPSE

This document establishes the inviolable architectural, security, and operational rules of the **EDCLIPSE** ("Premium learning. Within reach.") private learning platform and **Edclipse Desktop Control Center**. Every developer, agent, and operator working on this codebase must adhere strictly to these principles.

---

## 1. Core Platform Principles

1. **Strictly Private Learning Space with Verified Identity**:
   - EDCLIPSE is a high-security, invitation/approval-based private LMS.
   - Public self-registration into an active learning session is strictly prohibited.
   - Registration creates accounts in the `UNVERIFIED` state. Prospective learners must verify their email address via a single-use, 24-hour cryptographically hashed token before entering the administrator approval queue (`PENDING`).
   - All accounts in `PENDING` require explicit administrator review and approval before any course or media can be accessed.

2. **Zero-Trust Server-Side Authorization**:
   - The frontend is considered untrusted. Visual state hiding in React is not sufficient for access control.
   - Every protected API route (`/api/video/*`, `/api/embed/*`, `/api/attachments/*`, `/api/progress`, `/api/notes`, `/api/bookmarks`) must strictly verify user authentication, active account status, membership validity, and course entitlement on the server before serving content.
   - Standardized authorization helpers: `getUserCourseEntitlements(userId)`, `authorizeCourseAccess(userId, courseId)`, and `authorizeLessonAccess(userId, lectureId)`.

3. **Media URL Privacy & Obfuscation**:
   - Direct video stream URLs and token signatures must **NEVER** be exposed in unauthenticated payloads.
   - Production streaming is powered exclusively by Bunny Stream with signed tokens and watermarking.
   - Unenrolled students receive masked video endpoints (`null` or `"/courses/[slug]"`).
   - Enrolled students receive secure server-proxied endpoints (`/api/video/[lectureId]`, `/api/embed/[lectureId]`, `/api/attachments/[id]`).

4. **Session Concurrency Policy & Device Limits**:
   - **Student Accounts**: Enforced server-side via `User.devicePolicy`:
     - `SINGLE_DEVICE` (default): Exactly **ONE** concurrent active session. A new login immediately evicts older sessions with `REPLACED_BY_NEW_LOGIN`.
     - `TWO_DEVICES`: At most **TWO** concurrent active sessions. A 3rd login evicts the oldest session.
   - **Staff & Founder Accounts**: Capped at **5 concurrent active sessions** across workstations and browsers. A 6th login evicts the oldest session (FIFO eviction).
   - Rapid client detection via `SessionMonitor` and `/api/auth/session-status` intercepts suspended, rejected, or displaced sessions upon window focus, navigation, or scheduled heartbeat.
   - Invalidated sessions receive `401 Unauthorized` with `SESSION_EXPIRED` and are redirected to `/login` with safe error codes (`reason=session_expired`).

5. **Multi-Factor Authentication (MFA) Invariants**:
   - **Dual-Method Architecture**: Supports both Authenticator App (TOTP RFC 6238) and Email OTP (HMAC-SHA256). Both methods can be independently enabled and active without mutual stomping.
   - **Secret Encryption at Rest**: TOTP secrets are encrypted via AES-256-GCM envelope encryption (`enc:v1:<iv>:<tag>:<ciphertext>`).
   - **64-Bit Recovery Codes**: 10 cryptographically secure recovery codes ($2^{64}$ entropy) formatted as `XXXX-XXXX-XXXX-XXXX`, stored as salted bcrypt hashes.
   - **Role Policy**:
     - Founder & Platform Staff: Mandatory MFA with an immutable 14-day persistent enrollment grace period from rollout activation.
     - Staff Final Method Guard: Staff subject to mandatory MFA are strictly blocked from disabling their final active 2FA method (`CANNOT_DISABLE_FINAL_MFA`).
     - Students: MFA is strictly optional. Registration, checkout, and learning remain frictionless.
   - **Step-Up Verification**: High-risk actions (replacing TOTP, disabling MFA, viewing recovery codes, changing passwords) require fresh MFA verification within the last 5 minutes.

6. **Desktop Control Center Native Sovereignty & Security**:
   - **OAuth 2.0 PKCE Browser Delegation**: Desktop application strictly delegates login to the system browser; never prompts passwords directly.
   - **MFA Assurance Gate**: Pre-MFA browser sessions cannot authorize desktop links; `mfaVerified: true` is strictly verified before issuing desktop tokens.
   - **60-Second Fail-Closed Watchdog**: Desktop access JWTs (15m TTL) are revalidated every 60 seconds against `/api/desktop/me`. Revoked devices or sessions fail closed immediately, evicting local credentials and locking the app to the welcome screen.
   - **Zero Cloud AI Transcription Charges**: Speech-to-text neural transcription runs 100% locally on workstation hardware (NVIDIA GeForce RTX 5080 with 16GB VRAM via Faster-Whisper and CTranslate2 4.8.3). Zero audio bytes or API fees are leaked to third-party clouds.

7. **Permanent Data Preservation & Non-Destructive Migrations**:
   - The production PostgreSQL database (Contabo VPS `169.58.74.10` / Docker Compose / PostgreSQL 16 / Caddy) must never be reset, cleared, or dropped.
   - Existing course curriculums, sections, lectures, attachments, user notes, bookmarks, and student progress records must be preserved with 100% integrity.
   - Schema updates must use safe, non-destructive migration patterns with verified rollback paths.
   - Routine application rollbacks must use container image rollbacks (`edclipse-web:rollback-*`); database snapshot restores are prohibited for routine rollbacks to prevent wiping live financial transactions.

8. **One-Way Progress Completion Invariant**:
   - Once a lecture is marked as completed by a student (`completed: true`), it **cannot** be reverted to incomplete.
   - Any progress save payload attempting to set `completed: false` for a completed lecture must preserve `completed: true`.

9. **Bunny Stream Video CDN Architecture**:
   - Production video streaming is delivered exclusively via Bunny Stream CDN (Library `763761`).
   - The player provides clean custom playback controls, WebVTT subtitle tracks, playback speed adjustment, dynamic anti-piracy watermarking, and keyboard shortcuts.
   - Full container and fullscreen expansion are supported across all viewports.
   - Historical Google Drive integration is deprecated and preserved only as a legacy fallback.

10. **Account Approval Product Model & Free Tier Access**:
    - Platform admission is strictly controlled by administrator approval.
    - Administrator approval transitions an account to `ACTIVE` status on the **Free Tier** (`membershipType: "NONE"`).
    - Approval grants access to published free courses and platform features, but does **NOT** grant an automatic paid membership or allowance credits.
    - Paid membership tiers and allowance credits are acquired strictly through active subscription offers, verified payments, or explicit complimentary administrative grants.

11. **Allowance Accounting & Entitlement Governance**:
    - Dynamic membership tiers define allowance rules per billing period (e.g. Mode 1, Mode 2, Mode 3).
    - Allowance consumption is snapshot permanently into `Enrollment.allowanceCost` upon redemption.
    - Admin complimentary overrides and verified direct purchases do **NOT** consume the student's membership allowance.

12. **Anti-Piracy Video Watermarking**:
    - Video players display a dynamic watermark derived strictly from the authenticated student's safe display name (`EDCLIPSE@<username>`).
    - Watermarking text NEVER exposes database CUIDs, raw email addresses, internal IDs, or query parameters.

13. **Structured Reasons & Accountability for Admin Actions**:
    - Rejections and suspensions require mandatory structured reason inputs from the administrator.
    - Administrative operations (approvals, rejections, suspensions, reactivations, membership updates, password resets) are recorded in the `AccountAction` and `AuditLog` trails.
    - Rejection is non-terminal: administrators retain the power to review and re-approve rejected applicants.

14. **Defense-in-Depth & Secure Defaults**:
    - Rate limiting is enforced across all sensitive endpoints (`login`, `register`, `resendVerification`, `mediaStream`, `adminMutation`).
    - Passwords require a minimum of 8 characters enforced consistently on both frontend and backend.
    - Strict Content Security Policy (CSP), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin` are enforced.
    - System redirects and error messages use safe predefined reason codes (e.g. `?reason=rejected&code=ACCOUNT_REJECTED`), never unvetted user input strings.

15. **Permanent Account Deletion & Strict Confirmation**:
    - Administrators can permanently delete user accounts via a dedicated Danger Zone with strong confirmation (must type "DELETE" exactly).
    - Self-deletion by administrators is strictly blocked (`admin.id === targetId -> 400`).
    - Financial records (`Payment`, `Order`) have user references anonymized to preserve revenue auditability without retaining personal identifying information (PII).
    - User-owned learning data is completely wiped; immutable `USER_DELETED_PERMANENTLY` audit log is preserved.

16. **Authoritative Wallet & Financial State Invariant**:
    - Payments 5.0 architecture enforces atomic payment fulfillment via PostgreSQL row locks (`SELECT id FROM "Order" WHERE id = ... FOR UPDATE`).
    - Non-negative wallet balance is enforced at the database level (`CHECK ("walletBalanceMinor" >= 0)`).
    - Zero automatic crypto overpayment wallet credit: underpayments fail closed without granting entitlements; overpayments require manual administrative review.
    - Region change requires wallet balance to be exactly 0.00 minor units with zero pending top-ups, creating a new `WalletEra` to prevent cross-currency arbitrage.

17. **Mandatory Documentation Synchronization, Lifecycle Governance & Artifact Delivery**:
    - **Continuous Synchronization Obligation**: Every future engineering task, phase delivery, architectural change, founder decision, and significant security fix must synchronize all relevant documentation before marking work complete. Pure code changes without documentation synchronization violate platform governance.
    - **Required Phase Completion Artifacts**: After every completed phase or newly approved feature, the engineering pair must update and deliver:
      1. [`brain/01_UNIFIED_MASTER_ROADMAP.md`](01_UNIFIED_MASTER_ROADMAP.md): Reconciled multi-phase roadmap reflecting all active and planned streams.
      2. [`brain/00_DEVELOPMENT_MOTION_LOG.md`](00_DEVELOPMENT_MOTION_LOG.md): Permanent chronological ledger of branch, commit, PR, test evidence, blockers, and next action.
      3. [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md): Single source of truth for business and commercial rules.
      4. [`brain/EDCLIPSE_DECISION_REGISTER.md`](EDCLIPSE_DECISION_REGISTER.md): Audited decision register with confirmed, open, proposal, and superseded statuses.
      5. [`brain/EDCLIPSE_PHASE_HANDOFF.md`](EDCLIPSE_PHASE_HANDOFF.md): Context-resilient handoff for seamless session transitions.
      6. Relevant technical specifications in `brain/` (e.g. `02_FEATURE_IMPLEMENTATION_INVENTORY.md`, `03_WEBSITE_DESKTOP_INTEGRATION_MATRIX.md`, `04_MEMBERSHIP_AND_DURATIONS.md`, `05_COURSE_ACCESS_AND_ENROLLMENTS.md`, `06_PRICING_AND_PAID_ACCESS.md`, `13_TESTING_AND_RELEASE_STATUS.md`, `15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md`).
      7. Root `README.md` and `CHANGELOG.md` where user-facing capabilities or release notes are affected.
    - **Ten Authoritative Lifecycle Statuses**: Platform documentation must strictly classify every capability under one of ten mutually exclusive statuses without confusion:
      `PLANNED`, `IN PROGRESS`, `IMPLEMENTED`, `LOCALLY VERIFIED`, `PR OPEN`, `MERGED`, `DEPLOYED`, `PHYSICALLY VALIDATED`, `BLOCKED`, `SUPERSEDED`.
    - **Preservation of History**: Outdated requirements, superseded assistant proposals, or retired models must be clearly labeled as `SUPERSEDED` with cross-references to the superseding decision. Silently deleting historical specifications is strictly forbidden.
    - **Zero Speculation on Open Decisions**: When a founder decision is pending, the topic must be explicitly recorded as `OPEN` in [`brain/EDCLIPSE_DECISION_REGISTER.md`](EDCLIPSE_DECISION_REGISTER.md). Engineering agents must never assume defaults, invent unapproved policies, or code speculative implementations.

18. **Permanent UI/UX Design System Governance**:
    - **Universal Design Identity**: Edclipse mandates a single, unified, premium design language shared across the Next.js web application and the Windows Desktop Control Center, while respecting platform-specific ergonomics and native interaction patterns.
    - **Mandatory Canonical Governance**: After founder approval of the new Edclipse design system, all website, student, admin, and desktop UI development MUST follow the canonical design documentation and approved design tokens. No new screen, component, theme, or visual pattern may contradict the approved system without explicit founder approval and an updated design decision record.
    - **Five Canonical Design Documents**: The permanent living design system is defined by five required documents:
      1. `brain/EDCLIPSE_DESIGN_SYSTEM.md` (planned): Foundational design tokens (colors, semantic palettes, typography scale, spacing grids, elevation/shadows, radii, motion/transitions).
      2. `brain/EDCLIPSE_THEME_SPECIFICATION.md` (planned): Strict Light Mode, Dark Mode, and System theme definitions with accessible contrast ratios (WCAG 2.1 AA/AAA) and client preference persistence.
      3. `brain/EDCLIPSE_UI_UX_GUIDELINES.md` (planned): Reusable component standards, responsive layout breakpoints, interaction patterns, error states, and empty states.
      4. `brain/EDCLIPSE_SCREEN_INVENTORY.md` (planned): Comprehensive audited catalog of every screen, modal, view, and drawer across website and desktop.
      5. `brain/EDCLIPSE_DESIGN_DECISION_LOG.md` (planned): Permanent chronological ledger of all visual and interaction design decisions and approved departures.
    - **Thematic Completeness & Persistence**: Full Light Mode, Dark Mode, and System theme support is required with consistent semantic tokens, accessible contrast, typography, spacing, component states, and cross-session theme persistence (local storage / cookies / OS preference synchronization).
    - **Staged Redesign Lifecycle & Acceptance Gates**: The future redesign phase must execute according to a disciplined lifecycle:
      1. Audit every existing screen and reusable component across website and desktop.
      2. Present multiple distinct visual directions and interactive concepts for founder review and selection.
      3. Obtain explicit founder approval of the design direction prior to code implementation.
      4. Finalize the five canonical design documentation files.
      5. Implement approved shared tokens and reusable components.
      6. Redesign screens in controlled, independently tested batches.
      7. Verify visual consistency, accessibility (WCAG AA), responsive behavior, and zero functional regression.
      8. Update design documentation whenever an approved design change occurs.
    - **Pre-Requisite Agent Context Invariant**: Future Antigravity and AI pair programming sessions MUST read the approved design documentation before creating, styling, or modifying any UI component or screen.
    - **PR Conformance Requirement**: Every UI-related pull request must explicitly declare which design system rules and tokens it follows and document whether any approved design deviation exists.
    - **Zero Silent UI Drift**: Never silently change or mutate established design tokens or components. Any proposed visual revision requires prior founder review and an immutable entry in `brain/EDCLIPSE_DESIGN_DECISION_LOG.md` (planned).
