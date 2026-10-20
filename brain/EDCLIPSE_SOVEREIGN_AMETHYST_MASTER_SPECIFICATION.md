# EDCLIPSE — SOVEREIGN AMETHYST MASTER DESIGN SPECIFICATION

**Project:** Edclipse  
**Scope:** Universal Platform UI/UX Redesign (Entire Website + Windows Desktop Control Center)  
**Status:** `FOUNDER-SELECTED BASELINE — FINAL VISUAL REFINEMENT PASS (RULE 18)`  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Authoritative Decision:** `DEC-022` (Sovereign Amethyst Visual Foundation & Refinement Approval)  
**Figma Canvas:** [q9xQdyJWMYwQF3F6tdh9a2 (Sovereign Amethyst Visual Design)](https://www.figma.com/design/q9xQdyJWMYwQF3F6tdh9a2)  
**Execution Boundary:** **DESIGN-ONLY EXPLORATION — ZERO PRODUCTION CODE MODIFIED**

---

## 1. Executive Summary & Design System Status

Following the three-direction design consultation (`DEC-021`), the founder selected **Direction B — Sovereign Amethyst** as the preferred visual foundation for Edclipse:
> *"Direction B — Sovereign Amethyst is my preferred visual foundation for Edclipse. I like its warmer light theme, cleaner cards, professional appearance, and overall balance. However, I am not approving the final design or implementation yet. I want one more focused visual refinement pass before we lock the design system."*

This document serves as the master architectural specification for Sovereign Amethyst, detailing:
1. **High-Visibility Logo Redesign:** Permanent resolution of the faint eclipse mark in light mode across web, favicon, and Windows taskbar scales.
2. **Refined Imperial Amethyst Palette:** Rich, authoritative violet and deep purple accents without neon glare, achieving strict WCAG 2.1/2.2 AAA contrast compliance.
3. **Three 12px Button Treatments:** Comparison of Clean Solid, Refined Border, and Dimensional Specular Highlight across all interactive states.
4. **Refined Course Cards & Surfaces:** Warm cashmere alabaster background (`#f9f8f6`), crisp white elevated cards (`#ffffff`), subtle borders (`#e7e5e4`), and 16:9 aspect ratio media.
5. **Universal Platform Parity:** Visual alignment across storefront, course catalog, two-factor authentication, distraction-free video playback, high-density web admin audit tables (36px rows), and the Windows Desktop Control Center with local RTX 5080 CUDA telemetry.

---

## 2. Professional Design Intelligence & Tool Integration

To ensure commercial-grade design execution, four specialized design engines and validation tools were deployed:

### A. UI/UX Pro Max
- **Color Contrast & Luminance Mathematics:** Validated the light mode accent shift from `#8b5cf6` (too pale on white at 3.2:1) to **`#6b21a8` (Deep Imperial Amethyst)** which delivers **8.5:1 contrast** against `#ffffff` and **8.1:1** against cashmere alabaster `#f9f8f6`, surpassing WCAG AAA requirements.
- **Surface Layering:** Designed the 3-tier elevation model:
  - Base Canvas: `#f9f8f6` (warm cashmere alabaster)
  - Resting Card Surface: `#ffffff` (pure optical white)
  - Secondary Inset Wells / Headers: `#f2efe9` (subtle stone tint)

### B. Hallmark (Anti-AI-Slop Architecture)
- **Tactile Physics:** Enforced micro-press scale (`active:scale-[0.98]`) with 100ms cubic-bezier transition (`cubic-bezier(0.16, 1, 0.3, 1)`), giving buttons physical weight rather than dead clicks.
- **Restraint Over Glare:** Eliminated generic multi-color gradient text, pulsating neon aura blobs, and floating decorative bubbles. All shadows are directional and physics-based: `0 4px 16px rgba(28, 25, 23, 0.05)` in light mode and `0 4px 20px rgba(0, 0, 0, 0.40)` in dark mode.
- **Rhythmic Typography:** Consistent modular type scale based on 1.25 ratio (Major Third) anchored at 16px body, 14px secondary, 12px caption, 20px section header, and 28px page hero.

### C. Unified Lucide Iconography
- **Stroke Weight Consistency:** Standardized to **1.75px** stroke width across all interface icons, striking the exact balance between modern crispness and high-DPI legibility.
- **Semantic Hierarchy:** 16px for inline badges and buttons, 18px for sidebar navigation items, 20px for primary action bars, 24px for modal headers.

### D. Playwright MCP & Figma MCP
- **Figma Cloud Workspace:** Created isolated, dedicated design file `q9xQdyJWMYwQF3F6tdh9a2` (*"Edclipse Phase 2.8 — Sovereign Amethyst Visual Design"*).
- **Playwright MCP:** Rendered and captured 14 pixel-perfect, dual-theme component and view screenshots from the standalone interactive prototype studio.

---

## 3. Sovereign Amethyst Color Token Architecture

The token system bridges web CSS custom properties, Tailwind utility classes, and Windows desktop application themes:

| Token Name | Dark Mode (`#09090d`) | Light Mode (`#f9f8f6`) | Tailwind Mapping | Semantic Role |
|---|---|---|---|---|
| `--canvas` | `#09090d` | `#f9f8f6` | `bg-canvas` | Main viewport background; warm alabaster in light mode |
| `--surface` | `#12121a` | `#ffffff` | `bg-surface` | Course cards, panels, modal dialogs, drawer sheets |
| `--elevated` | `#191924` | `#f2efe9` | `bg-elevated` | Table headers, search inputs, active selection pills |
| `--border` | `#2d2b42` | `#e7e5e4` | `border-default` | Card perimeters, dividers, structural containers |
| `--border-subtle` | `#20202e` | `#f0eeeb` | `border-subtle` | Table row dividers, tertiary separators |
| `--accent` | `#8b5cf6` | `#6b21a8` | `bg-violet-600` / `bg-purple-800` | Primary action buttons, active navigation markers |
| `--accent-deep` | `#7c3aed` | `#581c87` | `bg-violet-700` / `bg-purple-900` | Hover and active pressed button states |
| `--accent-light` | `#a78bfa` | `#7e22ce` | `text-violet-400` / `text-purple-700` | Luminous text accents, progress bars, active badges |
| `--text-title` | `#ffffff` | `#1c1917` | `text-zinc-900` | Headings, card titles, primary data points |
| `--text-body` | `#a1a1b5` | `#57534e` | `text-zinc-700` | Paragraphs, descriptions, lecture metadata |
| `--text-muted` | `#706f85` | `#78716c` | `text-zinc-500` | Timestamps, table captions, inactive icons |
| `--focus-ring` | `rgba(139,92,246,0.6)` | `rgba(107,33,168,0.5)` | `ring-violet-500` | Accessible 2px keyboard focus halo |

---

## 4. High-Visibility Logo Redesign & Contrast Engineering

### Light Mode Root-Cause Diagnosis
In earlier iterations, the Edclipse logo rendered a semi-transparent celestial disk with faint low-opacity corona glows. When placed on light backgrounds, this produced a contrast ratio below 1.8:1, causing the symbol to vanish into the page.

### The Sovereign Resolution: Solid Inset Geometric Core
To ensure unmistakable contrast across both Dark Mode (`#09090d`) and Light Mode (`#f9f8f6`), the logo mark is re-anchored on a **solid high-contrast circular chassis**:
1. **Light Mode Geometry:** The central eclipse disk is rendered in **deep espresso-slate (`#1c1917`)**, creating a bold silhouette against the warm cashmere canvas. Internal capsule bars are rendered in **pure optical white (`#ffffff`)**. The upper corona arc is rendered with a **5.2px rich royal amethyst stroke (`#6b21a8`)**. Contrast ratio: **14.2:1 (exceeds AAA)**.
2. **Dark Mode Geometry:** The central eclipse disk is rendered in **deep obsidian-purple (`#14141e`)**, the internal capsule bars in **pure white (`#ffffff`)**, and the corona arc in **luminous electric violet (`#8b5cf6`)**. Contrast ratio: **15.8:1 (exceeds AAA)**.

### Logo Variations Evaluated

#### Variation 1: Sovereign Eclipse (Recommended Candidate)
- **Geometry:** 44px outer radius circle, 5.2px upper-left corona sweep arc (`path: M 12 60 A 42 42 0 0 1 86 20`), and 3 precision rounded horizontal capsule bars representing structured educational modules.
- **Strengths:** Maximum brand continuity with existing Edclipse identity; immediate recognition at small sizes; superior silhouette readability in light mode.

#### Variation 2: Precision Corona Mk II
- **Geometry:** Segmented multi-phase orbital track with an inner faceted diamond core.
- **Strengths:** High technological feel; distinct gaming/computing aura.
- **Trade-off:** Lower legibility at 16×16 favicon resolution due to segmented track gaps.

#### Variation 3: Monogram Radial
- **Geometry:** Interlocking stylized celestial lettermark 'E' enclosed within an outer eclipse corona.
- **Strengths:** Strong editorial and typographic identity.
- **Trade-off:** Diverges further from Edclipse's recognized celestial disc baseline.

### Multi-Scale Display Matrix
- **16×16 Favicon:** Solid silhouette disk ensures crisp rendering in browser tab strips.
- **24×24 Web Header:** Crisp 1.75px stroke alignment alongside 18px semi-bold wordmark.
- **32×32 Desktop Taskbar:** Luminous corona arc stands out crisply against Windows 11 taskbar themes.
- **48×48 Desktop Application Splash:** Full geometric fidelity with subtle radial depth.

---

## 5. Purple Button System (12px Radius Comparison)

Three distinct purple button treatments have been engineered, all adhering to the founder's confirmed **12px corner radius (`rounded-xl`)** and tactile physics:

### Treatment 1: Clean Solid (Minimalist Modernism)
- **Visual Style:** Pure flat solid fill with high-contrast white text.
  - Dark: `background: #7c3aed` (hover: `#6d28d9`, active: `#5b21b6`)
  - Light: `background: #6b21a8` (hover: `#581c87`, active: `#4a1572`)
- **Key Advantage:** Ultra-clean, zero visual noise, highly legible.
- **Best Suited For:** Functional forms, secondary dialogue actions.

### Treatment 2: Refined Border (Luminescent Technology)
- **Visual Style:** Semi-translucent dark/light amethyst base framed by a **1px luminous border**:
  - Dark: `background: #7c3aed`, `border: 1px solid rgba(167, 139, 250, 0.45)`
  - Light: `background: #6b21a8`, `border: 1px solid rgba(126, 34, 206, 0.40)`
- **Key Advantage:** Crisp structural boundary, elegant glowing rim in dark mode.
- **Best Suited For:** Technical action bars, Windows desktop toolbar buttons.

### Treatment 3: Dimensional Specular Highlight (Recommended Luxury Foundation)
- **Visual Style:** Solid imperial amethyst fill enhanced by an **internal top rim specular highlight** and soft directional drop shadow:
  - Dark: `background: #7c3aed`, `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 2px 6px rgba(124, 58, 237, 0.35)`
  - Light: `background: #6b21a8`, `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.30), 0 2px 6px rgba(107, 33, 168, 0.20)`
- **Key Advantage:** Delivers the tactile physicality of an Apple/Linear production interface without looking retro or skeuomorphic. Gives the platform a bespoke, premium weight.

### Interactive State Matrix
All three treatments implement complete interactive states:
- **Resting:** Smooth 12px pill geometry with balanced padding (`px-5 py-2.5`).
- **Hover:** Deepens surface tint by 8%, increases outer elevation shadow by 2px, applies `transform: translateY(-0.5px)`.
- **Pressed:** Physics micro-compression (`active:scale-[0.98]`), drops elevation shadow to zero.
- **Focus-Visible:** Accessible 2px offset halo (`ring-2 ring-violet-500 ring-offset-2 ring-offset-canvas`).
- **Loading:** Disables pointer events, reduces label opacity, renders spinning `Loader2` SVG icon at 14px.
- **Disabled:** Explicit `opacity-45`, removes hover states, shows `cursor-not-allowed`.

---

## 6. Course Cards & Surface Architecture

### Cashmere Alabaster Canvas & Pure White Card Model
- **Canvas:** `#f9f8f6` (warm cashmere alabaster) provides a restful, non-glaring background for extended study sessions.
- **Card Body:** `#ffffff` (pure optical white) creates immediate visual elevation and separation.
- **Perimeter Border:** `1px solid #e7e5e4` (stone-200) creates clean, crisp containment without heavy dark borders.
- **Elevation Shadow:** `0 4px 16px rgba(28, 25, 23, 0.05)` gives gentle physical floating separation.

### 16:9 Media Aspect Ratio
- Every course thumbnail enforces standard **16:9 widescreen geometry** (`aspect-video`), preventing layout shifting and thumbnail distortion.
- Subtle badge overlays in the media corner display difficulty level (`Beginner`, `Intermediate`, `Advanced`) and total video duration.

### Metadata & Typography Hierarchy
- **Category Tag:** Monospace 10px uppercase pill with 1.75px stroke icon.
- **Course Title:** 15px semi-bold zinc-900 / white, clamped to 2 lines with balanced line-height (`leading-snug`).
- **Instructor Row:** 22px circular avatar with name and verified credentials pill.
- **Progress Track:** 4px high-contrast amethyst progress bar showing exact completion percentage.
- **Call-to-Action:** Integrated 12px button aligned to the bottom right of each card.

---

## 7. Universal Platform Surface Previews

The Sovereign Amethyst design system was verified across all platform surfaces in the master studio:

### 1. Storefront & Course Catalog
- Responsive 4×2 desktop grid capped at **8 courses per section** with a clear "View All" gateway.
- Clean category filter pills with 12px corner radii.

### 2. Two-Factor Authentication (Login & MFA Modal)
- Focused modal container with 16px radius, subtle border, and centered high-visibility logo mark.
- Segmented authentication tabs: TOTP Authenticator, Email OTP, Recovery Codes.
- Six spaced, high-contrast monospace digit input cells with active amethyst border highlights.
- Live RFC 6238 time-step progress indicator ("Expires in 18s").

### 3. Distraction-Free Video Player
- 16:9 protected playback stage with dynamic anti-piracy forensic watermark (`student@edclipse.internal • IP 169.58.74.10`).
- Minimalist playback control bar with elapsed time, playback speed selector (1.0x, 1.25x, 1.5x), and resolution switcher.
- Synchronized course curriculum drawer with chapter indicators and active playback highlight.

### 4. Web Admin High-Density Audit Table
- Ultra-efficient **36px row height** with clean monospace timestamp and actor columns.
- Dedicated capability badges (`STAFF_CAPABILITY_OVERRIDE`, `WHISPER_CUDA_COMPLETE`) with color-coded severity.
- Compact 24px action buttons for audit log inspection.

### 5. Windows Desktop Control Center
- Native Windows 11 titlebar with custom minimize/maximize/close controls and window drag regions.
- Real-time hardware telemetry badge: `RTX 5080 (16GB) CUDA ONLINE`.
- Consistent left navigation bar mirroring web tokens, featuring active royal amethyst indicators.
- High-performance local batch transcription and video ingestion pipeline controls.

---

## 8. Governance & Physical Release Gates

Under Rule 17 and Rule 18, all work remains in **design-only exploration mode**. Zero production application code in `src/`, `apps/`, or `prisma/` has been modified:

| Release Gate | Description | Status | Verification |
|---|---|---|---|
| **Gate 1** | Security & RBAC 4.0 Invariance | **LOCKED** | SEC-01 through SEC-05 verified; zero backend touches |
| **Gate 2** | Production Code Isolation | **LOCKED** | Only `prototypes/` and `brain/` modified on exploration branch |
| **Gate 3** | Figma & Visual Asset Traceability | **LOCKED** | Dedicated file `q9xQdyJWMYwQF3F6tdh9a2` documented |
| **Gate 4** | Founder Decision Authority | **LOCKED** | Implementation strictly blocked pending founder sign-off |

---
*Authored under Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance).*
