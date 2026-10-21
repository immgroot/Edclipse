# Edclipse Design Decision Log

**Document Type:** Permanent Chronological Ledger of Design & Interaction Decisions  
**Status:** `DRAFT — AWAITING FOUNDER APPROVAL (EXPLORATION PHASE)`  
**Phase:** 2.8 — Universal Platform UI/UX Redesign & Design System Architecture  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  

---

> [!IMPORTANT]
> **GOVERNANCE INVARIANT UNDER RULE 18:**
> Under Invariant Rule 18, all visual tokens, interaction patterns, component guidelines, and theme rules are strictly governed. No engineering pair or autonomous workflow may introduce unapproved colors, custom fonts, unauthorized animation libraries, or divergent component styles without an explicit entry in this permanent ledger signed off by the founder.

---

## 1. Confirmed Design Decisions Ledger

### `DEC-013`: Universal Platform UI/UX Redesign & Design System Architecture
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER DECISION)`**
- **Decision:** A complete, unified visual and interaction redesign of BOTH the Edclipse website and the Windows Desktop Control Center is approved as the next major development priority following Phase 2.7 merge.
- **Key Invariants:**
  1. One cohesive brand identity across all web and desktop surfaces.
  2. Full Light Mode, Dark Mode, and System theme support with robust preference persistence.
  3. 100% preservation of all existing features, RBAC capabilities, administrative workflows, security invariants, and backend contracts.
  4. Five canonical design documents (`EDCLIPSE_DESIGN_SYSTEM.md`, `EDCLIPSE_THEME_SPECIFICATION.md`, `EDCLIPSE_UI_UX_GUIDELINES.md`, `EDCLIPSE_SCREEN_INVENTORY.md`, `EDCLIPSE_DESIGN_DECISION_LOG.md`).
- **Supersedes:** Fragmented, ad-hoc view styling and desktop dark-only constraint (`DEC-HIST-014`).

---

### `DEC-014`: Iterative Visual Exploration (Obsidian & Amethyst) — [SUPERSEDED]
- **Date:** October 20, 2026
- **Status:** **`SUPERSEDED & REJECTED (FOUNDER DECISION)`** (Superseded by `DEC-016` & `DEC-017`)
- **Historical Context:** Initial exploration proposed an iterative evolution of the legacy dark theme.
- **Outcome:** Explicitly rejected by the founder as being too similar to the old interface rather than a genuine visual reinvention.
- **Refinements & Integrations:**
  1. Borrow **Direction 2 (Nordic Precision)** operational density, clear tabular layouts, and compact information hierarchy for staff/admin consoles and desktop views.
  2. Borrow **Direction 3 (Editorial Alabaster)** comfortable long-form reading typography, balanced line lengths, and low-distraction learning layouts for course pages, lecture notes, and transcripts.
  3. Maintain **ONE cohesive Edclipse brand and design token system** across storefront, student learning, web admin, and Windows desktop.
- **Provisional Palette:**
  - Dark Mode: Canvas `#09090b`, Card `#18181b`, Accent `#8b5cf6` (Royal Amethyst).
  - Light Mode: Canvas `#fafafa`, Surface `#ffffff`, Accent `#7c3aed` (Vivid Violet).

---

### `DEC-015`: Mandatory Motion, Microinteractions & Interaction Polish Scope
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER DIRECTIVE)`** (Approved design scope; prototypes subject to founder review)
- **Decision:** Motion is confirmed as a first-class, mandatory scope within the shared web/desktop design system, not decorative work added later.
- **Mandated Standards:**
  1. Restrained durations: 80–120ms instant, 120–180ms hover/focus, 140–200ms dropdowns/popovers, 200–300ms modals/drawers.
  2. Tactile button physics (`transform: translateY(1px)` on `:active`, 2px offset focus ring on `:focus-visible`).
  3. Zero layout shifts, no animated distractions during video study.
  4. Full `prefers-reduced-motion` compliance.
  5. Use CSS transitions and transforms first; no unapproved heavyweight animation libraries.

---

### `DEC-016`: Official Rejection of Iterative Visual Foundation
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER DIRECTIVE)`**
- **Decision:** The initial Phase 2.8 Obsidian & Amethyst prototype is **NOT APPROVED** as Edclipse's visual identity.
- **Founder Rationale:** The design direction was an iterative tweak resembling the legacy interface rather than a complete visual reinvention. The platform requires a commercial-grade, modern, immersive identity inspired by premier content-first platforms (such as the friction-free discovery and media presentation of `reanime.to/home`) reinterpreted for sovereign engineering.
- **Preserved Assets:** Under Rule 18, technical tokens, zero-FOUC bootstrap logic, WCAG 2.2 AA contrast formulas, and keyboard accessibility research are preserved; the visual styling is discarded.

---

### `DEC-017`: Complete Visual Reinvention Mandate — Three Distinct Directions
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER DIRECTIVE)`** (Exploration baseline; founder selection pending)
- **Decision:** Engineering will produce **three genuinely different visual directions** developed from first principles:
  1. **Direction A — "Cinematic Aurora / Luminary Void" (Content-First Immersive Streaming):**
     - Deep pitch-black canvas (`#050508`), neon cyan-cobalt (`#00f0ff` / `#3b82f6`) and prismatic emerald accents (`#10b981`).
     - Cinematic spotlight hero banner, horizontal scrolling discovery shelves with ranked masteries (`#01`, `#02`, `#03`), poster-card aspect ratios with hover expansion popovers, floating glassmorphic navigation rails.
     - Light Mode: Solar Aurora (`#f8fafc` canvas, pure white floating cards, electric indigo-cyan strokes).
  2. **Direction B — "Architectural Swiss / Neomorphic Studio" (Minimalist Precision Engineering):**
     - Cold industrial graphite (`#0b0d10`), razor-sharp technical grid layouts, safety orange/vermillion (`#ff4b26`) and electric chartreuse (`#d4ff00`) engineering accents, 1px technical rule-lines (`#242b35`), monospace technical chips.
     - Split-screen asymmetric hero with live terminal code feeds, maximum data throughput for staff/admin and desktop workstations.
     - Light Mode: Bauhaus Drafting Table (`#f4f4f0` warm stone, jet-black rule-lines `#18181b`, international orange accents).
  3. **Direction C — "Editorial Kyoto / Midnight Monolith" (Prestige Humanist Academy):**
     - Midnight obsidian-indigo (`#090a0f`), burnished gold and antique bronze accents (`#d4af37`), high-contrast transitional serif headlines (*Playfair* / *Cormorant* / *Newsreader*), expansive whitespace, horizontal cloth-bound book-spine syllabus discovery.
     - Calm, zero-fatigue multi-hour reading environment for lecture notes and transcripts.
     - Light Mode: Japanese Washi Parchment (`#faf8f5` canvas, deep sumi ink `#161412`, burnished gold completion seals).
- **Cross-Surface Harmony:**
  - Student Platform: Immersive, content-first, welcoming, and visually rich.
  - Web Admin: Professional, structured, efficient, with high data density.
  - Desktop Control Center: Native-feeling, precise, productivity-focused (RTX 5080 CUDA, audio waveforms, audit ledger).
- **Reference:** `brain/EDCLIPSE_PHASE_2_8_FOUNDER_DESIGN_DIRECTIVE.md`.

---

### `DEC-018`: Direction D — "The Sovereign Studio" Adaptive Synthesis Exploration
- **Date:** October 20, 2026
- **Status:** **`SUPERSEDED & REJECTED FOR PRODUCTION (FOUNDER DECISION)`** (Superseded by `DEC-019`)
- **Decision:** Authorized the visual prototype exploration of **Direction D — The Sovereign Studio**, an adaptive synthesis combining:
  1. **From Direction A (Cinematic Aurora & Reanime UX)**: Immersive, content-first storefront browsing, cinematic featured-course billboard hero, horizontal scrolling shelves with ranked numerals (`#01`–`#05`), and zero-click hover preview popovers.
  2. **From Direction B (Architectural Swiss)**: Compact 32px high-density tables, sticky headers, monospaced metadata, and quick-action drawers for Web Admin and Desktop Workstation surfaces.
  3. **From Direction C (Editorial Kyoto)**: Transitional serif typography (*Newsreader*), generous reading margins, and zero-fatigue lecture monographs for multi-hour deep study.
- **Broad Domain Scope:** Expanded beyond low-level security to serve a premier general educational academy across AI & Machine Learning, Systems, Product Design & UX, Cloud DevOps, and Quantitative Finance.
- **Thumbnail Architecture Evaluation:** Implemented interactive support for both 3:4 portrait posters (recommended for discovery shelves) and 16:9 landscape thumbnails (recommended for catalog search and library progress).
- **Deliverables:** Standalone interactive prototype (`prototypes/sovereign-studio/index.html`) and 18 high-resolution screenshots.
- **Governance:** Zero production code modified; pending explicit founder review.

---

### `DEC-019`: Return to Existing Edclipse Visual Baseline & Complete UI/UX Quality Refinement
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER DIRECTIVE)`**
- **Decision:** Following founder review of the four experimental design directions (Direction A Cinematic Aurora, Direction B Architectural Swiss, Direction C Editorial Kyoto, and Direction D Sovereign Studio), the founder has decided **NOT to proceed with any of these experimental redesign directions**. The platform is returning to and preserving the existing Edclipse visual identity, color palette, page structures, and navigation patterns.
- **Strategic Mission:** "The same Edclipse, executed much better" — complete UI/UX refinement to make the existing interface significantly cleaner, more modern, polished, consistent, accessible, and professional.
- **Non-Negotiable Invariants:**
  1. **Preserve Existing Visual Identity:** Maintain current zinc/slate canvas (`#09090b` / `#121216`) and violet/purple accent palette (`#8b5cf6` / `#7c3aed`). Do not introduce divergent third-party themes.
  2. **Preserve Existing Page Structures:** Maintain recognizable page layouts and navigation patterns across storefront, course catalog, student hub, and admin consoles. Do not replace storefront with streaming-style shelves.
  3. **Preserve 100% Functionality & Security Invariants:** All backend contracts, RBAC 4.0 enforcement, 1-credit course redemptions, 30-day membership periods, regional pricing (USD/PKR/INR), wallet balances, Bunny video DRM, and the 4 physical release gates remain unmutated.
  4. **Component System Modernization:** Centralize button styles into a shared `<Button />` primitive in `src/components/ui/` to eliminate fragmentation across pages.
  5. **Logo & Brand Modernization:** Refine the existing celestial eclipse mark into 2–3 perfected geometric concepts with Dark/Light mode support and native Windows desktop asset parity (resolving the desktop sidebar placeholder disparity).
  6. **Strict Execution Boundary:** Audit, research, visual proposal, and documentation only. Absolutely zero production code modification (`src/`, `apps/`, `prisma/`) until explicit founder approval.
- **Supersedes:** Direction D production rollout exploration (`DEC-018`); prototypes remain safely archived in `prototypes/` for historical reference under Rule 18.
- **Governing Proposal:** `brain/EDCLIPSE_EXISTING_DESIGN_REFINEMENT_PROPOSAL.md`.

---

### `DEC-020`: Founder Guidance & Preliminary Design Preferences for Phase 2.8 Refinement
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER GUIDANCE)`**
- **Decision:** Following founder review of the Phase 2.8 UI/UX refinement audit, the founder confirmed the overall direction of preserving the existing Edclipse visual identity and established key preliminary design preferences:
  1. **Logo Modernization:** Concept 1 (*Precision Corona*) is the preferred candidate. Actual visual previews delivered across web headers, favicons, taskbar, and desktop branding in Dark and Light modes. Production asset generation gated behind final approval.
  2. **Button Corner Radii:** Confirmed **12px (`rounded-xl`)** for standard buttons and **8px (`rounded-lg`)** for compact controls. Mandatory tactile active scale (`active:scale-[0.98]`), explicit `:focus-visible` rings, and animated `Loader2` submission states.
  3. **Homepage Shelf Limits:** Confirmed **maximum of 8 courses per section** on desktop arranged in a responsive 4×2 grid with a prominent "View All" link, eliminating endless vertical course lists.
  4. **Admin Data Tables:** Confirmed **compact 36–40px rows** where practical, preserving scanning speed, monospace identifiers, and WCAG accessibility.
  5. **Implementation Staging:** Confirmed the 4-batch execution strategy. Batch 1 implementation plan delivered; production code modification strictly gated behind founder sign-off under Rule 18.
- **Governing Documents:** `brain/EDCLIPSE_VISUAL_COMPARISONS_AND_LOGO_PREVIEWS.md` and `brain/EDCLIPSE_BATCH_1_IMPLEMENTATION_PLAN.md`.

---

### `DEC-021`: UI/UX Design Consultation & Three Refinement Directions Framework
- **Date:** October 20, 2026
- **Status:** **`RESOLVED (DIRECTION B SELECTED AS PREFERRED FOUNDATION)`**
- **Decision:** In response to founder guidance, engineering executed a comprehensive UI/UX design consultation comparing three co-designed directions:
  1. Direction A (Clean Architectural Slate)
  2. Direction B (Sovereign Amethyst)
  3. Direction C (Electric Eclipse)
- **Outcome:** The founder selected **Direction B — Sovereign Amethyst** as the preferred visual foundation for Edclipse due to its warmer light theme, cleaner cards, professional appearance, and overall balance. A final visual refinement pass was requested before locking the design system.
- **Governing Document:** `brain/EDCLIPSE_THREE_REFINEMENT_DIRECTIONS_CONSULTATION.md`.

---

### `DEC-022`: Sovereign Amethyst Final Visual Refinement & Master Design System Baseline
- **Date:** October 20, 2026
- **Status:** **`RESOLVED (FOUNDER BASELINE APPROVED)`**
- **Decision:** In accordance with founder guidance on Direction B, engineering completed the focused visual refinement pass, delivered 14 high-resolution Playwright dual-theme previews, and established the Sovereign Amethyst token standard.
- **Outcome:** Sovereign Amethyst design tokens confirmed as platform foundation. The founder directed selection of a definitive new brand identity mark (Horizon E) under `DEC-023`.
- **Governing Document:** `brain/EDCLIPSE_SOVEREIGN_AMETHYST_MASTER_SPECIFICATION.md`.

---

### `DEC-023`: Official Horizon E Brand Identity Implementation
- **Date:** October 20, 2026
- **Status:** **`APPROVED BY FOUNDER (OFFICIAL BRAND IDENTITY) — PRE-MERGE VERIFICATION COMPLETE (READY FOR PR TARGETING MAIN; RULE 18 HOLD)`**
- **Decision:** The founder officially reviewed and approved **Concept 2 — Horizon E (Refined)** as the permanent Edclipse brand identity across web and desktop platforms.
- **Key Tenets & Execution:**
  1. **Supersession with Historical Continuity:** Horizon E officially supersedes all previous logo candidates (*Precision Corona*, *Sovereign Eclipse*, *Eclipse Monolith*). Previous iterations are preserved in historical logs.
  2. **Sovereign Amethyst UI/UX Invariance:** The Sovereign Amethyst UI/UX color system, 12px button treatments, and cashmere alabaster surfaces remain completely intact. Only brand identity assets are updated.
  3. **Three-Theme Compatibility & Anti-FOUC Architecture:**
     - **Light Mode (`#f9f8f6`):** Rich purple E symbol (`#733ffa` &rarr; `#450fc8`), dark wordmark (`#1c1917`), 9.2:1 AAA contrast, no washed-out outlines.
     - **Dark Mode (`#09090d`):** Violet/lavender E symbol (`#c084fc` &rarr; `#6d28d9`), luminous specular ridge highlight (7.5:1 AAA), pure white wordmark (19.9:1 AAA), zero excessive neon glare.
     - **System Mode:** Automatically tracks OS appearance via `prefers-color-scheme`, while respecting explicit user overrides stored in `localStorage`.
     - **Unified Resolution Policy & Pre-Paint Script Parity:** Canonical helper functions `parseTheme(val)`, `resolveEffectiveTheme(theme, osIsDark)`, and `applyThemeToDOM(isDark)` exported from `ThemeProvider.tsx`. The inline pre-paint `<script>` in `<head>` in `src/app/layout.tsx` was synchronized to execute identical logic, eliminating dark flashes and hydration discrepancies across all 14 input combinations.
     - **System-Mode Listener Isolation on Mount:** React state initialized synchronously via lazy `useState(() => ...)` on the client. When an explicit `"dark"` or `"light"` preference is stored, the System-mode media query listener is NOT attached on mount, eliminating any temporary theme reversal or race condition.
     - **Storage Event Resiliency:** Cross-tab synchronization safely normalizes cleared (`null` from `removeItem`) and invalid/corrupted storage values to `"system"` and cleanly resolves to the active OS theme.
     - **Root Body Theme-Aware Styling:** Replaced conflicting static dark body classes with `bg-[#f9f8f6] text-stone-900 dark:bg-[#09090d] dark:text-zinc-100`, preserving Sovereign Amethyst canvas tokens. Added `@media (prefers-reduced-motion: reduce)` zero-duration overrides in `globals.css`.
  4. **Master Vector Suite:** 10 pure-vector SVG assets generated with zero embedded bitmaps:
     - Standalone Symbol (`dark`, `light`, `mono-black`, `mono-white`)
     - Horizontal Lockup (`dark`, `light`)
     - Stacked Lockup (`dark`, `light`)
     - App Icon Squircle (`dark`, `light`)
  5. **Complete Raster & Multi-Resolution ICO Generation:**
     - Web: 16×16, 32×32, 48×48 favicons; multi-res `favicon.ico`; 180×180 Apple touch icon; 192×192 & 512×512 PWA icons; 512×512 maskable icon; 1200×630 Open Graph card; `site.webmanifest`.
     - Windows Desktop: `apps/edclipse-desktop/src-tauri/icons/` updated across `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png`, and `icon.ico`.
  6. **Centralized Brand Architecture & In-App Application:**
     - Reusable `<EdclipseLogo />` (Web) and `<DesktopLogo />` (Desktop) supporting `symbol`, `horizontal`, `stacked`, `light`, `dark`, and `auto`.
     - Migrated all production usages: Navbar, Login, Register, Account Status, MFA Setup, Footer, SessionMonitor, AdminNav.
     - Mounted `<ThemeToggle size="sm" />` in Navbar (Desktop & Mobile), AdminNav (Desktop & Mobile), and Footer.
  7. **Desktop Sidebar Parity:** Replaced legacy amber sparkles placeholder in `apps/edclipse-desktop/src/components/Sidebar.tsx` and `AboutView.tsx` with official `DesktopSymbol`.
  8. **Multi-Tier Contrast Audit (WCAG 2.1 AA/AAA Compliant):**
     - Logo Mark & Wordmark: **7.5:1 (Dark Ridge AAA)** / **9.2:1 (Light Symbol AAA)** / **19.9:1 (Dark Wordmark AAA)** / **16.5:1 (Light Wordmark AAA)**
     - Body & Heading Typography: **18.1:1 (Dark AAA)** / **17.1:1 (Light AAA)**
     - Interactive Controls & Badges: **5.7:1 (Primary CTA Button AA)** / **7.8:1 (Dark Nav Links AA)** / **7.2:1 (Light Nav Links AAA)**
     - Placeholder Text (WCAG 2.1 SC 1.4.3 Level AA Text Contrast): Corrected previous misclassification; placeholder text is textual content and must satisfy SC 1.4.3 (>= 4.5:1). Styled `html.light input::placeholder, html.light textarea::placeholder` with `#64748b` (Slate 500), achieving **4.76:1** on `#ffffff` input canvas and **4.55:1** on `#f8fafc` surface canvas.
  9. **Windows Native Installer Gate:** Native NSIS installer build & Windows Shell taskbar pinning recorded as **PENDING native binary installer packaging** per founder instruction.
  10. **Zero Regressions & Rigorous Verification Battery:**
      - Theme Unit Verification Suite (`tests/test_theme_initialization_and_persistence.ts`): 25/25 assertions passing (100% green).
      - Real Playwright E2E Browser Suite (`tests/test_theme_playwright_e2e.ts`): 21/21 assertions passing on live Chromium instance covering first paint, hydration fidelity (0 errors), disagreement matrix, reload persistence, cross-tab synchronization, and live OS theme switching.
      - Next.js production build (`npm run build`): 39/39 pages prerendered (Exit 0).
      - Desktop Vite production build: 2017 modules transformed, built in 2.12s (Exit 0).
      - Desktop Vitest Suite: 14/14 test files passed, 144/144 tests passed.
      - Focused Security Suite: 46/46 security test assertions passing; zero modifications to auth, RBAC, payments, database, or API contracts.
      - Web & Desktop TypeScript (`tsc --noEmit`): 0 errors.
- **Governing Branch:** `feat/brand-horizon-e-implementation`.
- **Governing Document:** `brain/EDCLIPSE_HORIZON_E_BRAND_SPECIFICATION.md`.

---

---

### `DEC-024`: Sovereign Amethyst Shared UI Foundation (Phase 2.8 Batch 1)
- **Date:** October 20, 2026
- **Status:** **`IMPLEMENTED & VERIFIED (BRANCH: feat/ui-phase-2-8-batch-1-sovereign-amethyst; RULE 18 HOLD)`**
- **Decision:** Implemented Phase 2.8 Batch 1 Sovereign Amethyst shared UI primitives and foundational tokens across web and desktop without modifying backend or business logic.
- **Key Tenets & Execution:**
  1. **Horizon E Brand Invariance:** The approved Concept 2 — Horizon E (Refined) brand identity merged in PR #30 remains 100% untouched.
  2. **Centralized Reusable Web Primitives (`src/components/ui/`):**
     - `Button`: Primary (dimensional specular highlight `border-t border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_rgba(124,58,237,0.28)]`, active tactile micro-press `active:scale-[0.98]`), Secondary, Outline, Ghost, Destructive/Danger, Link. Sizes: `sm` (32px, 8px radius), `md` (40px, 12px radius), `lg` (48px, 12px radius), `icon`, `icon-sm`. Supports `isLoading` spinner, `leftIcon`, `rightIcon`, focus rings, `forwardRef`.
     - `Badge`: Variants: `brand`, `success`, `warning`, `error`/`danger`, `info`, `neutral`; Membership tiers: `starter`, `core`, `plus`, `elite`. Compact 8px radius (`rounded-lg`), optional status dot indicator.
     - `Input`: Label, helperText, error, success, leftIcon, rightIcon (interactive toggle support), sizes `md` (40px) and `lg` (48px), 12px radius (`rounded-xl`), WCAG AA placeholder contrast (`#64748b` on light canvas).
     - `Textarea`: Multi-line text input with label, error, helperText, 12px radius, theme-aware focus states.
     - `Select`: Dropdown with custom `ChevronDown`, label, error, helperText, 12px radius.
     - `SearchInput`: Search icon, clear button ("X"), shortcut badge (`Ctrl+K`), 12px radius.
     - `Checkbox` & `Radio`: Accessible custom controls with `peer sr-only` and `focus-visible:ring-2 focus-visible:ring-violet-500`.
     - `Card`: Content card with variants `default`, `interactive` (`hover:border-violet-500/40 hover:shadow-md`), `elevated`. Subcomponents: `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`. 16px radius (`rounded-2xl`).
     - `CourseCardBase`: Reusable course card foundation with 16:9 thumbnail frame (`aspect-video`), anchored category/membership badges, title, instructor, rating, duration, price, and CTA action slot.
     - `Tabs`: Accessible navigation tabs with active indicator and touch targets &ge; 40px (`h-10`).
     - `EmptyState`: Reusable empty state surface with icon container, title, description, and primary CTA slot.
     - `index.ts`: Unified barrel export for `@/components/ui`.
  3. **Desktop Token & Component Harmonization (`apps/edclipse-desktop/`):**
     - Aligned `apps/edclipse-desktop/src/index.css` CSS variables with Sovereign Amethyst exact values (`#f9f8f6`, `#ffffff`, `#f2efe9`, `#e7e5e4`, `#09090d`, `#12121a`, `#181824`, `#2d2b42`).
     - Harmonized desktop `Button.tsx` (primary specular highlight, 8px compact / 12px standard radii, destructive alias, link variant, `forwardRef`).
     - Harmonized desktop `Badge.tsx` (8px compact radius, membership tiers, dot indicator).
     - Harmonized desktop `Input.tsx` (forwardRef, interactive rightIcon support, ARIA attributes).
     - Harmonized desktop `Card.tsx` (interactive variant, compound exports, header props title fix).
     - Harmonized desktop `SearchInput.tsx` and `Select.tsx` (forwardRef).
  4. **Controlled Integration on Representative Screens:**
     - Public Website: `src/app/login/page.tsx` adopting `Button` and `Input` with password reveal toggle and MFA submit.
     - Student Platform: `src/app/notes/page.tsx` adopting `Button`, `Badge`, `Card`, and `EmptyState`.
     - Admin Console: `src/components/admin/AdminNav.tsx` adopting `Button` and `Badge`.
     - Companion Desktop: `apps/edclipse-desktop/src/views/AboutView.tsx` adopting `Button`, `Badge`, and `Card`.
  5. **Visual Verification Studio & Playwright Proofs:**
     - Created review studio `prototypes/phase-2-8-batch-1/index.html` showcasing all primitives in Light and Dark modes.
     - Captured 8 high-resolution proofs in `prototypes/phase-2-8-batch-1/screenshots/` and `brain/screenshots/` covering Desktop (1440px) full page dark/light, Mobile (375px) dark/light, and component closeups.
  6. **Zero-Regression Verification:**
     - Web & Desktop TypeScript: 0 errors.
     - Desktop Vitest Suite: 14/14 test files, 144/144 tests passing (100% green).
     - Theme Unit Suite: 25/25 passing.
     - Real Playwright E2E Suite: 26/26 passing on live Next.js Chromium instance.
     - Focused Backend Security: 46/46 passing; zero backend, auth, payment, or RBAC alterations.
     - Desktop Production Build: Vite production build succeeded in 2.06s.
     - Web Production Build: Next.js production build succeeded with all 39 static and dynamic routes.
- **Governing Branch:** `feat/ui-phase-2-8-batch-1-sovereign-amethyst`.
- **Governing Rule 18 Hold:** Stopped for founder approval. No merge to main, no VPS deployment, no desktop installer publishing.

### `DEC-024.1`: Sovereign Amethyst Shared UI Foundation — Founder Review Refinements & PR #31 CodeRabbit Remediation
- **Date:** October 20, 2026
- **Status:** **`COMPLETED, VERIFIED & REMEDIATED (BRANCH: feat/ui-phase-2-8-batch-1-sovereign-amethyst; PR #31 TARGETING main; RULE 18 HOLD)`**
- **Decision:** Successfully resolved all 19 founder visual, architectural, accessibility, and real-screen verification items, plus two pre-PR architectural hardenings, and all 10 reported CodeRabbit PR #31 review findings:
  1. **Compound Tabs & TabPanel DOM ID Synchronization:**
     - Created `TabsContainer` and `TabsContext` allowing parent container to share a single stable `useId()` prefix and `activeId` across `<Tabs>` and all child `<TabPanel>` components.
     - Standalone usage also supported with matching `idPrefix`.
     - `Tabs` tab button renders `id={`${prefix}-tab-${tab.id}`}` and `aria-controls={`${prefix}-panel-${tab.id}`}`.
     - `TabPanel` renders `id={`${prefix}-panel-${tabId}`}` and `aria-labelledby={`${prefix}-tab-${tabId}`}`.
     - Added rendered-component DOM test in `tests/test_batch_1_refinements.ts` asserting exact bidirectional ID pairing across all rendered tab and panel elements in the DOM.
  2. **CourseCardBase Thumbnail Interaction & Canonical Brand Artwork:**
     - Audited thumbnail interaction: removed `tabIndex={-1}` and `aria-hidden="true"` from thumbnail link/button.
     - Added `aria-label={`View course: ${title}`}` and visible focus ring (`focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-inset`).
     - Kept title link and bottom action slot (`relative z-10`) completely independent without nesting interactives.
     - Replaced custom approximation SVG with canonical `<HorizonESymbol size={42} theme="auto" />` imported from `@/components/brand/EdclipseLogo`, strictly enforcing brand vector consistency.
  3. **Visual & Styling Refinements:**
     - Primary button luminosity softened in light mode to rich imperial amethyst (`bg-violet-700 hover:bg-violet-800`), achieving 7.10:1 WCAG AA text contrast.
     - Disabled button legibility balanced across both themes (`bg-stone-200 text-stone-500` / `bg-zinc-800/70 text-zinc-500`), achieving &ge; 3.0:1 contrast without washed-out text or active glow.
     - Secondary and outline borders upgraded to solid `border-stone-300` (hover `border-stone-400`).
     - Metadata and tiny labels elevated to `text-stone-600` (7.30:1 contrast) and `text-zinc-400` (7.76:1 contrast).
     - Sticky header screenshot stitch artifact resolved via relative positioning during capture.
  4. **Form Primitives & Accessibility Standards:**
     - `Input`, `Textarea`, `Select`, `SearchInput`, `Checkbox`, `Radio` implement React 19 `useId()` for reliable `htmlFor`/`id` linkage, `aria-invalid="true"`, `aria-describedby`, and error `role="alert"`.
     - SearchInput clear button accessibility: dedicated button element with `aria-label="Clear search"`, keyboard `Enter`/`Space` handlers, and disabled state blocking.
     - 320px responsiveness verified without horizontal scrolling or text clipping.
  5. **CodeRabbit PR #31 Remediation & Quality Polish:**
     - **Finding 1 (Desktop Clipboard Async & Lifecycle):** Made `handleCopySpec` async with `await navigator.clipboard.writeText(spec)`. Wrapped in try/catch to display success only upon fulfilled promise; cleaned up copy timeout ref upon component unmount in `AboutView.tsx`.
     - **Finding 2 (Checkbox Controlled/Uncontrolled State):** Added `internalChecked` via `useState(Boolean(defaultChecked))` to keep visual representation, native input events, and form data synchronized in both modes.
     - **Finding 3 (Radio Controlled/Uncontrolled State):** Added `internalChecked` via `useState(Boolean(defaultChecked))` and CSS `peer-checked:scale-100` for synchronized state tracking.
     - **Finding 4 (CourseCardBase Dynamic SVG Pattern ID):** Generated instance-specific pattern ID `card-grid-${cardInstanceId.replace(/:/g, "")}` via `useId()`, preventing SVG paint server ID collisions.
     - **Finding 5 (Dedicated Badge Overlay Variants):** Added first-class `"overlay"` and `"overlay-brand"` variants to web and desktop `Badge` components, eliminating utility class conflicts on image thumbnails.
     - **Finding 6 (Non-nested Interactive Hierarchy):** Exported `getButtonClassName` from `Button.tsx`; refactored `src/app/notes/page.tsx` and `src/components/admin/AdminNav.tsx` to apply button styling directly onto semantic `<Link>` components.
     - **Finding 7 (Admin Sidebar Contrast Hardening):** Restyled staff identity on fixed dark sidebar (`bg-zinc-950`) to `text-zinc-100` (>18:1 contrast in both light and dark modes) and appearance section to dark surface tokens (`bg-zinc-900/60 border-zinc-800/60 text-zinc-400`).
     - **Finding 8 (Configurable Screenshot Artifact Path):** Parameterized `scripts/capture_batch_1_screenshots.ts` using `process.env.SCREENSHOT_ARTIFACT_DIR`, making Windows artifact copying optional and non-failing.
     - **Finding 9 (Master Roadmap Alignment):** Reconciled DEC-024.1 test counts in `brain/01_UNIFIED_MASTER_ROADMAP.md`.
     - **Finding 10 (Design Decision Log Footer):** Synchronized footer status reflecting PR #31 open targeting `main` under Rule 18 hold.
     - **Radio Group Synchronization & Edge-Case Hardening:** Resolved uncontrolled radio group synchronization issue where previously selected radios retained stale visual indicators when sibling radios in the same group were checked. Implemented group-synchronized event coordination via `radioGroupRegistry`, native DOM change listeners, and form reset synchronization. Tested with 3-radio groups across mouse click, label click, keyboard navigation, form reset, controlled mode, and disabled state blocking.
     - **Quality Polish (Tabs, SearchInput, Refinements):** Guaranteed at least one enabled tab receives `tabIndex={0}` even when activeId is disabled; unified default `"tabset"` prefix between standalone `Tabs` and `TabPanel`; hid native WebKit search cancel pseudo-element on `SearchInput` to avoid duplicate icons; restored input focus on clear click; hardened async clipboard test and whitespace-insensitive regex checks.
  6. **Automated Test Battery (100% Green):**
     - Web & Desktop TypeScript (`tsc --noEmit`): 0 errors.
     - Refinements Test Suite (`tests/test_batch_1_refinements.ts`): 109/109 assertions passing (up from 81/81).
     - Desktop Vitest Suite (`apps/edclipse-desktop/src/test/`): 15/15 files, 162/162 tests passing (up from 156/156).
     - Theme Unit Tests (`tests/test_theme_initialization_and_persistence.ts`): 25/25 passing.
     - Focused Backend Security (`tests/test_focused_security_verification_hotfix_v2.ts`): 46/46 passing.
     - Desktop Production Build: Vite production build succeeded in 1.97s.
     - Web Production Build: Next.js production build succeeded across all 39 static and dynamic routes.
- **Governing Branch:** `feat/ui-phase-2-8-batch-1-sovereign-amethyst`.
- **Governing PR:** PR #31 (`https://github.com/immgroot/Edclipse/pull/31`).
- **Governing Rule 18 Hold:** PR #31 open targeting `main`. Stopped for founder review and CI/CodeRabbit validation. No merge to main, no VPS deployment, no desktop installer publishing.

---

### `DEC-025`: Sovereign Amethyst Public Website & Course Catalog Redesign — Batch 2 Exploration, Business Policy Approvals & Full Workstream A/B Implementation
- **Date:** October 21, 2026
- **Status:** **`WORKSTREAMS A & B IMPLEMENTED & LOCALLY VERIFIED ON BRANCH feat/ui-phase-2-8-batch-2-storefront-design; RULE 18 HOLD AWAITING FOUNDER PR REVIEW`**
- **Founder Guidance & Approvals:**
  1. Direction approved. Visual layout decisions confirmed: maximum 8 courses per shelf, 4×2 desktop grid, horizontal catalog filters with mobile drawer, sticky pricing rail, accessible accordion curriculum.
  2. Founder approved all five business policies (`OPEN-DEC-01` through `OPEN-DEC-05`) implemented in Workstream B:
     - `DEC-026` (`OPEN-DEC-01`): Manual subscription renewal only for initial release; pre-expiry notifications; no silent recurring deductions.
     - `DEC-027` (`OPEN-DEC-02`): Pause Starter credit issuance while active paid membership exists; no deferred credit accumulation; deterministic resume post-expiry.
     - `DEC-028` (`OPEN-DEC-03`): Course credit redemption grants strictly **30 full days** from timestamp of redemption (`now + 30 days`), independent of membership cycle boundaries.
     - `DEC-029` (`OPEN-DEC-04`): Courses purchased directly with cash or wallet are **100% ad-free** during valid access period, even on Starter accounts.
     - `DEC-030` (`OPEN-DEC-05`): Initial membership catalog configuration confirmed: Starter (Free, 1/1), Core ($2.49 / Rs 400, 2 initial / 1 renewal), Plus ($3.99 / Rs 699, 5 initial / 3 renewal), Elite ($7.49 / Rs 1,499, 8 initial / 5 renewal). Allowances are admin-configurable; no buyer currency toggles.
- **Workstream A Storefront UI Modernization (Completed & Verified):**
  1. **Global Navigation (`src/components/Navbar.tsx`)**:
     - Upgraded to trimodal Sovereign Amethyst styling (`bg-white/90 dark:bg-[#12121a]/90 backdrop-blur-md border-b border-stone-200 dark:border-[#272732]`).
     - Added `/courses` Catalog link to `navLinks` with `Layers` icon.
     - Added unauthenticated visitor "Sign In" button linking to `/login`.
     - Modernized wallet balance pill, membership status chip, and mobile menu dropdown with high-contrast tokens.
  2. **Homepage (`src/app/page.tsx`, `DiscoveryStorefront.tsx`, `CourseCollectionSection.tsx`)**:
     - Upgraded canvas container to trimodal `bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100`.
     - Strictly enforced 8-course shelf limit (4 columns × 2 rows on desktop: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`, `limit: 8`).
     - Replaced custom cards with approved Batch 1 `CourseCardBase` primitive (16:9 thumbnail, canonical Horizon E fallback, `PriceBadge`, and `MembershipChips`).
     - Modernized Hero slide carousel, category chips, topic filter pills, and search input.
  3. **Course Catalog (`src/app/courses/page.tsx`, `CourseCatalogClient.tsx`)**:
     - Upgraded canvas container to trimodal `bg-stone-50 dark:bg-[#09090d]`.
     - Added horizontal scrolling category pills and accessible search & filter controls.
     - Implemented accessible mobile filter drawer (`#catalog-mobile-filter-drawer`) with backdrop, focus trap, `Esc` key dismissal, and body scroll lock.
     - Rendered course catalog grid in 4 desktop columns using `CourseCardBase`.
     - Enhanced empty results state and trimodal pagination controls.
  4. **Course Overview Details (`src/app/courses/[slug]/page.tsx`, `CourseOverviewClient.tsx`)**:
     - Responsive 2:1 desktop layout with sticky pricing rail (`lg:sticky lg:top-24`) and stacked mobile pricing card (`order-first lg:order-none`).
     - Added Competencies & Learning Outcomes card.
     - Upgraded Curriculum Accordion with WAI-ARIA semantics (`aria-expanded`, `aria-controls`, `role="region"`).
     - Added genuine `FREE PREVIEW` badge with playable preview links for preview lectures, and `Locked` indicator for non-preview lectures.
     - Upgraded Verified Student Reviews & Ratings section, star breakdown bars, and review form with trimodal tokens.
- **Workstream B Business Policies Implementation (Completed & Verified in 5 Independent Commits):**
  1. **Commit 1 (`6b084c2`) — `DEC-028` Course Credit Redemption Duration**:
     - Fixed expiration truncation in `src/app/api/courses/[slug]/enroll/route.ts` lines 266 and 279: set `expiresAt = now + 30 days`, independent of subscription cycle boundaries.
     - Updated `src/lib/course-access-resolver.ts` and `src/lib/auth-server.ts` so credit-redeemed courses remain valid until `enrollment.expiresAt`, preserving student access and progress after membership expiration.
     - Added `tests/test_dec_028_redemption_duration.ts` (5/5 assertions passed).
  2. **Commit 2 (`a985517`) — `DEC-027` Starter Credit Issuance Pause & Resume**:
     - Implemented `src/lib/starter-tier.ts` with `isStarterCreditPaused` and `evaluateStarterCreditIssuance`.
     - Pauses rolling Starter credit issuance during active paid subscriptions (Core, Plus, Elite).
     - Invariant: Zero deferred credits accumulate during pause.
     - Deterministic resume: post-expiry 30-day rolling cycle anchors to subscription expiration date without backlog stacking.
     - Integrated with `src/lib/subscription-resolver.ts`. Added `tests/test_dec_027_starter_credit_pause.ts` (5/5 assertions passed).
  3. **Commit 3 (`5c85ef7`) — `DEC-030` Configurable Initial & Renewal Tier Allowances**:
     - Implemented `src/lib/membership-allowances.ts` establishing baseline: Starter 1/1, Core 2/1, Plus 5/3, Elite 8/5.
     - Integrated into `src/lib/membership-purchase.ts`, `fulfillment-service-5-0.ts`, and `api/membership/tiers/route.ts`.
     - Anti-exploit: Prior tier subscription check grants renewal allowance (1/3/5) on re-subscription, preventing repeated initial bonus exploits.
     - Added `tests/test_dec_030_membership_allowances.ts` (7/7 assertions passed).
  4. **Commit 4 (`023856e`) — `DEC-026` Manual-Only Subscription Renewal**:
     - Implemented `src/lib/membership-renewal.ts` enforcing `MANUAL_RENEWAL_ONLY` platform policy; rejects automated non-interactive debits.
     - Implemented idempotent `checkAndSendPreExpiryNotification` alert dispatching in-app alert when &le; 3 days remain.
     - Integrated into `src/app/api/auth/me/route.ts` and `src/lib/membership-purchase.ts`. Added `tests/test_dec_026_manual_renewal.ts` (4/4 assertions passed).
  5. **Commit 5 (`a629746` + `4cd094a`) — `DEC-029` Server-Authoritative Ad Exemption for Paid Purchases**:
     - Updated `src/lib/video-delivery.ts` and `src/app/api/courses/[slug]/route.ts` to derive `isAdExempt: boolean` from `enrollment.enrollmentType === "PAID"`.
     - Guarantees 100% ad-free video playback on directly purchased courses during valid access window, even for Starter accounts.
     - Added `tests/test_dec_029_ad_exemption.ts` (5/5 assertions passed).
- **Verification Battery Summary**:
  - `test_dec_028_redemption_duration.ts`: 5/5 PASSED
  - `test_dec_027_starter_credit_pause.ts`: 5/5 PASSED
  - `test_dec_030_membership_allowances.ts`: 7/7 PASSED
  - `test_dec_026_manual_renewal.ts`: 4/4 PASSED
  - `test_dec_029_ad_exemption.ts`: 5/5 PASSED
  - `test_batch_2_storefront_ui.ts`: 20/20 PASSED
  - `test_batch_1_refinements.ts`: 109/109 PASSED
  - `test_theme_initialization_and_persistence.ts`: 25/25 PASSED
  - Real Playwright E2E (`test_storefront_playwright_e2e.ts`): 35/35 PASSED
  - Next.js production build (`npm run build`): 39/39 routes compiled successfully with 0 errors.
- **Governing Branch:** `feat/ui-phase-2-8-batch-2-storefront-design` (pushed to origin).
- **Governing Rule 18 Hold:** Workstreams A & B completed and held for founder PR review. Zero VPS deployment, zero installer publication, release gates remain open.

---

## 2. Open Design & Architectural Decisions

| Decision ID | Domain | Topic | Context & Current Status | Status |
|:---:|---|---|---|:---:|
| **`OPEN-DEC-09`** | Video Delivery / Security | Bunny Stream Forensic Watermarking vs Custom HLS Playback | Investigate Bunny's supported features, signed streams, fullscreen overlays, and player controls before deciding playback architecture. Neither DOM watermark nor custom player guarantees copy protection. | **`OPEN`** |
| **`OPEN-DESIGN-01`** | Typography Licensing | Web Font Hosting vs System Font Stack | Finalize whether to self-host *Cabinet Grotesk* and *Newsreader* WOFF2 files within the repository or rely on system fallback grotesque/serif fonts to minimize bundle impact. | **`OPEN`** |
| **`OPEN-DESIGN-02`** | Desktop Materials | Windows 11 Mica vs Acrylic vs Solid Canvas | Benchmark GPU power consumption of Tauri v2 Mica window backdrop on laptops vs solid `#09090b` canvas. | **`OPEN`** |

---
*Status: PHASE 2.8 BATCH 2 SOVEREIGN AMETHYST STOREFRONT & BUSINESS POLICIES FULLY IMPLEMENTED & VERIFIED ON BRANCH (DEC-025 to DEC-030). AWAITING FOUNDER PR REVIEW UNDER RULE 18 RELEASE HOLD.*
