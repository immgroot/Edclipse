# EDCLIPSE — PHASE 2.8 BATCH 1 IMPLEMENTATION PLAN

**Project:** Edclipse  
**Phase:** 2.8 — UI/UX Refinement & Design System Quality  
**Batch:** Batch 1 — Core Design Primitives & Desktop Brand Parity  
**Status:** `AWAITING FOUNDER AUTHORIZATION (RULE 18)`  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Execution Boundary:** **READ-ONLY AUDIT & PLAN — ZERO PRODUCTION CODE MODIFIED**

---

## 1. Executive Summary & Batch 1 Mission

Batch 1 establishes the foundational design primitives and resolves the primary brand parity breach across the platform without altering any page-level layouts or backend API logic.

### Core Objectives of Batch 1
1. **Centralize Web Button Architecture:** Create `src/components/ui/Button.tsx` to eliminate fragmented inline button styling across 49 web routes.
2. **Harmonize Desktop Button Component:** Update `apps/edclipse-desktop/src/components/ui/Button.tsx` to match the exact same 12px standard / 8px compact corner radii, focus rings, and sizing tokens.
3. **Standardize Status Badges:** Provide centralized `Badge.tsx` components in both web and desktop.
4. **Achieve Desktop Brand Parity:** Replace the generic `Sparkles` gradient placeholder in `apps/edclipse-desktop/src/components/Sidebar.tsx` with the official `<EdclipseIcon />` component.
5. **Brand Asset Updates (Pending Logo Approval):** Once founder confirms Concept 1 (*Precision Corona*), update canonical SVG component (`EdclipseLogo.tsx`), browser favicon (`icon.svg`), and Tauri desktop icon bundle (`apps/edclipse-desktop/src-tauri/icons/`).

---

## 2. Affected Files & Component Inventory

| File Path | Nature of Change | Target Surface | Responsibility |
|---|:---:|:---:|---|
| `src/components/ui/Button.tsx` | **NEW FILE** | Web UI Primitives | Centralized button primitive supporting 6 variants (`primary`, `secondary`, `destructive`, `outline`, `ghost`, `link`), 3 sizes (`sm`, `md`, `lg`), loading spinner with `Loader2`, focus rings, and 12px standard / 8px compact radii. |
| `apps/edclipse-desktop/src/components/ui/Button.tsx` | **MODIFIED** | Desktop UI Primitives | Align styling tokens, corner radius (12px standard / 8px compact), and focus-visible rings with web `Button.tsx`. |
| `src/components/ui/Badge.tsx` | **NEW FILE** | Web UI Primitives | Centralized status chip supporting `brand`, `success`, `warning`, `danger`, and `neutral` variants. |
| `apps/edclipse-desktop/src/components/ui/Badge.tsx` | **MODIFIED** | Desktop UI Primitives | Ensure identical variant color mappings and 6px / 8px pill radii. |
| `apps/edclipse-desktop/src/components/Sidebar.tsx` | **MODIFIED** | Desktop Navigation | Replace lines 220–222 generic `Sparkles` gradient box with official `<EdclipseIcon size={24} />` mark. |
| `src/components/brand/EdclipseLogo.tsx` | **MODIFIED** *(Post-Approval)* | Web & Desktop Brand | Update SVG geometry to Concept 1 (*Precision Corona*) with Light & Dark mode contrast formulas. |
| `src/app/icon.svg` | **MODIFIED** *(Post-Approval)* | Web Favicon | Update Next.js app router favicon SVG with snapped Concept 1 geometry. |
| `apps/edclipse-desktop/src-tauri/icons/*` | **REPLACED** *(Post-Approval)* | Windows Native Package | Replace `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.ico`, and `icon.icns` with high-resolution Concept 1 exports. |

---

## 3. Technical Component Specifications

### 3.1 Button Primitive Specification (`Button.tsx`)
```typescript
import React from "react";
import { Loader2 } from "lucide-react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "destructive" | "outline" | "ghost" | "link";
  size?: "sm" | "md" | "lg" | "icon";
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      className = "",
      ...props
    },
    ref
  ) => {
    // 1. Base interactive styles (150ms transition, focus-visible ring, active scale 0.98)
    const baseStyles =
      "inline-flex items-center justify-center font-medium transition-all duration-150 select-none " +
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 " +
      "disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none cursor-pointer";

    // 2. Corner radius & sizing rules (12px standard rounded-xl, 8px compact rounded-lg)
    const sizeStyles = {
      sm: "h-8 px-3 text-xs gap-1.5 rounded-lg", // 8px for compact controls
      md: "h-10 px-4 text-sm gap-2 rounded-xl",   // 12px for standard buttons
      lg: "h-12 px-6 text-base gap-2.5 rounded-xl", // 12px for hero/prominent CTAs
      icon: "h-10 w-10 p-2 rounded-xl",
    };

    // 3. Theme-aware variant styles
    const variantStyles = {
      primary:
        "bg-violet-600 hover:bg-violet-500 text-white shadow-sm shadow-violet-600/25 " +
        "active:scale-[0.98] focus-visible:ring-violet-500 focus-visible:ring-offset-zinc-950",
      secondary:
        "bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700/60 " +
        "active:scale-[0.98] focus-visible:ring-zinc-400 focus-visible:ring-offset-zinc-950",
      destructive:
        "bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 " +
        "active:scale-[0.98] focus-visible:ring-rose-500 focus-visible:ring-offset-zinc-950 font-semibold",
      outline:
        "bg-transparent hover:bg-zinc-800/60 text-zinc-300 border border-zinc-700 " +
        "active:scale-[0.98] focus-visible:ring-violet-500 focus-visible:ring-offset-zinc-950",
      ghost:
        "bg-transparent hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 " +
        "active:scale-[0.98] focus-visible:ring-zinc-400",
      link:
        "bg-transparent text-violet-400 hover:text-violet-300 underline-offset-4 hover:underline p-0 h-auto " +
        "focus-visible:ring-violet-500",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading ? "true" : undefined}
        className={`${baseStyles} ${sizeStyles[size]} ${variantStyles[variant]} ${className}`}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        <span>{children}</span>
        {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);
Button.displayName = "Button";
```

---

## 4. Testing & Verification Requirements

To guarantee zero regressions and strict compliance with platform quality standards:

1. **Vitest Unit Test Suite (`tests/unit/components/Button.test.tsx`):**
   - Assertion 1: Renders children correctly.
   - Assertion 2: Applies default variant (`primary`) and size (`md`).
   - Assertion 3: Correctly applies `rounded-xl` to standard sizes (`md`, `lg`) and `rounded-lg` to compact size (`sm`).
   - Assertion 4: Disables button and sets `aria-busy="true"` when `isLoading={true}`.
   - Assertion 5: Renders spinning `Loader2` during loading state.
   - Assertion 6: Disables button and prevents clicks when `disabled={true}`.
   - Assertion 7: Renders `leftIcon` and `rightIcon` slots.
   - Assertion 8: Preserves custom `className` overrides without breaking base classes.
   - Assertion 9: Forwards `ref` correctly to the underlying HTML button element.
   - Assertion 10: Includes accessible `focus-visible` ring classes across all variants.
2. **Accessibility Audit (axe-core):**
   - Run automated axe-accessibility check on rendered button variants in Dark and Light themes.
   - Verify minimum contrast ratio &gt; 4.5:1 for text against button background.
   - Verify keyboard tab-order and focus visibility.
3. **Desktop Unit Tests:**
   - Execute `npm run test:unit` in `apps/edclipse-desktop/` ensuring 144/144 tests pass.
4. **Full Production Builds:**
   - Run `npm run build` (Next.js full-stack) to guarantee 0 TypeScript errors and clean bundle output.
   - Run desktop frontend Vite build to ensure 0 asset or typing errors.

---

## 5. Regression Risks & Mitigation Matrix

| Potential Risk | Severity | Root Cause | Preventive Mitigation Strategy |
|---|:---:|---|---|
| **Click Handler Detachment** | Low | Custom component wrapping native button | Component uses `React.forwardRef` and passes through all native `HTMLButtonElement` attributes (`onClick`, `type`, `form`, etc.). |
| **Layout Shift on Form Submit** | Low | Spinner insertion expanding button width | Button uses fixed height (`h-10`, `h-8`) and standard gap spacing; spinner replaces left icon or prepends text without resizing container. |
| **Desktop IPC or Style Bleed** | Low | Shared CSS token differences | Desktop uses isolated Tailwind configuration (`apps/edclipse-desktop/tailwind.config.js`); styles are verified locally in Vite dev server before commit. |
| **High-DPI Taskbar Blurring** | Low | Scaling raster icons | Windows `.ico` bundle will include multi-resolution mipmaps (16, 24, 32, 48, 64, 128, 256px); desktop sidebar uses clean vector SVG. |

---

## 6. Rollback & Backout Strategy

1. **Atomic Branch Isolation:** Batch 1 will be implemented on a dedicated feature branch (`feat/phase-2-8-batch-1-primitives`) branched cleanly from `design/phase-2-8-ui-ux-exploration`.
2. **Zero Database / Schema Dependency:** Batch 1 touches strictly UI presentation primitives. There are zero database migrations, zero API endpoint changes, and zero environment variable modifications.
3. **Instant Revert Runbook:**
   ```bash
   # In the event of an unforeseen regression:
   git checkout design/phase-2-8-ui-ux-exploration
   git branch -D feat/phase-2-8-batch-1-primitives
   # Clean working tree restored within 5 seconds
   ```

---

## 7. Batch 1 Execution Checklist (Gated Behind Founder Sign-Off)

- [ ] **Step 1:** Founder explicitly approves Logo Concept (Concept 1 *Precision Corona* or other).
- [ ] **Step 2:** Founder explicitly authorizes commencement of Batch 1 implementation.
- [ ] **Step 3:** Create `src/components/ui/Button.tsx` and `src/components/ui/Badge.tsx`.
- [ ] **Step 4:** Harmonize desktop `Button.tsx` and `Badge.tsx`.
- [ ] **Step 5:** Replace `Sparkles` gradient placeholder in `apps/edclipse-desktop/src/components/Sidebar.tsx` with `<EdclipseIcon />`.
- [ ] **Step 6:** Export and update brand assets (`EdclipseLogo.tsx`, `icon.svg`, Tauri `.ico`/PNGs).
- [ ] **Step 7:** Run full Vitest unit test battery and accessibility checks.
- [ ] **Step 8:** Run Next.js and desktop Vite production builds.
- [ ] **Step 9:** Commit, push, and submit Batch 1 review report for founder sign-off before Batch 2.

---
*Status: IMPLEMENTATION PLAN READY. GATED BEHIND FOUNDER APPROVAL UNDER RULE 18. ZERO PRODUCTION CODE MODIFIED.*
