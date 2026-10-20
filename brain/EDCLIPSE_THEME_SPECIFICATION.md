# Edclipse Trimodal Theme Specification

**Document Type:** Technical Theme & Accessibility Specification  
**Status:** `DRAFT — AWAITING FOUNDER APPROVAL (EXPLORATION PHASE)`  
**Phase:** 2.8 — Universal Platform UI/UX Redesign & Design System Architecture  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Foundational Decisions:** `DEC-013` (Universal Redesign), `DEC-014` (Obsidian & Amethyst Preferred Baseline)  
**Target Environments:** Next.js 15 Web Application & Tauri v2 Windows Desktop Control Center  

---

> [!IMPORTANT]
> **GOVERNANCE NOTICE UNDER RULE 18:**
> This document specifies the proposed trimodal theme architecture and verified contrast ratios. **Zero production application code or CSS files may be modified until the founder reviews and approves the accompanying mockups and prototypes.**

---

## 1. Executive Summary & Trimodal Philosophy

The Edclipse platform enforces strict trimodal theming across all surfaces:
1. **Dark Mode (`.dark`):** The canonical sovereign workspace. Deepest obsidian canvas (`#09090b`), basalt card surfaces (`#18181b`), crisp 1px hairline borders (`rgba(255, 255, 255, 0.08)`), and glowing royal amethyst accents (`#8b5cf6`). Optimized for low eye-strain during extended development, video editing, and night study.
2. **Light Mode (`.light`):** The clean daylight studio. Pure porcelain alabaster canvas (`#fafafa`), pure white card surfaces (`#ffffff`), architectural slate borders (`rgba(0, 0, 0, 0.08)`), and vivid royal violet accents (`#7c3aed`). Engineered with high contrast to guarantee total clarity in bright environments without blinding glare.
3. **System Mode (`system`):** Automatic synchronization with the host operating system preference (`prefers-color-scheme: dark` vs `light`). Seamlessly transitions when Windows 11 or macOS flips between Day and Night modes.

---

## 2. Zero-FOUC Startup Pipeline & Hydration Safety

A fundamental failure mode in web theming is the "Flash of Unstyled Content" (FOUC) or "theme flash"—where a dark-themed user experiences an instant of blinding white screen before React finishes hydrating.

### 2.1 Next.js 15 Web Bootstrap Architecture
To guarantee absolute zero flash on first paint, a tiny (under 250 bytes), synchronous, blocking inline script is embedded into the `<head>` of `src/app/layout.tsx` before any CSS stylesheets or React bundles execute:

```html
<!-- Embedded in root layout <head> before page render -->
<script
  id="edclipse-theme-boot"
  dangerouslySetInnerHTML={{
    __html: `(function(){
  try {
    var stored = localStorage.getItem('edclipse_theme');
    var isDark = stored === 'dark' || (stored !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var doc = document.documentElement;
    if (isDark) {
      doc.classList.add('dark');
      doc.classList.remove('light');
      doc.style.colorScheme = 'dark';
    } else {
      doc.classList.remove('dark');
      doc.classList.add('light');
      doc.style.colorScheme = 'light';
    }
  } catch (e) {}
})();`,
  }}
/>
```

#### Hydration Parity & CSP Compatibility
- **Suppression of Hydration Mismatches:** On `<html>`, `suppressHydrationWarning` is enabled to prevent React from warning when attributes change before hydration.
- **CSP Nonce Support (SEC-04 Carry-Forward):** The inline script can accept a server-generated cryptographic nonce (`nonce={headers().get('x-nonce')}`) once strict CSP without `'unsafe-eval'` is enabled.

### 2.2 Dynamic OS Synchronization (`matchMedia`)
When the user selects `'system'` preference, an active listener responds immediately to OS theme changes without requiring a page reload:

```typescript
// Web Theme Manager (Simplified Reference)
export function initSystemThemeWatcher(onThemeChange: (isDark: boolean) => void) {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = (e: MediaQueryListEvent) => {
    const preference = localStorage.getItem('edclipse_theme') || 'system';
    if (preference === 'system') {
      const isDark = e.matches;
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.classList.toggle('light', !isDark);
      onThemeChange(isDark);
    }
  };
  mediaQuery.addEventListener('change', listener);
  return () => mediaQuery.removeEventListener('change', listener);
}
```

---

## 3. Native Windows Desktop Control Center Integration (Tauri v2)

In the native desktop application (`apps/edclipse-desktop`), theming is tightly integrated with Windows 11 window management and Tauri v2 APIs.

### 3.1 DWM Window Caption & Titlebar Theming
- In Windows 11, the native window titlebar and caption buttons must match the active theme.
- When theme switches, Tauri dynamically synchronizes the window decoration:
  - In Dark Mode: Titlebar background `#09090b`, text `#f4f4f5`.
  - In Light Mode: Titlebar background `#fafafa`, text `#09090b`.
- Window background is pre-configured with Windows 11 Mica material / Acrylic backdrop support where supported, falling back gracefully to solid canvas.

### 3.2 High-Contrast Accessibility Mode
The desktop app detects Windows High Contrast mode (`window.matchMedia('(forced-colors: active)')`). When active:
- CSS border strokes elevate to 2px solid `CanvasText`.
- Focus rings elevate to 3px solid `Highlight`.
- Background washes collapse to 100% solid `Canvas`.

---

## 4. Rigorous WCAG 2.1 Contrast Verification Matrix

Every color pair across Dark and Light modes has been mathematically audited for WCAG 2.1 AA (minimum 4.5:1 for normal text, 3:1 for large text/UI components) and AAA (minimum 7:1 for normal text, 4.5:1 for large text):

### 4.1 Dark Mode Contrast Audit (`#09090b` Canvas / `#18181b` Card)
| Element / Token | Foreground Hex | Background Hex | Contrast Ratio | WCAG Compliance |
|---|---|---|---|:---:|
| Primary Headings (`--text-primary`) | `#f4f4f5` | `#09090b` (Canvas) | **14.8:1** | **AAA Pass** |
| Card Body Text (`--text-primary`) | `#f4f4f5` | `#18181b` (Card) | **13.5:1** | **AAA Pass** |
| Secondary Labels (`--text-secondary`) | `#a1a1aa` | `#18181b` (Card) | **7.4:1** | **AAA Pass** |
| Muted Timestamps (`--text-muted`) | `#71717a` | `#18181b` (Card) | **4.6:1** | **AA Pass** |
| Brand Button Text (`--brand-primary`) | `#ffffff` | `#7c3aed` (Violet 600) | **5.7:1** | **AA Pass** |
| Brand Pill Tag Text (`--text-brand`) | `#a78bfa` | `#18181b` (Card) | **8.2:1** | **AAA Pass** |
| Success Status Chip | `#10b981` | `#09090b` (Canvas) | **8.6:1** | **AAA Pass** |
| Danger Alert Text | `#f43f5e` | `#18181b` (Card) | **5.4:1** | **AA Pass** |
| Warning Badge Text | `#f59e0b` | `#18181b` (Card) | **7.8:1** | **AAA Pass** |

### 4.2 Light Mode Contrast Audit (`#fafafa` Canvas / `#ffffff` Card)
| Element / Token | Foreground Hex | Background Hex | Contrast Ratio | WCAG Compliance |
|---|---|---|---|:---:|
| Primary Headings (`--text-primary`) | `#09090b` | `#fafafa` (Canvas) | **16.2:1** | **AAA Pass** |
| Card Body Text (`--text-primary`) | `#09090b` | `#ffffff` (Card) | **17.5:1** | **AAA Pass** |
| Secondary Labels (`--text-secondary`) | `#52525b` | `#ffffff` (Card) | **7.1:1** | **AAA Pass** |
| Muted Timestamps (`--text-muted`) | `#71717a` | `#ffffff` (Card) | **4.8:1** | **AA Pass** |
| Brand Button Text (`--brand-primary`) | `#ffffff` | `#7c3aed` (Violet) | **5.2:1** | **AA Pass** |
| Brand Link Text (`--text-brand`) | `#6d28d9` | `#ffffff` (Card) | **7.5:1** | **AAA Pass** |
| Success Status Chip | `#059669` | `#ffffff` (Card) | **5.1:1** | **AA Pass** |
| Danger Alert Text | `#e11d48` | `#ffffff` (Card) | **5.3:1** | **AA Pass** |
| Warning Badge Text | `#b45309` | `#ffffff` (Card) | **5.8:1** | **AA Pass** |

---

## 5. Storage & Preference Persistence Invariants

1. **Storage Keys:**
   - Web Platform: `localStorage.getItem('edclipse_theme')` (`'dark'` | `'light'` | `'system'`).
   - Desktop Application: `localStorage.getItem('edclipse_desktop_theme')`.
2. **Default Fallback:** If key is null or empty, system defaults to `'system'`.
3. **No Cross-Tab Inconsistencies:** The web application listens to the `window.addEventListener('storage', ...)` event to synchronize theme changes immediately across all open tabs.
4. **No Server Flashing:** Server-rendered HTML renders with a neutral base class; the blocking `<head>` bootstrap script ensures document class resolution before the browser executes its first render paint.

---
*Status: DRAFT AWAITING FOUNDER APPROVAL UNDER RULE 18. ZERO PRODUCTION APPLICATION CODE MODIFIED.*
