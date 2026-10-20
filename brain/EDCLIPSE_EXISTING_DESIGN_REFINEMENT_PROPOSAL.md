# EDCLIPSE — EXISTING DESIGN PRESERVATION & COMPLETE UI/UX REFINEMENT PROPOSAL

**Project:** Edclipse  
**Phase:** 2.8 — UI/UX Refinement & Design System Quality  
**Status:** `FOUNDER REVIEW & APPROVAL PENDING (AUDIT & PROPOSAL ONLY)`  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Authoritative Decision:** `DEC-019` (Rejection of Experimental Redesigns; Preservation of Existing Baseline)  
**Execution Boundary:** **READ-ONLY AUDIT & PROPOSAL — ZERO PRODUCTION CODE MODIFIED**

---

## 1. Executive Summary & Founder Directive (`DEC-019`)

Following founder evaluation of the four exploratory visual paradigms:
- Direction A: *Cinematic Aurora / Luminary Void*
- Direction B: *Architectural Swiss / Neomorphic Studio*
- Direction C: *Editorial Kyoto / Midnight Monolith*
- Direction D: *The Sovereign Studio*

The founder has issued an authoritative decision under **Rule 18**: **Do not proceed with any of these experimental redesign directions.**

Edclipse is returning to and preserving its **existing visual identity, primary color palette, and recognized page structures**. The objective is not another theme replacement or visual experiment; rather, it is:

> **"The same Edclipse, executed much better."**  
> *Taking our existing product from a solid functional foundation to a clean, modern, polished, consistent, accessible, and professional commercial experience.*

### Non-Negotiable Boundaries Under `DEC-019`
1. **Preserve Brand Palette:** Maintain deep zinc/slate canvas (`#09090b` / `#121216`) and royal purple/violet accent palette (`#8b5cf6` / `#7c3aed`).
2. **Preserve Page Structures & Navigation:** Maintain recognizable top navbar, storefront hero, course catalog grid, student sidebar, and administrative layouts.
3. **Preserve 100% Functionality & Security Invariants:** 1-credit course redemption, 30-day membership periods, regional pricing (USD/PKR/INR), fail-closed RBAC 4.0, Bunny video DRM, and the 4 physical release gates remain unmutated.
4. **Standardize Core Primitives:** Centralize fragmented inline buttons and form controls into shared design system components.
5. **Modernize Brand & App Icons:** Refine the existing celestial eclipse mark into 2–3 perfected geometric concepts with native Windows desktop parity (resolving the desktop sidebar placeholder disparity).
6. **Strict Execution Boundary:** Audit, research, visual proposal, and documentation only. Zero production application code modified until explicit founder approval.

---

## 2. Design Tools, Figma, UI/UX Pro Max & MCP Availability Report

An environment inspection was performed to verify all design tools, skills, and MCP integrations available in Antigravity:

| Tool / Integration | Type | Status | Supported Capabilities | Governance & Usage Boundaries |
|---|:---:|:---:|---|---|
| **Figma MCP** | MCP Server | **ACTIVE & VERIFIED** | Authenticated as Starter team admin (`immgroot`, `omarmuhammadhameed.first@gmail.com`). Read-only inspection (`whoami`, `get_design_context`, `get_metadata`, `get_variable_defs`, `get_code_connect_map`). | **Write operations founder-gated.** Canvas mutations (`create_new_file`, `send_code_to_figma`, etc.) strictly require prior approval under User Rules. |
| **UI/UX Pro Max** | Specialized Skill | **ACTIVE & VERIFIED** | Typography hierarchy, contrast calculations, form ergonomics, high-density data tables, microinteraction timing, accessible focus rings. | Evaluated critically against Edclipse baseline; no arbitrary design trends applied. |
| **Playwright MCP** | MCP Server | **ACTIVE & VERIFIED** | Headless Chromium automation, multi-viewport inspection, screenshot capture, interactive state verification, DOM layout shift checks. | Read-only verification on local dev server (`localhost:3000`, `localhost:1420`). |
| **Chrome DevTools MCP** | MCP Server | **ACTIVE & VERIFIED** | Live DOM node inspection, CSS computed style evaluation, console error detection, network payload inspection, Core Web Vitals profiling. | Non-destructive diagnostic inspection. |
| **axe-accessibility** | Skill / CLI Tool | **ACTIVE & VERIFIED** | Automated WCAG 2.1 & 2.2 AA accessibility audits, color contrast ratio verification, ARIA attribute validation, tab order tracing. | Audits run without modifying source or lockfiles. |
| **Lucide Icons** | Dependency Stack | **INSTALLED & VERIFIED** | `lucide-react` is installed in root `package.json` (web) and `apps/edclipse-desktop/package.json`. Unified icon foundation already present. | Use standard stroke weight (2px / 1.75px) and consistent bounding boxes (16px, 20px, 24px). |
| **Hallmark & Impeccable** | Skills | **ACTIVE & VERIFIED** | Anti-AI-slop design gates (57 gates), layout coherence, anti-pattern linting, craftsmanship refinement. | Used to prevent generic AI templates and maintain bespoke engineering polish. |

---

## 3. In-Depth Audit of Existing Edclipse UI/UX

A comprehensive audit was conducted across all 49 web routes, 21 desktop views, 24 interactive overlays, and 36 components documented in `brain/EDCLIPSE_SCREEN_INVENTORY.md`.

### 3.1 What Looks Good and Must Remain Unchanged
1. **Core Brand Identity:** The deep slate canvas (`#09090b`) paired with violet/purple accents (`#8b5cf6`) is distinctive, sleek, and memorable. It must not be replaced with generic monochrome or foreign color schemes.
2. **Recognizable Page Layouts:** The storefront hero, course catalog grid, student sidebar, and administrative command center have intuitive user mental models that should be preserved.
3. **Desktop Workstation Density:** The Tauri native desktop layout correctly prioritizes technical information throughput (CUDA status, hardware monitors, batch progress bars).
4. **Security & RBAC Affordances:** Visual distinction of sensitive operations (e.g. destructive session eviction, wallet adjustments, permission overrides) is already functional.
5. **Video Player Architecture:** The distraction-free lecture player with dynamic forensic watermark and synced syllabus sidebar is robust and purpose-built.

### 3.2 What Needs Improvement (Audit Findings)
1. **Button Architecture Fragmentation (Critical Defect):**
   - The web app has **no centralized `<Button />` component** in `src/components/ui/`.
   - Every route writes custom inline `<button className="...">` tags with arbitrary padding (`py-2`, `py-2.5`, `py-3`), varying radii (`rounded-md`, `rounded-lg`, `rounded-xl`, `rounded-2xl`), and inconsistent hover/active states.
   - Missing focus rings on many web buttons create WCAG 2.2 keyboard navigation barriers.
   - Inconsistent loading feedback: some forms use a spinning icon, others disable silently, and some provide no visual submission indicator.
2. **Brand Inconsistency Between Web and Desktop:**
   - Web correctly uses the SVG celestial eclipse mark (`<EdclipseLogo />`).
   - Desktop sidebar (`apps/edclipse-desktop/src/components/Sidebar.tsx`, line 220) renders a generic gradient square with a Lucide `Sparkles` icon and plain text, breaking brand parity.
   - Desktop application icons in `src-tauri/icons/` are low-resolution baseline placeholders.
3. **Typography & Vertical Rhythm Drift:**
   - Headings mix `text-3xl`, `text-4xl`, and `text-5xl` with arbitrary margins (`mb-4`, `mb-6`, `mb-8`, `mb-12`).
   - Body copy often lacks proportional leading (`leading-relaxed`) on larger viewports, creating dense text walls on course detail and legal pages.
4. **Card Proportions & Content Sprawl:**
   - Storefront and catalog course cards mix 16:9 thumbnail ratios with variable container heights.
   - Missing strict content limits on homepage rows leads to vertical bloat before users find "View All" actions.
5. **Form Usability & Error States:**
   - Form inputs across auth, checkout, and admin settings have inconsistent heights (38px to 48px).
   - Validation errors frequently appear as abrupt text below inputs without smooth layout transitions or field highlight borders.
6. **Data Density Imbalance in Web Admin:**
   - Admin tables use oversized card wrappers with 24px padding instead of clean, high-density 36px table rows, requiring excessive scrolling.
7. **Microinteraction & Motion Gaps:**
   - Interactive elements lack subtle transitions (`duration-150`), feeling either completely static or abruptly snap between states.

---

## 4. Button Architecture & Interactive Component Specification

To resolve the #1 defect across the platform, we specify a unified, production-grade `<Button />` primitive to be implemented in `src/components/ui/Button.tsx` (for Web) and harmonized with `apps/edclipse-desktop/src/components/ui/Button.tsx` (for Desktop).

### 4.1 Button Hierarchy & Variants

| Variant | Purpose | Visual Styling (Dark Mode) | Visual Styling (Light Mode) | Focus & Active State |
|---|---|---|---|---|
| **`primary`** | Main call-to-action (Sign In, Enroll, Save) | `bg-violet-600 hover:bg-violet-500 text-white shadow-sm shadow-violet-600/25` | `bg-violet-600 hover:bg-violet-700 text-white shadow-sm shadow-violet-600/20` | `focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 active:scale-[0.98]` |
| **`secondary`** | Complementary actions (Cancel, Back, Filter) | `bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700/60` | `bg-zinc-100 hover:bg-zinc-200 text-zinc-900 border border-zinc-300` | `focus-visible:ring-2 focus-visible:ring-zinc-400 active:scale-[0.98]` |
| **`destructive`** | Irreversible actions (Revoke, Delete, Suspend) | `bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30` | `bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300` | `focus-visible:ring-2 focus-visible:ring-rose-500 active:scale-[0.98]` |
| **`outline`** | Low-emphasis bordered action | `bg-transparent hover:bg-zinc-800/60 text-zinc-300 border border-zinc-700` | `bg-transparent hover:bg-zinc-100 text-zinc-700 border border-zinc-300` | `focus-visible:ring-2 focus-visible:ring-violet-500 active:scale-[0.98]` |
| **`ghost`** | Inline utility actions, table actions | `bg-transparent hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100` | `bg-transparent hover:bg-zinc-100 text-zinc-600 hover:text-zinc-900` | `focus-visible:ring-2 focus-visible:ring-zinc-400 active:scale-[0.98]` |
| **`link`** | Text-level action with underline | `text-violet-400 hover:text-violet-300 underline-offset-4 hover:underline p-0` | `text-violet-600 hover:text-violet-700 underline-offset-4 hover:underline p-0` | `focus-visible:ring-2 focus-visible:ring-violet-500` |

### 4.2 Standard Sizing Scale

| Size Token | Height | Padding | Font Size | Icon Size | Min Touch Target | Typical Use Case |
|---|:---:|:---:|:---:|:---:|:---:|---|
| **`sm`** | 32px (`h-8`) | `px-3 py-1` | `text-xs font-medium` | 14px (`w-3.5 h-3.5`) | 44px (with touch wrapper) | Table rows, filter chips, compact toolbars |
| **`md`** (Default) | 40px (`h-10`) | `px-4 py-2` | `text-sm font-medium` | 16px (`w-4 h-4`) | 44px (native + margin) | Standard forms, dialog footers, navbar actions |
| **`lg`** | 48px (`h-12`) | `px-6 py-3` | `text-base font-semibold` | 18px (`w-4.5 h-4.5`) | 48px (native) | Storefront hero CTAs, checkout pay buttons |
| **`icon`** | 36px / 40px | `p-2` | N/A | 16px / 18px | 44px (with touch wrapper) | Password toggle, sidebar collapse, bookmark |

### 4.3 Standard Corner Radius
- **Universal Standard:** **`rounded-xl` (12px)** for all primary, secondary, and destructive buttons. This creates a clean, modern aesthetic that feels deliberate and avoids harsh 4px boxes or cartoonish 9999px pills.
- **Compact Toolbars / Tables:** **`rounded-lg` (8px)** for `sm` buttons.

### 4.4 Interactive States & Accessibility Affordances
- **Resting:** Smooth 1px border on secondary/outline, subtle shadow on primary.
- **Hover:** 150ms ease transition (`transition-all duration-150`), 1-step brightness bump, no jarring layout movement.
- **Pressed (`:active`):** Tactile scale reduction (`active:scale-[0.98]`) providing immediate physical touch/click feedback.
- **Focus (`:focus-visible`):** 2px solid ring with 2px offset (`focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950`). Never hide outline on keyboard navigation.
- **Disabled:** Explicit `opacity-50 cursor-not-allowed pointer-events-none`.
- **Loading:** `isLoading` prop renders a rotating `Loader2` spinner, sets `aria-busy="true"`, and keeps button width stable to prevent layout shudder.

---

## 5. Typography, Spacing Scale & Visual Hierarchy System

### 5.1 Typography Scale (Preserving Inter / System Grotesque Stack)
Edclipse preserves its existing clean grotesque font stack for high performance and zero FOUC:

| Role | Tailwind Classes | Size / Line-Height | Weight | Tracking | Usage |
|---|---|---|---|---|---|
| **Display / Hero** | `text-4xl sm:text-5xl` | 36px / 48px &rarr; 48px / 56px | Bold (700) | `tracking-tight` | Storefront hero headline |
| **Page Title (H1)** | `text-2xl sm:text-3xl` | 24px / 32px &rarr; 30px / 38px | Bold (700) | `tracking-tight` | Top-level view headers |
| **Section Header (H2)**| `text-xl sm:text-2xl` | 20px / 28px &rarr; 24px / 32px | Semibold (600) | `tracking-tight` | Shelf titles, dashboard widgets |
| **Subsection (H3)** | `text-base sm:text-lg` | 16px / 24px &rarr; 18px / 26px | Semibold (600) | Normal | Card titles, modal headers |
| **Body (Default)** | `text-sm sm:text-base` | 14px / 20px &rarr; 16px / 24px | Regular (400) | Normal | Paragraphs, descriptions, notes |
| **Body (Compact)** | `text-xs sm:text-sm` | 12px / 16px &rarr; 14px / 20px | Regular (400) | Normal | Table cells, form descriptions |
| **Metadata / Badge** | `text-xs` | 12px / 16px | Medium (500) | Wide | Chips, status badges, timestamps |
| **Monospace / Code** | `font-mono text-xs` | 12px / 16px | Medium (500) | Normal | Hashes, wallet IDs, RTX telemetry |

### 5.2 Spacing Scale (Standard 4px/8px Grid)
Eliminate arbitrary margins (`mb-3`, `mb-5`, `mt-7`) in favor of standard tokens:
- **Card Padding:** Compact 16px (`p-4`), Standard 24px (`p-6`).
- **Stack Spacing:** Form fields 16px (`space-y-4`), Sections 32px (`space-y-8`), Page blocks 48px–64px (`gap-12` / `gap-16`).
- **Container Max-Widths:** Storefront `max-w-7xl`, Reading/Learning `max-w-4xl`, Auth Modal `max-w-md`.

---

## 6. Cards, Course Thumbnails & Content Discovery

### 6.1 Standard Course Card Architecture
1. **Aspect Ratio:** Crisp **16:9 standard video thumbnail** (`aspect-video`) with subtle 1px border and 12px rounded corners (`rounded-xl overflow-hidden`).
2. **Badges:** Top-left category/level chip (`Beginner`, `Advanced`), top-right duration pill.
3. **Card Body:**
   - Course Title: Exactly 2 lines with ellipsis truncation (`line-clamp-2 min-h-[2.75rem] font-semibold text-sm`).
   - Instructor Row: 20px circular avatar, instructor name, and verified badge.
   - Metrics: Star rating with numeric score (`4.9`), student enrollment count.
   - Footer: Regional price display (e.g. `PKR 4,500` or `1 Credit`), with primary "Enroll" or "Resume" button.
4. **Hover Interaction:** Subtle 2px lift (`group-hover:-translate-y-1 transition-transform duration-200`) and soft accent glow (`group-hover:shadow-lg group-hover:shadow-violet-600/10`).

### 6.2 Shelf Navigation & Content Limits
- Avoid endless vertical walls of courses on the homepage.
- Display a maximum of **4 cards on desktop (1 row)** or **8 cards (2 rows)** per section.
- Header includes a clean, accessible **"View All (N) &rarr;"** link routing directly to the filtered catalog.

---

## 7. Navigation, Forms & Authentication Polish

### 7.1 Unified Navigation
- **Web Header:** Sticky with backdrop blur (`sticky top-0 z-40 backdrop-blur-md bg-zinc-950/80 border-b border-zinc-800/60`).
- **Search Bar:** Centered pill trigger (`h-9 px-3 text-xs bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-400`) with keyboard shortcut pill (`Ctrl+K`).
- **Mobile Menu:** Smooth sliding drawer with scrim backdrop, ensuring touch targets exceed 44px.

### 7.2 Authentication Usability & MFA Clarity
- **Centered Card Layout:** Clean, distraction-free container (`max-w-md w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl p-8 shadow-2xl`).
- **Form Inputs:** 42px height (`h-11 px-3.5 text-sm rounded-xl bg-zinc-950 border border-zinc-700/80 focus:border-violet-500 focus:ring-1 focus:ring-violet-500`).
- **MFA Method Selector:** Segmented control tabs (TOTP / Email / Recovery Code) with clean icons and active background pill.
- **Digit Input:** Spaced numeric inputs with auto-advance and paste support.
- **Explicit Submission State:** Button disables with spinning `Loader2` and text "Verifying..." or "Signing In...", preventing duplicate clicks.

---

## 8. Student Learning Experience & Video Player Polish

### 8.1 Student Dashboard (`/my-learning`)
- **"Continue Learning" Hero Card:** Highlights the most recently watched lecture with a prominent 16:9 thumbnail, course title, lecture name, progress percentage bar, and an instant "Resume Lecture" CTA.
- **Course Library Grid:** Clean tabs (`In Progress`, `Completed`, `All Courses`) with sorting by recent activity.

### 8.2 Lecture Player Space (`/learn/[slug]/[lectureId]`)
- **Theater-Mode First:** Zero visual noise around the video player.
- **Watermark Compliance:** Forensic anti-piracy watermark rendered with subtle opacity without obstructing video subtitles.
- **Collapsible Curriculum Sidebar:** High-density accordion showing completed checks (`CheckCircle2 text-emerald-400`), in-progress indicator, and lecture duration chips.
- **Synchronized Tabbed Utilities:** Sub-player tabs for **Notes** (auto-timestamped markdown editor), **Syllabus**, and **Resources**.

---

## 9. Admin Panel & Staff Management Data Density

### 9.1 High-Density Data Tables
- **Compact Row Height:** 36px to 40px row height for maximum data scanning efficiency without vertical bloat.
- **Typography:** `text-xs` table cells, with monospaced IDs and ISO dates for vertical alignment.
- **Sticky Table Headers:** `sticky top-0 bg-zinc-900 border-b border-zinc-700 z-10` with sort direction arrows.
- **Quick Filters & Search:** Debounced instant search bar, multi-select status pills, and date-range picker.

### 9.2 Capability Overrides & Safety Dialogs
- **Capability Designer Drawer:** Clear hierarchical toggle switches with distinct branch color coding.
- **Required Audit Rationale:** Mandatory reason text input for staff capability overrides and wallet adjustments.
- **Destructive Confirmation Dialog:** High-risk actions require typing the confirmation word (e.g. `REVOKE` or `DELETE`) to prevent accidental clicks.

---

## 10. Windows Desktop Control Center Parity & Native Ergonomics

### 10.1 Native Window Ergonomics (Tauri v2)
- **Titlebar Integration:** Drag region correctly defined (`data-tauri-drag-region`) with native Windows 11 window controls (minimize, maximize, close).
- **GPU Status Monitor:** Prominent chip in toolbar showing **RTX 5080 CUDA Status** (`16GB VRAM / Active / 0% load`) with green status dot.
- **Batch Transcription Queue:** High-density queue list showing audio filename, duration, model size (e.g. `large-v3`), progress percentage bar, and real-time processing ETA.

### 10.2 Desktop Brand Parity (Fixing Sidebar Defect)
- **Replace Discrepant Placeholder:** Remove the generic gradient square and `Sparkles` icon from `apps/edclipse-desktop/src/components/Sidebar.tsx`.
- **Integrate Official Mark:** Render the refined `<EdclipseIcon size={28} />` component with high-DPI scaling.

---

## 11. Animations, Microinteractions & Accessible Motion

### 11.1 Standard Motion Scale
- **Instant Micro-Feedback:** 100ms–150ms for button hover, active scale, and toggle switches.
- **Surface Transitions:** 180ms–220ms for dropdowns, popovers, and tooltips using `cubic-bezier(0.16, 1, 0.3, 1)`.
- **Overlay Entrances:** 250ms for modals and slide-out drawers.
- **Strict Reduced-Motion Support:**
  ```css
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }
  ```

---

## 12. Responsive Design & Performance Invariants

1. **Responsive Breakpoints:**
   - Mobile (`<640px`): 1-column cards, bottom sheet drawers, collapsible navbar.
   - Tablet (`640px–1023px`): 2-column cards, compact sidebar.
   - Desktop (`1024px–1439px`): 3-column cards, persistent sidebar, 36px table density.
   - Ultrawide (`>=1440px`): 4-column cards, max container width `1400px`.
2. **Performance Constraints:**
   - Zero layout shift (Cumulative Layout Shift < 0.05).
   - Zero heavy animation libraries (pure Tailwind CSS transitions and transforms).
   - Bundle impact: Less than 5KB total added CSS; zero added JavaScript runtime dependencies.

---

## 13. Standardized Component Architecture Proposal

We propose standardizing the core design primitives across `src/components/ui/` and `apps/edclipse-desktop/src/components/ui/`:

```
src/components/ui/
├── Button.tsx          # Standardized action primitive (Primary, Secondary, Danger, Ghost, Outline, Link)
├── Input.tsx           # Standardized form input with label, helper, error, and icon slots
├── Badge.tsx           # Standardized status badge (Brand, Success, Warning, Danger, Neutral)
├── Card.tsx            # Standardized surface card with header, body, footer, and hover variants
├── DataTable.tsx       # Standardized high-density table with sorting and empty state
├── Modal.tsx           # Accessible dialog primitive with focus trap and escape dismiss
└── Tooltip.tsx         # Accessible microcopy hover preview
```

---

## 14. Logo, Brand Identity & Application Icon Modernization

### 14.1 Audit of Existing Logo Usage
- **Web Navbar (`src/components/Navbar.tsx`):** Renders `<EdclipseLogo />` with celestial icon and wordmark.
- **Web Admin Header (`src/components/admin/AdminNav.tsx`):** Renders `<EdclipseLogo size="sm" />`.
- **Desktop Sidebar (`apps/edclipse-desktop/src/components/Sidebar.tsx`):** **Defect identified.** Renders generic gradient square with `Sparkles` icon.
- **Favicon (`src/app/icon.svg`):** 32×32 SVG celestial disk with outer glow.
- **Desktop Tauri Icons (`apps/edclipse-desktop/src-tauri/icons/`):** Low-resolution baseline assets requiring replacement.

---

### 14.2 Three Refined Logo Concepts (Preserving Celestial Motif)

```carousel
Concept 1: Precision Corona
<!-- slide -->
Concept 2: Eclipse Monolith
<!-- slide -->
Concept 3: Sovereign Horizon
```

#### Concept 1: "Precision Corona" (Recommended)
- **Design Philosophy:** Mathematical geometric refinement of the existing celestial eclipse mark.
- **Symbol Geometry:**
  - True golden-ratio celestial disk with crisp 1.5px orbital corona arc.
  - Luminous crescent corona on upper-left rim with smooth dual-stop violet gradient (`#8b5cf6` &rarr; `#c084fc` &rarr; `#ffffff`).
  - Three precision horizontal capsule bars embedded inside the dark disk, mathematically spaced to form a geometric, architectural capital **"E"**.
  - Outer atmospheric glow calibrated to render crisply at 16×16, 32×32, 48×48, and 256×256 without blurry artifacting.
- **Wordmark Typography:** Custom-spaced *Inter Display* / *Geist* bold with subtle optical kerning, paired with an optional monospaced uppercase subtitle (*"CONTROL"* for desktop, *"ACADEMY"* for web).
- **Themes:**
  - Dark Mode: Dark celestial disk (`#090a10`), brilliant white capsule bars, luminous violet corona.
  - Light Mode: Deep slate disk (`#18181b`), pure white capsule bars, vivid violet corona (`#7c3aed`) ensuring >4.5:1 contrast against light canvas.

#### Concept 2: "Eclipse Monolith"
- **Design Philosophy:** Subtle dimensional depth with modern industrial precision.
- **Symbol Geometry:**
  - Subtle radial gradient rim highlight simulating specular planetary reflection.
  - Slightly sharper capsule bar terminations with 2px inner inset.
  - Monolithic, weighted geometric presence ideal for native Windows taskbar and desktop icons.
- **Wordmark Typography:** Uppercase grotesque typography (*"EDCLIPSE"*) with a micro-accent crescent on the letter 'E'.

#### Concept 3: "Sovereign Horizon"
- **Design Philosophy:** Minimalist, ultra-clean celestial arc.
- **Symbol Geometry:**
  - Single high-precision arc representing the planetary horizon during eclipse totality.
  - The arc dynamically slices through a clean sans-serif letterform, creating an elegant, understated mark.
  - Exceptionally strong legibility at micro favicon sizes (16×16).

---

### 14.3 Complete Proposed Brand Asset Inventory

| Asset Name | Target Format | Dimensions | Target Surface |
|---|:---:|:---:|---|
| **Web Favicon SVG** | `.svg` | Scalable / 32×32 | `src/app/icon.svg` |
| **Web Favicon ICO** | `.ico` | Multi-size (16, 32, 48) | `src/app/favicon.ico` |
| **Web Header Logo** | React SVG | Responsive (28px–36px) | `src/components/brand/EdclipseLogo.tsx` |
| **Desktop Sidebar Logo**| React SVG | 32×32 | `apps/edclipse-desktop/src/components/Sidebar.tsx` |
| **Windows App Icon ICO**| `.ico` | 16, 24, 32, 48, 64, 128, 256 | `apps/edclipse-desktop/src-tauri/icons/icon.ico` |
| **Windows PNG Exports** | `.png` | 32×32, 128×128, 256×256 | `apps/edclipse-desktop/src-tauri/icons/` |
| **macOS App Icon** | `.icns` | Standard multi-size | `apps/edclipse-desktop/src-tauri/icons/icon.icns` |
| **PWA Web Manifest Icon**| `.png` | 192×192, 512×512 | `public/icons/` |

### 14.4 Files Requiring Brand Asset Updates (Post-Approval)
1. `src/components/brand/EdclipseLogo.tsx` (Canonical SVG component)
2. `src/app/icon.svg` (Next.js app favicon)
3. `apps/edclipse-desktop/src/components/Sidebar.tsx` (Desktop brand parity)
4. `apps/edclipse-desktop/src-tauri/icons/32x32.png`
5. `apps/edclipse-desktop/src-tauri/icons/128x128.png`
6. `apps/edclipse-desktop/src-tauri/icons/128x128@2x.png`
7. `apps/edclipse-desktop/src-tauri/icons/icon.ico`
8. `apps/edclipse-desktop/src-tauri/icons/icon.icns`

---

## 15. Prioritized Improvement Roadmap

| Priority | Improvement Item | Surfaces Affected | Complexity | Risk | Dependencies |
|:---:|---|---|:---:|:---:|---|
| **P0** | **Centralized `<Button />` Primitive** | Web & Desktop (`src/components/ui/Button.tsx`) | Low–Med | Low | None (replaces inline classes) |
| **P0** | **Desktop Sidebar Brand Parity** | Desktop (`Sidebar.tsx`) | Low | Zero | Approved Logo Concept |
| **P0** | **Focus Rings & Keyboard Accessibility** | Web All Routes | Med | Low | Centralized Button & Input |
| **P1** | **Standardized Form `<Input />` & Validation** | Auth, Account, Checkout, Settings | Med | Low | Centralized Input component |
| **P1** | **Course Card Standardization & Shelf Limits** | Storefront, Course Catalog, Dashboard | Med | Low | Card component |
| **P1** | **High-Density Admin Data Tables** | 20 Admin Consoles | Med–High | Low | Table component |
| **P1** | **Brand Asset Generation (ICO/PNG/SVG)** | Web Favicon & Tauri Icon Bundle | Med | Low | Founder Concept Approval |
| **P2** | **Microinteractions & Tactile Hover States** | All Buttons, Cards, Badges | Low–Med | Zero | CSS transitions |
| **P2** | **Distraction-Free Video Player UI Refinement** | Lecture Player (`/learn/[slug]/[lectureId]`) | Med | Low | Video Player CSS |
| **P2** | **Skeleton Loader Polishing** | Data loading states | Low | Zero | CSS animation |

---

## 16. Founder Approval Checklist

Under **Rule 18**, implementation is strictly gated behind founder sign-off. The following table distinguishes decisions requiring founder confirmation from ready engineering work:

| Item # | Decision / Workstream | Classification | Founder Action Required |
|:---:|---|:---:|---|
| **1** | **Logo Refinement Selection** | **FOUNDER DECISION** | Choose between Concept 1 (*Precision Corona*), Concept 2 (*Eclipse Monolith*), or Concept 3 (*Sovereign Horizon*). |
| **2** | **Corner Radius Standard** | **FOUNDER DECISION** | Confirm recommended 12px (`rounded-xl`) for primary controls vs alternative 8px (`rounded-lg`). |
| **3** | **Centralized Button Component Implementation** | Independent Quick Win | Ready to implement immediately upon approval of standards. |
| **4** | **Desktop Sidebar Brand Parity Fix** | Independent Quick Win | Ready to replace `Sparkles` placeholder with official logo component. |
| **5** | **Storefront Shelf Limits (4/8 Cards + "View All")**| Design Decision | Confirm 1-row (4 cards) or 2-row (8 cards) content limit for homepage shelves. |
| **6** | **High-Density Admin Table Row Height (36px)** | Operational Decision | Confirm compact 36px table density for admin consoles and desktop logs. |
| **7** | **Batch Implementation Staging** | Workflow Decision | Approve phased batch rollout: Batch 1 (Primitives & Brand), Batch 2 (Auth & Storefront), Batch 3 (Student Hub & Player), Batch 4 (Admin & Desktop). |

---

*Status: AUDIT & PROPOSAL DELIVERED UNDER RULE 18. ZERO PRODUCTION APPLICATION CODE MODIFIED. AWAITING FOUNDER INSTRUCTION.*
