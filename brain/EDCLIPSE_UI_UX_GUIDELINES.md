# Edclipse UI/UX Guidelines & Component Standards

**Document Type:** Implementation Standards & Layout Architecture  
**Status:** `DRAFT — AWAITING FOUNDER APPROVAL (EXPLORATION PHASE)`  
**Phase:** 2.8 — Universal Platform UI/UX Redesign & Design System Architecture  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Foundational Decisions:** `DEC-013` (Universal Redesign), `DEC-014` (Obsidian & Amethyst Preferred Baseline)  
**Scope:** Responsive Web Surfaces (49 Routes) & Native Windows Desktop (21 Views)  

---

> [!IMPORTANT]
> **GOVERNANCE NOTICE UNDER RULE 18:**
> This document specifies the proposed layout breakpoints, navigation architecture, and component standards. **Zero production application code may be modified until the founder reviews and approves the accompanying mockups and prototypes.**

---

## 1. Responsive Viewport Breakpoints & Display Scaling

The Edclipse design system defines four standard responsive breakpoints for web surfaces and guarantees native display scaling fidelity for Windows desktop workstations:

| Breakpoint Name | Min Width | Target Devices & Scenarios | Grid Columns & Margins |
|---|---|---|---|
| **`mobile`** | 375px | Smartphones (iPhone, Android) | 4 columns, 16px gutter, 16px margins |
| **`tablet`** | 768px | iPads, Android tablets, portrait 2-in-1s | 8 columns, 20px gutter, 24px margins |
| **`desktop`** | 1024px | Laptops, MacBooks, standard monitors | 12 columns, 24px gutter, 32px margins |
| **`widescreen`** | 1440px+ | 4K displays, multi-window workstations | 12 columns, 24px gutter, max-width 1360px |

### Windows Desktop DPI Scaling Invariants
The Windows Desktop Control Center (`apps/edclipse-desktop`) must render with pixel-perfect sharpness across standard Windows 11 DPI display scaling tiers:
- **100% Scaling (96 DPI):** Default 1px hairline borders (`1px solid var(--stroke-base)`), 13px base font, 32px compact table rows.
- **125% Scaling (120 DPI):** Scaled via CSS rem units (`1rem = 16px`); text antialiased with subpixel rendering; icons use SVG vectors to prevent bitmap blur.
- **150% Scaling (144 DPI):** Standard for high-resolution 14"–16" laptop panels (2560x1440 / 2880x1800).
- **200% Scaling (192 DPI):** 4K monitors (3840x2160); hairline strokes render at exact 2 physical device pixels without fuzzy interpolation.

---

## 2. Navigation & Layout Architectures by Platform Zone

### 2.1 Public Storefront & Discovery Gateway
- **Header:** Sticky topbar with subtle backdrop blur (`backdrop-blur-md bg-[var(--surface-canvas)]/80`), 1px bottom border stroke.
- **Brand Anchor:** Monochromatic Edclipse logo with subtle Amethyst hover accent.
- **Catalog Dropdown:** Mega-menu organized by specialized career tracks (Cloud Distributed Systems, Native Desktop Architecture, Linux Security & Forensics).
- **Mobile Drawer:** Slide-out right sheet (`Sheet` primitive) with smooth 250ms slide-in animation, accessible touch targets (minimum 44x44px).

### 2.2 Student Learning Space (`/learn/[slug]/[lectureId]`)
- **Focused Video Stage:** 16:9 aspect ratio responsive Bunny Stream video container. Darkened ambient framing to minimize eye strain.
- **Dynamic Watermark:** Unobtrusive forensic student identifier (`std_XXXX`) dynamically repositioning every 45 seconds.
- **Collapsible Chapter Syllabus Rail:** 320px right-hand sidebar on desktop, collapsible to an icon rail or bottom drawer on mobile. Checkmarks for completed lectures; pulse indicator for currently active lecture.
- **Reading Tab Panel (Direction 3 Refinement):** Under-player tabbed container (Overview, Transcribed Notes, Resources, Q&A). Notes render with high-legibility serif headings, optimal 65-character line length, and warm background.

### 2.3 Web Admin Management Consoles (`/admin/*`)
- **Fixed Navigation Sidebar:** 240px persistent left sidebar, displaying active staff role and RBAC capability count.
- **Global Staff Header:** Displays user profile chip, active session timer, quick-search shortcut (`Ctrl + K`), and theme toggle.
- **Breadcrumbs:** Strict hierarchical breadcrumb navigation (e.g., `Admin / Staff Management / Access Matrix / stf_9942`).

### 2.4 Windows Desktop Control Center Workstation
- **Native Window Titlebar:** Custom Tauri framing with minimize, maximize, and close controls matching Windows 11 Fluent guidelines.
- **Collapsible Workstation Sidebar:** 220px navigation with category groupings (Workspace, Curriculum, Subtitles, Security, Devices).
- **Multi-Pane Workstations:** Split-pane layouts with adjustable splitters (e.g. Subtitle Studio waveform editor on left, cue sheet table on right).
- **System Telemetry Footer:** Real-time status bar reporting local RTX 5080 GPU memory, whisper model status, active session watchdog, and network latency.

---

## 3. High-Density Data Table Guidelines (Direction 2 Refinement)

Administrative consoles and desktop ledger views must maximize information density without sacrificing readability:

1. **Row Height:** 32px for compact mode (desktop workstation), 40px for standard mode (web admin).
2. **Horizontal Dividers:** 1px hairline stroke (`--stroke-subtle`) between rows. Zero vertical table dividers.
3. **Typography:** Column headers set in `text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]`. Cell values set in `text-sm text-[var(--text-primary)]`.
4. **Monospace Tabular Figures:** All IDs (`usr_XXX`, `txn_XXX`), timestamps, IP addresses, and currency amounts MUST use `font-mono tabular-nums`.
5. **Interactive Row States:**
   - Hover: Row background shifts to `--surface-accent-muted` with a 100ms transition.
   - Selected: Row background tinted with `--brand-primary` at 12% opacity; left border displays 2px solid amethyst stroke.
6. **Action Dropdown:** Single three-dots icon button (`GhostButton`) pinned to the trailing column, preventing table layout horizontal blowouts.

---

## 4. Error, Empty, and Loading State Standards

### 4.1 Skeleton Loaders (Zero Layout Shift)
- **Geometry Parity:** Every skeleton loader must exactly match the height, width, and border-radius of the resolved content.
- **Calm Shimmer Animation:** 1.5s linear pulse between `--surface-card` and `--surface-overlay`. Never use jarring high-contrast flashes.
- **Table Skeletons:** Render exact table header plus 5 animated placeholder rows matching the active column count.

### 4.2 Handcrafted Empty States
- When a search, filter, or data table yields zero results:
  - Display a clean 48x48px monochromatic SVG icon.
  - Heading: Direct, human explanation (e.g., *"No audit logs found for this date range"*).
  - Subtext: Helpful actionable advice (e.g., *"Try clearing your severity filter or selecting 'Last 30 Days'"*).
  - Action Button: Direct reset action (e.g., *"Reset Filters"*).

### 4.3 Fail-Closed Error States
- When an API or database query fails:
  - Display an isolated error boundary card inside the affected view without crashing the host application.
  - Clear error explanation with reference code (e.g., `ERR_AUDIT_FETCH_FAILED [500]`).
  - Tactile **"Retry Action"** button.

---

## 5. Accessibility & Anti-Pattern Prevention

Every screen redesigned under Phase 2.8 must strictly conform to:
1. **Keyboard Accessibility:** Every interactive element must be reachable via `Tab` and activatable via `Enter` / `Space`.
2. **Focus Visibility:** Standard `focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2` outline on all focused controls.
3. **Screen Reader Landmarks:** Semantic HTML5 elements (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) with explicit `aria-label` tags for all icon-only buttons.
4. **Zero Accidental Spacing Gaps:** Strict ban on accidental `150px–200px` blank vertical voids caused by misplaced flexbox wrappers or unconstrained layout heights.

---
*Status: DRAFT AWAITING FOUNDER APPROVAL UNDER RULE 18. ZERO PRODUCTION APPLICATION CODE MODIFIED.*
