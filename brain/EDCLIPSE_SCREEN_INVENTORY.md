# Edclipse Screen & Component Inventory

**Document Type:** Living UI/UX Catalog & Redesign Audit  
**Version:** 1.0.0 (Phase 2.8 Design Exploration Baseline)  
**Date:** October 20, 2026  
**Repository Branch:** `design/phase-2-8-ui-ux-exploration`  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Status Standard:** `AUDITED` | `PLANNED` | `IN PROGRESS` | `COMPLETED`  

---

## 1. Executive Summary & Inventory Scope

This inventory serves as the authoritative single source of truth for every screen, view, modal, drawer, dialog, and reusable UI component across the **Edclipse Web Application** and the **Windows Desktop Control Center**. 

Under **Invariant Rule 18**, every future UI/UX redesign task must reference this catalog to guarantee that **zero existing features, backend contracts, administrative workflows, security invariants, or staff permissions are omitted, broken, or regressed during visual modernization**.

### Inventory Metrics
- **Total Web Pages & Routes**: 49 unique route surfaces (Public Storefront, Student Learning Space, and 20 Admin Management Consoles).
- **Total Desktop Views**: 21 native workstation views.
- **Total Modals, Drawers & Dialogs**: 24 interactive overlay surfaces (12 Web, 12 Desktop).
- **Total Shared Reusable Components**: 36 foundational design primitives.
- **Redesign Baseline Status**: 100% of screens are **`AUDITED`** and **`PLANNED`** for Phase 2.8 visual harmonization.

---

## 2. Web Application Screen Inventory

### 2.1 Public & Storefront Surfaces (Unauthenticated / Gatekeeper)

| Route / Screen | File Path | Core Features & Workflows | Required RBAC / Auth | Existing Components Used | Redesign Status |
|---|---|---|---|---|:---:|
| **Discovery Storefront** | `src/app/page.tsx` | Dynamic block builder, hero showcase, course collections, membership highlights, specialized career tracks. | Public / Guest (Redirects active learners to `/my-learning` or admin) | `BlockRenderer`, `HeroSection`, `CourseCollectionSection`, `MembershipSections`, `SpecializedTracksSection` | `PLANNED` |
| **Course Catalog** | `src/app/courses/page.tsx` | Filterable course directory, search, category tags, pricing chips, course enrollment previews. | Public / Authenticated | `CourseCatalogClient`, `PriceBadge`, `MembershipChips`, `SearchInput` | `PLANNED` |
| **Course Detail & Syllabus** | `src/app/courses/[slug]/page.tsx` | Course overview, instructor bio, section/lecture curriculum accordion, free preview player, enrollment CTA. | Public / Authenticated | `PriceBadge`, `MembershipChips`, `CheckoutModal`, `GoogleDrivePlayer` (preview) | `PLANNED` |
| **Membership & Pricing** | `src/app/subscribe/page.tsx` | 30-day membership tier comparison (Starter, Core, Plus, Elite), regional pricing (PKR/INR/USD), feature checklists. | Public / Authenticated | `PriceBadge`, `CheckoutModal`, `MembershipChips` | `PLANNED` |
| **Login** | `src/app/login/page.tsx` | Email/password login, return destination redirect, locked account alerts, 2FA prompt redirect. | Public (Guests only; active redirect) | `Button`, `Input`, `Toast` | `PLANNED` |
| **Register & Invitation** | `src/app/register/page.tsx` | Learner registration, invitation verification, password strength meter, email verification dispatch. | Public (Guests only) | `Button`, `Input`, `ProgressBar` | `PLANNED` |
| **Email Verification** | `src/app/verify-email/page.tsx` | Single-use 24-hour cryptographic token verification; transitions account to `PENDING` approval. | Public | `Card`, `Button`, `Skeleton` | `PLANNED` |
| **Pending Approval Holding**| `src/app/pending-approval/page.tsx`| Waiting room for learners awaiting administrator review and approval. Status polling. | Authenticated (`PENDING` status) | `Card`, `Badge`, `Button` | `PLANNED` |
| **Account Status Center** | `src/app/account-status/page.tsx` | Diagnostic screen for unverified, suspended, or rejected learner accounts with appeal guidelines. | Authenticated (`UNVERIFIED`, `SUSPENDED`, `REJECTED`) | `Card`, `Badge`, `Button` | `PLANNED` |
| **Public Legal Pages** | `src/app/terms/page.tsx`, `privacy`, `copyright`, `faq`, `contact` | Legal terms of service, privacy disclosures, DMCA copyright policy, searchable FAQ, contact submission form. | Public | `Card`, `Input`, `Button` | `PLANNED` |
| **Desktop PKCE Authorize** | `src/app/auth/desktop-authorize/page.tsx` | Browser authorization bridge for Windows Desktop Control Center via OAuth 2.0 PKCE. MFA assurance gate. | Authenticated Staff / Founder | `Card`, `Button`, `Badge` | `PLANNED` |
| **Desktop SSO Token Redeem**| `src/app/auth/sso/redeem/page.tsx` | Deep-link redemption bridge opening web admin consoles from desktop app. Cross-account confirmation modal. | Public bridge (Single-use ticket) | `Card`, `Button`, `ConfirmDialog` | `PLANNED` |
| **MFA Enrollment & Setup** | `src/app/auth/mfa/setup/page.tsx` | Mandatory staff enrollment & optional student 2FA: TOTP QR code, Email OTP verification, 64-bit recovery codes display. | Authenticated (`mfaSetupToken` or active session) | `Card`, `Button`, `Input`, `Badge` | `PLANNED` |

---

### 2.2 Student Learning Space (Authenticated Learners)

| Route / Screen | File Path | Core Features & Workflows | Required RBAC / Auth | Existing Components Used | Redesign Status |
|---|---|---|---|---|:---:|
| **My Learning Dashboard** | `src/app/my-learning/page.tsx` | Enrolled courses grid, resume playback cards, course progress rings, certificate eligibility. | Authenticated (`ACTIVE` learner) | `PersonalLibraryClient`, `ProgressBar`, `Card` | `PLANNED` |
| **Student Master Library** | `src/app/my-learning/library/page.tsx` | Full platform catalog with personalized entitlement status (Enrolled, 1-Credit Unlock, Included). | Authenticated (`ACTIVE` learner) | `PersonalLibraryClient`, `PriceBadge`, `MembershipChips` | `PLANNED` |
| **Lecture Video Player** | `src/app/learn/[slug]/[lectureId]/page.tsx` | Full learning environment: Bunny Stream player, dynamic watermark, curriculum sidebar, notes editor, resource downloads. | Authenticated + Course Entitlement | `VideoPlayer`, `CourseSidebar`, `LectureNotes`, `AttachmentViewerModal`, `VideoWatermark` | `PLANNED` |
| **Student Bookmarks** | `src/app/bookmarks/page.tsx` | Timestamped video bookmarks across all enrolled courses with instant seek deep-links. | Authenticated (`ACTIVE` learner) | `Card`, `Button`, `EmptyState` | `PLANNED` |
| **Personal Study Notes** | `src/app/notes/page.tsx` | Centralized markdown note-taking notebook filtered by course and lecture. Search & export. | Authenticated (`ACTIVE` learner) | `Card`, `Input`, `Button`, `EmptyState` | `PLANNED` |
| **Student Digital Wallet** | `src/app/wallet/page.tsx` | Regional currency wallet balance, atomic top-up modal (Safepay/NOWPayments), transaction history, era tracker. | Authenticated (`ACTIVE` learner) | `Card`, `Modal`, `Button`, `Badge` | `PLANNED` |
| **Rewards & Loyalty Points**| `src/app/rewards/page.tsx` | Points balance, referral link generator, friend invitation history, discount redemption ledger. | Authenticated (`ACTIVE` learner) | `Card`, `Badge`, `Button`, `ProgressBar` | `PLANNED` |
| **Student Account Profile** | `src/app/account/page.tsx` | Profile details, display name, email, billing region indicator, active device policy (`SINGLE_DEVICE`). | Authenticated (`ACTIVE` learner) | `Card`, `Input`, `Button` | `PLANNED` |
| **Account Security & 2FA** | `src/app/account/security/page.tsx` | Active browser/workstation sessions list, remote session revocation, TOTP/Email 2FA toggles, recovery codes. | Authenticated (`ACTIVE` learner) | `Card`, `Button`, `Badge`, `Modal` | `PLANNED` |

---

### 2.3 Web Admin Management Consoles (20 Consoles under `/admin`)

| Admin Console | Route | File Path | Core Governance Workflows | Required RBAC 4.0 Capability | Redesign Status |
|---|---|---|---|---|:---:|
| **Admin Command Center** | `/admin` | `src/app/admin/page.tsx` | Platform KPIs, pending student approval alert, active session health, rapid quick links. | `platform.overview.view` | `PLANNED` |
| **Staff & Access Matrix** | `/admin/access-matrix` | `src/app/admin/access-matrix/page.tsx` | 4.0 capability engine, staff directory, branch ceilings, capability designer, override editor. | `staff.designer.view` | `PLANNED` |
| **Security Audit Logs** | `/admin/audit` | `src/app/admin/audit/page.tsx` | Immutable platform audit trail, actor search, forensic target filters, sensitive PII redaction. | `security.audit.view` | `PLANNED` |
| **Emergency Owner Claim** | `/admin/claim-owner` | `src/app/admin/claim-owner/page.tsx` | Single-use disaster recovery claim console for platform true owner. | Disaster Recovery Token | `PLANNED` |
| **Content & Media Assets** | `/admin/content` | `src/app/admin/content/page.tsx` | Bunny Stream video library management, attachment storage inspector, storage quotas. | `content.media.manage` | `PLANNED` |
| **Course Curriculums** | `/admin/courses` | `src/app/admin/courses/page.tsx` | Course builder, section/lecture hierarchy, video binding, pricing setup, bulk publish. | `courses.curriculum.edit` | `PLANNED` |
| **FAQ Management** | `/admin/faq` | `src/app/admin/faq/page.tsx` | Searchable public and student FAQ article CRUD, ordering, category grouping. | `support.faq.manage` | `PLANNED` |
| **Feature Flags** | `/admin/features` | `src/app/admin/features/page.tsx` | Dynamic runtime feature toggles (maintenance mode, registration gate, payments). | `system.features.manage` | `PLANNED` |
| **System Diagnostics** | `/admin/health` | `src/app/admin/health/page.tsx` | PostgreSQL connection pool status, Docker container health, memory/disk metrics. | `system.health.view` | `PLANNED` |
| **Homepage Layout Builder** | `/admin/homepage` | `src/app/admin/homepage/page.tsx` | Drag-and-drop homepage block arranger, promotional hero banners, course collections. | `marketing.homepage.edit` | `PLANNED` |
| **Membership Tiers** | `/admin/membership-tiers` | `src/app/admin/membership-tiers/page.tsx`| 30-day tier allowance editor, Starter/Core/Plus/Elite pricing rules, allowance caps. | `commerce.tiers.manage` | `PLANNED` |
| **Promotional Offers** | `/admin/offers` | `src/app/admin/offers/page.tsx` | Flash sales, coupon codes, time-limited promotional pricing discounts. | `commerce.offers.manage` | `PLANNED` |
| **Financial Ledger & Orders**| `/admin/payments` | `src/app/admin/payments/page.tsx` | Order stream, manual bank deposit receipt verification, refunds, currency settlements. | `commerce.payments.manage` | `PLANNED` |
| **Platform Team & Roles** | `/admin/platform-team` | `src/app/admin/platform-team/page.tsx` | Staff invitations, team assignments, custom role builder, staff account lifecycle. | `staff.roster.manage` | `PLANNED` |
| **Student Progress Audit** | `/admin/progress` | `src/app/admin/progress/page.tsx` | One-way completion audit, student study times, lecture drop-off rates. | `students.progress.view` | `PLANNED` |
| **Rewards & Referrals** | `/admin/rewards` | `src/app/admin/rewards/page.tsx` | Referral point multipliers, student rewards ledger, fraud mitigation controls. | `marketing.rewards.manage` | `PLANNED` |
| **Platform Settings** | `/admin/settings` | `src/app/admin/settings/page.tsx` | Watermark text/opacity settings, session concurrency caps, Bunny CDN library ID. | `system.settings.manage` | `PLANNED` |
| **Support Desk & Tickets** | `/admin/support` | `src/app/admin/support/page.tsx` | Support ticket queue, SLA response timers, student communications, confidential notes. | `support.tickets.manage` | `PLANNED` |
| **Career Tracks** | `/admin/tracks` | `src/app/admin/tracks/page.tsx` | Specialized career learning tracks, course prerequisite chains, track certificates. | `courses.tracks.edit` | `PLANNED` |
| **Trial Application Reviews**| `/admin/trial-reviews` | `src/app/admin/trial-reviews/page.tsx` | Student admission review queue, applicant verification, structured reason logging. | `students.admissions.review` | `PLANNED` |
| **User Directory & 360** | `/admin/users` & `[id]` | `src/app/admin/users/page.tsx` | Student/Staff master directory, 360 profile drawer, session revocation, Danger Zone delete.| `users.directory.view` | `PLANNED` |

---

## 3. Windows Desktop Control Center Screen Inventory

### 3.1 Primary Native Views (`apps/edclipse-desktop/src/views/`)

| Desktop View Name | Component File | Core Native Workflows | Target Audience / Role | Redesign Status |
|---|---|---|---|:---:|
| **Overview & Hardware KPI** | `OverviewView.tsx` | Workstation status, GPU temperature, VRAM allocation, pending transcription count, quick actions. | All Workstation Staff | `PLANNED` |
| **Real-Time Activity Stream**| `ActivityView.tsx` | Monitored SSE event feed, live transcription status updates, session telemetry. | Technical Staff / Admin | `PLANNED` |
| **Subtitle Studio** | `SubtitleStudioView.tsx` | Audio waveform timeline, interactive WebVTT/SRT editor, segment splitting, timecode nudge. | Curriculum Creators | `PLANNED` |
| **Transcription Batch Queue** | `SubtitleQueueView.tsx` | Local Whisper transcription queue, model selection, progress bars, pause/resume/cancel. | Curriculum Creators | `PLANNED` |
| **Whisper Model Manager** | `ModelManagerView.tsx` | Model management (tiny, base, small, medium, large-v3), disk & VRAM metrics, local cache status. | Instructors / Creators | `PLANNED` |
| **Local Transcription History**| `LocalHistoryView.tsx` | Historical transcription library, subtitle export (VTT, SRT, TXT), local disk cleaning. | Instructors / Creators | `PLANNED` |
| **Video Asset Library** | `VideoLibraryView.tsx` | Workspace media browser, Bunny CDN sync status, transcode quality indicator, metadata editor. | Content Managers | `PLANNED` |
| **Course Workspace Explorer** | `CourseWorkspaceView.tsx` | Folder directory tree (`FolderTreeView.tsx`), collateral table, drag-drop organization, bulk ops. | Curriculum Creators | `PLANNED` |
| **Curriculum Editor** | `CurriculumEditorView.tsx`| Section/lecture tree organizer, video asset binding, subtitle tracks manager tab. | Curriculum Creators | `PLANNED` |
| **Smart Course Importer** | `SmartCourseImporterView.tsx`| Multi-gigabyte folder importer, auto-hierarchy detection, TUS chunked upload with auto-resume. | Curriculum Creators | `PLANNED` |
| **Native Support Desk** | `SupportDeskView.tsx` | Native customer support console, ticket triage, staff reply composer, confidential notes. | Support Staff (`support.tickets.view`) | `PLANNED` |
| **Native Payments Ledger** | `PaymentsLedgerView.tsx` | Financial order stream, masked bank account views, transaction filtering, refund dialog. | Finance Staff (`commerce.payments.view`) | `PLANNED` |
| **Bank Accounts Manager** | `BankAccountsView.tsx` | Company settlement accounts, IBAN/SWIFT config, regional currency bank mappings. | Finance Staff (`commerce.payments.manage`) | `PLANNED` |
| **Native Access Matrix** | `AccessMatrixView.tsx` | Staff directory, branch hierarchy visualizer, capability inspector drawer, remote devices. | Platform Staff (`staff.roster.view`) | `PLANNED` |
| **Security Audit Explorer** | `AuditLogExplorerView.tsx`| Forensic event explorer, actor/target filters, structured diff inspector drawer, PII masking. | Security Staff (`security.audit.view`) | `PLANNED` |
| **Hardware & CUDA Telemetry**| `HardwareStatusView.tsx` | Dedicated NVIDIA GeForce RTX 5080 GPU diagnostics, CUDA 12 core loads, memory clocks, CPU/RAM. | Technical Operators | `PLANNED` |
| **Desktop Settings** | `SettingsView.tsx` | Next.js API server endpoint, local media workspace path, watchdog intervals, theme switcher. | All Workstation Staff | `PLANNED` |
| **Platform Roadmap** | `RoadmapView.tsx` | Integrated visual roadmap and milestone tracker directly within desktop client. | All Workstation Staff | `PLANNED` |
| **About Desktop Center** | `AboutView.tsx` | App release version (v1.2.3), Tauri build hash, Python/CUDA runtime environment info, licenses. | All Workstation Staff | `PLANNED` |
| **Staff Auth & Connection** | `StaffAuthView.tsx` | Browser PKCE login delegation button, active token expiry countdown, reconnect/logout. | Unauthenticated Staff | `PLANNED` |
| **Web Admin Bridge** | `AdminPortalBridgeView.tsx` | SSO deep-link launcher with security explanation for web-only administrative consoles. | Platform Staff | `PLANNED` |

---

## 4. Modals, Drawers & Interactive Overlays

### 4.1 Web Overlays & Dialogs

| Overlay Name | Component File | Trigger Surface | Purpose & Invariants | Redesign Status |
|---|---|---|---|:---:|
| **Staff 360 Drawer** | `src/components/admin/Staff360Drawer.tsx` | Admin Users / Access Matrix | Slide-out drawer with staff profile, capability breakdown, active sessions, danger zone. | `PLANNED` |
| **Global Command Palette** | `src/components/admin/CommandPalette.tsx` | `Ctrl+K` / Header search | Quick-navigation search across all 20 admin consoles, courses, tickets, and staff accounts. | `PLANNED` |
| **Branch Ceiling Modal** | `src/components/admin/BranchCeilingModal.tsx` | Access Matrix Console | Visual capability boundary editor for administrative branches. | `PLANNED` |
| **Custom Role Builder** | `src/components/admin/CustomRoleBuilderModal.tsx` | Platform Team Console | Role creator with hierarchical capability inheritance. | `PLANNED` |
| **Team Archive Modal** | `src/components/admin/TeamArchiveModal.tsx` | Platform Team Console | Safe archival confirmation for inactive platform teams. | `PLANNED` |
| **SLA Policy Modal** | `src/components/admin/SlaPolicyModal.tsx` | Support Desk Console | SLA response and resolution threshold configuration. | `PLANNED` |
| **Bunny Bulk Import Modal** | `src/components/admin/BunnyBulkImportModal.tsx` | Course Curriculums | Direct video library ingestion from Bunny CDN library. | `PLANNED` |
| **Lecture Subtitles Modal** | `src/components/admin/LectureSubtitlesModal.tsx` | Course Curriculums | Web-based subtitle track upload and language assigner. | `PLANNED` |
| **Order Checkout Modal** | `src/components/commerce/CheckoutModal.tsx` | Course Page / Subscribe | Modal initiating wallet payment or Safepay/NOWPayments gateways. | `PLANNED` |
| **Confirmation Dialog** | `src/components/ui/ConfirmDialog.tsx` | Global Web UI | Standardized destructive action confirmation dialog. | `PLANNED` |
| **Attachment Viewer Modal**| `src/components/player/AttachmentViewerModal.tsx` | Video Player Console | In-browser PDF and document viewer for lecture materials. | `PLANNED` |
| **Floating Support Widget** | `src/components/support/FloatingSupportWidget.tsx` | Global Student Layout | Floating drawer for submitting learner support tickets. | `PLANNED` |

### 4.2 Desktop Overlays & Modals

| Overlay Name | Component File | Trigger Surface | Purpose & Invariants | Redesign Status |
|---|---|---|---|:---:|
| **Audit Event Inspector** | `AuditLogExplorerView.tsx` (Drawer) | Audit Log Explorer | Slide-out forensic drawer with before/after state diff comparison and sanitized JSON viewer. | `PLANNED` |
| **Access Profile Inspector**| `AccessMatrixView.tsx` (Drawer) | Access Matrix View | Slide-out staff capability inspector with DAG dependency chain breakdown. | `PLANNED` |
| **Payment Order Inspector** | `PaymentsLedgerView.tsx` (Drawer) | Payments Ledger View | Slide-out order drawer with masked bank snapshot and refund trigger. | `PLANNED` |
| **Video Upload Modal** | `src/components/VideoUploadModal.tsx` | Video Library View | TUS chunked upload dialog with progress bars and transcoding presets. | `PLANNED` |
| **Video Preview Modal** | `src/components/VideoPreviewModal.tsx` | Video Library / Workspace | High-resolution video previewer with subtitle preview track. | `PLANNED` |
| **Asset Inspector Modal** | `AssetInspectorModal.tsx` | Course Workspace | File metadata inspector, folder mover, and lecture linker. | `PLANNED` |
| **Create Folder Modal** | `CreateFolderModal.tsx` | Course Workspace | New folder modal with parent hierarchy picker. | `PLANNED` |
| **Move Folder Modal** | `MoveFolderModal.tsx` | Course Workspace | Folder relocation modal with circular reference prevention. | `PLANNED` |
| **Link Lecture Modal** | `LinkLectureModal.tsx` | Course Workspace | Dialog binding collateral video files to specific curriculum lectures. | `PLANNED` |
| **Standby Reconciliation** | `StandbyReconciliationModal.tsx` | Course Workspace / Importer | Resolves interrupted or unsaved standby collateral jobs. | `PLANNED` |
| **Bulk Add To Folder** | `BulkAddToFolderModal.tsx` | Course Workspace | Multi-asset folder organizer. | `PLANNED` |
| **Locked Welcome Screen** | `LockedWelcomeScreen.tsx` | Desktop App Launch | Fail-closed lock screen displayed upon session revocation or watchdog timeout. | `PLANNED` |

---

## 5. Reusable UI Components & Tokens Inventory

### 5.1 Desktop Semantic Component Primitives (`apps/edclipse-desktop/src/components/ui/`)
- `Badge.tsx`: Semantic variants (`default`, `neutral`, `brand`, `success`, `warning`, `danger`, `info`).
- `Button.tsx`: Sizes (`xs`, `sm`, `md`, `lg`), variants (`primary`, `secondary`, `outline`, `ghost`, `danger`), tactile active scale.
- `Card.tsx`: Bordered surface container with header/content/footer slots.
- `EmptyState.tsx`: Icon + heading + description + CTA button empty state pattern.
- `Input.tsx`: Form input with focus rings, prefix/suffix icons, error states.
- `Modal.tsx`: Accessible dialog backdrop, title, close trigger, esc-key listener.
- `PermissionDeniedState.tsx`: Unified RBAC 4.0 fail-closed permission denied banner.
- `PlaceholderView.tsx`: Future milestone placeholder with required capability display.
- `SearchInput.tsx`: 300ms debounced search field with clear button.
- `Select.tsx`: Dropdown select component with keyboard navigation.
- `Skeleton.tsx`: Content placeholder skeleton loader with shimmer effect.

### 5.2 Web Component Primitives (`src/components/ui/`)
- `Button.tsx`: Web button primitive (currently uses hardcoded zinc classes).
- `Modal.tsx`: Web dialog modal.
- `ProgressBar.tsx`: Course progress bar.
- `Skeleton.tsx`: Web skeleton loader.
- `Toast.tsx`: Notification toast banner.
- `ConfirmDialog.tsx`: Action confirmation dialog.

---

## 6. Redesign Governance Invariants

1. **Contract Invariant**: No screen redesign may alter or omit any field expected by `@edclipse/contracts` or backend API endpoints.
2. **Permission Invariant**: Administrative buttons, tabs, and drawers must retain their exact `requireStaffCapability40` and RBAC 4.0 capability checks (`security.audit.view`, `staff.designer.view`, `commerce.payments.manage`, etc.).
3. **Workflow Invariant**: Complex multi-step operations (e.g. Smart Course Importer folder detection & TUS chunked upload; Audit Explorer forensic state diffs; 2FA step-up verification) must remain functionally identical.
4. **Token Reuse Invariant**: Prefer promoting the desktop application's semantic CSS variable tokens (`--bg-surface`, `--text-primary`, `--border-base`, `--brand-primary`) to the website rather than creating redundant token systems.
