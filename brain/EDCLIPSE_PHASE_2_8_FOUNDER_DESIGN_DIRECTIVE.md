# EDCLIPSE — Phase 2.8 Founder Design Direction & Security Carry-Forward

**Date:** 2026-10-20  
**Status:** FOUNDER DIRECTION RECORDED — visual direction preferred, final mockup approval pending  
**Applies to:** Edclipse web storefront, student learning space, web administration, and Windows Desktop Control Center  
**Governance:** Rule 17 (documentation synchronization), Rule 18 (design system governance)

## 1. Permanent project status

- Documentation PR #28: **MERGED** (`4ac1db6`).
- Phase 2.7 Security Audit Log Explorer PR #29: **MERGED** (`2efafca`).
- Post-Phase 2.7 security and architecture checkpoint: **COMPLETED** (read-only; tests reported by Antigravity).
- Phase 2.8 design exploration: **IN PROGRESS**. Screen inventory and three visual directions reported complete.
- Phase 2.8 implementation: **NOT STARTED**.
- Production deployment of Phase 2.7/2.8: **NOT AUTHORIZED**.

**Critical distinction:** The completed security checkpoint does **not** mean security is fully finished or production is release-ready. Design exploration can proceed in parallel with a tracked, separate security-hardening workstream.

## 2. Security carry-forward — do not lose these items

Preserve the finding IDs and meanings from `EDCLIPSE_POST_PHASE_2_7_SECURITY_ARCHITECTURE_CHECKPOINT.md`. The exploration document's Section 9 incorrectly reused these IDs with different meanings; reconcile this mismatch before finalizing canonical docs.

| ID | Priority | Pending action |
|---|---|---|
| SEC-01 | High | Validate advisories and patch Next.js 15.5.26 to an unaffected compatible release; test and review lockfile changes. |
| SEC-02 / TD-02 | High, pre-deployment | Verify production MFA schema, backup, and Prisma migration history before considering `prisma migrate resolve --applied "20261017_phase3a_mfa_schema"`; do not run without founder approval. |
| SEC-03 | Medium | Introduce and test a restrictive Tauri webview CSP without breaking legitimate assets or API connectivity. |
| SEC-04 | Medium | Remove web CSP `unsafe-eval` if production compatibility allows; evaluate nonce/hash approach and theme bootstrap. |
| SEC-05 | Medium | Assess and patch applicable transitive dependency advisories. |

Keep these **four physical release gates** open until executed and evidenced: Bunny interrupted TUS upload recovery; clean Windows installer cold launch; multi-account session/queue isolation; RTX 5080 extended CUDA/Faster-Whisper stress. They are not completed by automated tests. Do not deploy while applicable release gates remain unsatisfied.

## 3. Visual Reinvention Mandate & Rejection of Iterative Prototype (DEC-016 & DEC-017)

> [!WARNING]
> **FOUNDER DIRECTIVE: REJECT THE EXISTING ITERATIVE VISUAL DIRECTION (DEC-016)**
> The previous Phase 2.8 Obsidian & Amethyst prototype is **OFFICIALLY NOT APPROVED** as Edclipse's final visual identity. The entire previous design direction was an iterative tweak too similar to the legacy interface. Edclipse requires a **complete visual reinvention** from first principles, achieving commercial-grade polish, modern immersion, and distinct platform identity.

### 3.1 Design Inspiration & Benchmark
- **Inspiration Platform:** Study `https://reanime.to/home` for modern visual hierarchy, content-first presentation, horizontal scrolling discovery shelves, poster cards with hover expansion popovers, friction-free media browsing, and responsive density.
- **Translation to Edclipse:** Reinterpret these qualities for a sovereign engineering academy (not an anime site). No generic dashboard card repetition. Instead, deliver cinematic hero spotlights, categorized course shelves, live learner counters, and immersive video learning.

### 3.2 Three Genuinely Distinct Visual Directions (DEC-017)
Engineering is directed to produce **three fundamentally different visual paradigms**:

1. **Direction A — "Cinematic Aurora / Luminary Void" (Content-First Immersive Media):**
   - Deepest void canvas (`#050508`), neon cyan-cobalt (`#00f0ff` / `#3b82f6`) and prismatic emerald accents (`#10b981`), edge-to-edge cinematic hero banner, horizontal discovery shelves with bold ranking numbers (`#01`, `#02`, `#03`), poster-card aspect ratios with hover expansion popovers, floating glassmorphic navigation rails.
   - Light Mode: Solar Aurora (`#f8fafc` canvas, pure white floating cards, electric indigo-cyan strokes).

2. **Direction B — "Architectural Swiss / Neomorphic Studio" (Minimalist Precision Engineering):**
   - Cold industrial graphite (`#0b0d10`), razor-sharp technical grid layouts, safety orange/vermillion (`#ff4b26`) and electric chartreuse (`#d4ff00`) engineering accents, 1px technical rule-lines (`#242b35`), monospace technical chips.
   - Split-screen asymmetric hero with live terminal code feeds, maximum data throughput for staff/admin and desktop workstations.
   - Light Mode: Bauhaus Drafting Table (`#f4f4f0` warm stone, jet-black rule-lines `#18181b`, international orange accents).

3. **Direction C — "Editorial Kyoto / Midnight Monolith" (Prestige Humanist Academy):**
   - Midnight obsidian-indigo (`#090a0f`), burnished gold and antique bronze accents (`#d4af37`), high-contrast transitional serif headlines (*Playfair* / *Cormorant* / *Newsreader*), expansive whitespace, horizontal cloth-bound book-spine syllabus discovery.
   - Calm, zero-fatigue multi-hour reading environment for lecture notes and transcripts.
   - Light Mode: Japanese Washi Parchment (`#faf8f5` canvas, deep sumi ink `#161412`, burnished gold completion seals).

### 3.3 Distinct Experiences, One Unified Brand
- **Student Platform:** Immersive, content-first, welcoming, visually rich (cinematic spotlight, horizontal browsing, distraction-free player).
- **Web Admin:** Professional, structured, efficient, high data density, readable interactive charts, quick action drawers.
- **Windows Desktop Control Center:** Native-feeling, precise, productivity-focused (RTX 5080 CUDA, audio waveforms, audit ledger).
- All three feel related and share tokens without being visually identical copies.

## 4. Design craftsmanship standards

1. **Beautiful but purposeful:** Premium visual hierarchy, disciplined typography, precise alignment, consistent spacing, and clear interactive states. No generic rainbow gradients, bloated card stacks, gratuitous glassmorphism, or 150–200px accidental spacing gaps.
2. **Feature parity:** Preserve 100% of existing workflows, RBAC rules, contracts, business logic, entitlement checks, audit protections, and student progress.
3. **Trimodal themes:** Light / Dark / System, persisted preference, live OS updates, no theme flash where technically achievable. Verify Next.js hydration/CSP compatibility and actual supported Tauri APIs before choosing implementation details.
4. **Accessible:** Keyboard navigation, visible focus, readable typography, WCAG AA contrast at minimum, reduced-motion support, 200% zoom, responsive mobile/tablet/desktop, and clear error/empty/loading states.
5. **Reuse before rewrite:** Reuse working primitives, tokens, and interaction logic. Component-reuse percentages are estimates until measured.
6. **Screen-specific excellence:** Storefront is inviting; learning space is calm; admin console is efficient; desktop feels native and reliable.
7. **Real design proof:** Present actual high-fidelity visual mockups/prototypes in BOTH Light and Dark themes, not ASCII wireframes alone. Include realistic populated, empty, loading, and error states.
8. **Performance and safety:** Avoid layout shift, excessive assets, and heavyweight animation; preserve web and desktop security boundaries.

## 5. Required next design review deliverables

Before final visual approval, produce high-fidelity mockups for: (1) storefront/catalog, (2) student dashboard, (3) lecture video player with syllabus and notes, (4) admin dashboard with dense table, (5) security audit log explorer, (6) Windows desktop workstation. Show Light and Dark modes and responsive states as applicable. Include visual token board, component examples, accessibility/contrast measurements, typography/font licensing checks, and implementation-risk notes.

Review against actual inventory: **49 web route surfaces, 21 desktop views, 24 overlay surfaces, and 36 shared primitives** (Antigravity-reported counts; validate inventory during implementation planning).

## 6. Canonical documentation and execution boundaries

Synchronize status and decision notes across `brain/00_PROJECT_STATUS.md`, `brain/01_UNIFIED_MASTER_ROADMAP.md`, `brain/00_DEVELOPMENT_MOTION_LOG.md`, `brain/EDCLIPSE_DECISION_REGISTER.md`, `brain/EDCLIPSE_PHASE_HANDOFF.md`, `brain/13_TESTING_AND_RELEASE_STATUS.md`, and `brain/15_SECURITY_AND_TECHNICAL_DEBT_REGISTER.md` as applicable. Preserve original security finding identifiers and their meanings.

The five permanent design documents are:
- `brain/EDCLIPSE_DESIGN_SYSTEM.md`
- `brain/EDCLIPSE_THEME_SPECIFICATION.md`
- `brain/EDCLIPSE_UI_UX_GUIDELINES.md`
- `brain/EDCLIPSE_SCREEN_INVENTORY.md`
- `brain/EDCLIPSE_DESIGN_DECISION_LOG.md`

Screen inventory may be maintained now. Other design specifications may be drafted, but **do not mark final/approved or start mass UI implementation until founder reviews and approves real mockups**.

Follow **REVIEW → FIX → VERIFY → SECURITY REVIEW → DOCUMENT → COMMIT → PUSH → PR → STOP** for implementation. No production changes, deployment, migration execution, or merge without explicit founder authorization. Separate security patches from visual redesign work.

## 7. Additional deferred architecture decision

Bunny Stream forensic watermarking versus custom HLS playback is **OPEN**. Investigate Bunny's supported features and the actual behavior of signed streams, fullscreen overlays, ad insertion, and player controls before deciding. Neither a DOM watermark nor a custom player guarantees copy protection. Do not silently migrate playback architecture as part of cosmetic redesign.

## 8. Immediate next action

Have Antigravity reconcile the documentation discrepancies, create actual polished high-fidelity concept mockups, and present them for founder review. **STOP before final design lock or application UI implementation.**

## 9. Founder Addendum — Motion, Microinteractions, and Interaction Polish (2026-10-20)

**Status:** APPROVED AS A DESIGN REQUIREMENT; exact animation implementation and visual prototypes still require founder review. Motion is a first-class part of the shared web/desktop design system, not decorative work to be added later.

### Motion principles

- **Purposeful and restrained:** Motion must communicate interaction, state, hierarchy, progress, or spatial continuity. Avoid perpetual animations, bouncy interfaces, excessive parallax, unnecessary page choreography, and animated distractions while studying.
- **Clean, tactile controls:** Buttons require polished hover/press/focus, loading, disabled, success, and destructive-action states. Hover should not be the sole interaction cue; touch and keyboard states must work equally well.
- **Consistent timing and easing:** Suggested initial tokens: instant feedback 80–120ms; hover/focus and compact state changes 120–180ms; dropdowns/tooltips 140–200ms; dialogs, drawers, and larger transitions 200–300ms. Define shared easing tokens and refine with real prototypes. Never delay critical actions for animation.
- **Smooth navigation:** Active nav indicators, tabs, accordions, breadcrumbs, and sidebar collapse should transition without reflow glitches, content jumps, or lost focus. Avoid expensive full-page animation by default.
- **Beautiful overlays:** Menus, popovers, tooltips, modals, sheets, and drawers should animate entry *and* exit with subtle opacity and transform changes, correct focus management, escape behavior, and stable scroll locking.
- **Data-heavy surfaces:** Admin tables, filters, sorting, charts, toast notifications, and status changes should use restrained motion; never animate sensitive values in a way that obscures accuracy or impairs workflow.
- **Learning experience:** Video controls, progress, volume, subtitles, chapter navigation, notes, and course completion interactions should feel smooth without blocking playback or distracting from lessons. Do not replace working Bunny player behavior merely for aesthetic motion.
- **Loading and errors:** Use well-shaped skeletons, calm indeterminate progress, optimistic feedback only when safe, clear error recovery, and stable content dimensions. Avoid shimmer overload and false success indications.
- **Theme transitions:** Light/Dark/System switching should feel seamless; avoid startup flashes. Respect CSP, hydration, and native Tauri limitations; do not animate the entire document in ways that create flicker.
- **Performance:** Prefer opacity and transform where practical; avoid animating layout-affecting properties on large surfaces. Profile realistic mobile hardware and Windows desktop; avoid heavy dependencies solely for basic transitions.
- **Accessibility:** Honor `prefers-reduced-motion` and relevant Windows accessibility preferences, support full keyboard operation, maintain visible focus, and never rely on motion alone to communicate meaning. Pause/disable nonessential animation when requested.

### Required motion deliverables and gates

1. Create a **motion token and interaction specification** within `brain/EDCLIPSE_DESIGN_SYSTEM.md` and `brain/EDCLIPSE_UI_UX_GUIDELINES.md` (or a linked dedicated `brain/EDCLIPSE_MOTION_SPECIFICATION.md` if justified), with timings, easing, trigger rules, state diagrams, and reduced-motion alternatives.
2. Provide **working interactive prototypes or short recordings** for button states, navigation, dropdowns, dialogs/drawers, card interactions, loading states, theme switching, student player controls, and desktop workflows. Static mockups alone cannot validate motion.
3. Include a **component state matrix** (default, hover, focus-visible, pressed, disabled, loading, success/error as relevant) for both Light and Dark themes.
4. Verify no major layout shifts, no animation-induced focus traps, no regressions in RBAC or API actions, and no unacceptable frame drops on representative mobile/desktop hardware.
5. Use existing components and CSS transitions first; introduce a motion library only with a justified, measured need and founder-approved dependency impact.
6. **Founder approval remains required** before locking visual/motion specifications or starting broad production UI changes. Preserve Rules 17 and 18 and the separate security carry-forward.

