# EDCLIPSE — OFFICIAL HORIZON E BRAND SPECIFICATION

**Project:** Edclipse  
**Scope:** Universal Brand Identity (Web, Mobile PWA, Windows Desktop Application)  
**Status:** `FOUNDER-APPROVED BRAND IDENTITY — IMPLEMENTED & LOCALLY VERIFIED (DEC-023)`  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Authoritative Reference:** ChatGPT Reference Image `media_1792501217685_0d8510cc.jpg`  
**Working Branch:** `feat/brand-horizon-e-implementation`  
**Execution Boundary:** **BRANDING-ONLY IMPLEMENTATION — ZERO AUTH, API, DB OR SECURITY TOUCHES**

---

## 1. Executive Summary & Brand Identity Mandate

Under authoritative founder directive **`DEC-023`**, **Concept 2 — Horizon E (Refined)** is officially selected and implemented as the permanent global brand identity for Edclipse.

This decision supersedes all preliminary exploratory marks (*Precision Corona*, *Sovereign Eclipse*, and *Eclipse Monolith*), while preserving their records in platform design history.

### Strategic Brand Guardrails
1. **Sovereign Amethyst Invariance:** The Sovereign Amethyst UI/UX system (deep obsidian canvas `#09090d`, cashmere alabaster light mode `#f9f8f6`, 12px button radius with specular highlights, and 16:9 media cards) remains completely intact. Only brand identity assets and reusable logo components have been updated.
2. **One Brand Family Across All Platforms:** A single, mathematically consistent vector silhouette represents Edclipse across website, web admin, Windows desktop, taskbar icons, favicons, mobile PWA, and social metadata.
3. **Three-Theme Compatibility:** Flawless rendering in Light mode, Dark mode, and automatic System mode.

---

## 2. Anatomical Geometry of the Horizon E Mark

The Horizon E mark is a modern geometric symbol built on a canonical `viewBox="0 0 100 100"` coordinate grid:

### A. Top Arm & Upper Stem
- **Geometry:** Horizontal bar with a 12-degree forward italic slant on the left spine and a smooth rounded outer corner on the right.
- **Coordinates:** `M 40.15 23.58 L 80.28 23.58 C 82.78 23.58, 83.53 25.57, 82.53 28.07 L 78.04 34.55 C 76.55 37.04, 73.55 38.53, 69.07 38.53 L 42.9 38.53 L 37.91 48.5 L 29.69 48.5 L 34.67 36.04 L 40.15 23.58 Z`
- **Visual Weight:** Uniform optical thickness matching the lower arm.

### B. The Signature Horizon Crescent Sweep Arc
- **Geometry:** A dynamic aerodynamic blade that enters from the bottom-left at `(8, 73.93)`, curves up across the spine, arches over the central negative space cavity, and sweeps outward to the far right, terminating in a razor-sharp needle point at `(92, 58.47)`.
- **Coordinates:** `M 8 73.93 C 10.49 65.95, 16.23 55.98, 22.96 48.5 C 30.43 40.53, 42.9 41.53, 57.85 45.51 C 71.56 49, 85.27 54.49, 92 58.47 C 83.53 58.97, 72.81 57.48, 62.09 55.98 C 49.13 53.99, 37.91 55.48, 28.69 60.97 C 20.46 65.95, 13.73 72.18, 8 73.93 Z`
- **Specular Ridge Highlight (Dark Mode):** An illuminated stroke along the top arc ridge: `M 8 73.93 ... 92 58.47` rendered with an `rgba(255, 255, 255, 0.9)` to `rgba(192, 132, 252, 0.75)` linear gradient.

### C. Bottom Arm & Lower Stem
- **Geometry:** Horizontal bar forming the stable base of the E, with an inner curved negative space separation beneath the horizon blade.
- **Coordinates:** `M 25.45 60.97 L 66.08 62.96 C 69.07 63.46, 70.56 65.95, 69.57 68.94 L 67.07 72.93 C 65.58 75.42, 62.84 76.42, 58.6 76.42 L 19.47 76.42 C 16.72 76.42, 15.73 73.93, 16.72 70.94 L 20.21 60.97 L 25.45 60.97 Z`

---

## 3. Three-Theme Color Architecture

| Environment | Symbol Gradients | Wordmark Color | Background / Canvas | Contrast Ratio |
|---|---|---|---|---|
| **Dark Mode** | Top-left `#c084fc` &rarr; `#a855f7` &rarr; `#8b5cf6` &rarr; base `#6d28d9` + white specular ridge highlight | Pure White `#ffffff` | `#09090d` (Obsidian) | **12.4:1 (AAA)** |
| **Light Mode** | Top-left `#733ffa` &rarr; `#6428f5` &rarr; `#5518e0` &rarr; base `#450fc8` (rich royal violet) | Deep Espresso-Slate `#1c1917` | `#f9f8f6` (Cashmere Alabaster) | **8.1:1 (AAA)** |
| **System Mode** | Automatically tracks OS light/dark state via `prefers-color-scheme` | Dynamic `text-stone-900` / `text-white` | Dynamic canvas | **AAA in both states** |
| **Mono Black** | Solid `#000000` | Solid `#000000` | White / Paper / Fax | **21.0:1 (AAA)** |
| **Mono White** | Solid `#ffffff` | Solid `#ffffff` | Dark / Photography | **21.0:1 (AAA)** |

---

## 4. Master Asset Inventory & Repository Locations

### A. Pure Vector Source SVGs (`public/brand/` and `apps/edclipse-desktop/public/brand/`)
1. `edclipse-symbol-dark.svg` — Standalone dark symbol with specular ridge (100×100)
2. `edclipse-symbol-light.svg` — Standalone light symbol with saturated edge (100×100)
3. `edclipse-symbol-mono-black.svg` — Standalone solid black symbol (100×100)
4. `edclipse-symbol-mono-white.svg` — Standalone solid white symbol (100×100)
5. `edclipse-horizontal-dark.svg` — Horizontal lockup with wordmark & tagline (320×80)
6. `edclipse-horizontal-light.svg` — Horizontal lockup for light mode (320×80)
7. `edclipse-stacked-dark.svg` — Stacked lockup with centered symbol (240×180)
8. `edclipse-stacked-light.svg` — Stacked lockup for light mode (240×180)
9. `edclipse-app-icon-dark.svg` — Squircle app icon with radial cosmic glow (512×512)
10. `edclipse-app-icon-light.svg` — Squircle app icon for light backgrounds (512×512)

### B. High-Resolution Raster Assets (`public/`)
- `favicon-16x16.png` (16×16)
- `favicon-32x32.png` (32×32)
- `favicon-48x48.png` (48×48)
- `favicon.ico` (Multi-resolution container: 16, 32, 48, 128, 256)
- `apple-touch-icon.png` (180×180)
- `android-chrome-128x128.png` (128×128)
- `android-chrome-192x192.png` (192×192)
- `android-chrome-256x256.png` (256×256)
- `android-chrome-512x512.png` (512×512)
- `maskable-icon-512x512.png` (512×512 with safe-zone padding)
- `site.webmanifest` (PWA manifest referencing Horizon E icons)
- `brand/edclipse-og-preview.png` (1200×630 Open Graph social card)

### C. Next.js 13+ App Router Auto-Metadata Assets (`src/app/`)
- `src/app/icon.svg` — Master SVG icon
- `src/app/favicon.ico` — Master multi-resolution ICO
- `src/app/apple-icon.png` — 180×180 Apple Touch Icon
- `src/app/opengraph-image.png` — 1200×630 Social preview card

### D. Windows Desktop Native Assets (`apps/edclipse-desktop/src-tauri/icons/`)
- `32x32.png` — Taskbar icon
- `128x128.png` — Start Menu icon
- `128x128@2x.png` — 256×256 High-DPI icon
- `icon.png` — 512×512 Master application icon
- `icon.ico` — Native Windows multi-resolution icon container (16, 32, 48, 128, 256)

---

## 5. Centralized Reusable Component Architecture

### Web Component: `src/components/brand/EdclipseLogo.tsx`
- **Usage:**
  ```tsx
  import { EdclipseLogo, HorizonESymbol } from "@/components/brand/EdclipseLogo";

  // Header lockup (auto theme)
  <EdclipseLogo size="sm" showTagline={false} />

  // Admin console with subtitle
  <EdclipseLogo size="md" subtitle="ADMIN CONSOLE" />

  // Stacked lockup on login page
  <EdclipseLogo layout="stacked" size="lg" showTagline />

  // Standalone symbol
  <HorizonESymbol size={28} theme="auto" />
  ```

### Desktop Component: `apps/edclipse-desktop/src/components/brand/DesktopLogo.tsx`
- **Usage:**
  ```tsx
  import { DesktopLogo, DesktopSymbol } from "./brand/DesktopLogo";

  // Sidebar brand icon (replaces old amber sparkles placeholder)
  <DesktopSymbol size={22} />
  ```

---

## 6. Verification & Test Summary

- **TypeScript Compilation:** 0 errors across root Next.js (`tsc --noEmit`) and desktop app.
- **Desktop Vitest Suite:** 14/14 test files passed, 144/144 assertions passed.
- **Security & Financial Invariance:** 46/46 security tests passed; zero modifications to auth, RBAC, payments, or APIs.
- **Playwright Visual Verification:** 6 dual-theme proof screenshots captured and verified in `prototypes/brand-horizon-e/screenshots/`.

---
*Authored under Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance).*
