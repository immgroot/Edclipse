# Edclipse Motion & Microinteraction Specification

**Document Type:** Technical Motion & Interaction Polish Specification  
**Status:** `DRAFT — AWAITING FOUNDER APPROVAL (EXPLORATION PHASE)`  
**Phase:** 2.8 — Universal Platform UI/UX Redesign & Design System Architecture  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Foundational Decisions:** `DEC-013` (Universal Redesign), `DEC-015` (Mandatory Motion & Polish Scope)  
**Target Environments:** Web Application (Next.js) & Windows Desktop Control Center (Tauri v2)  

---

> [!IMPORTANT]
> **GOVERNANCE NOTICE UNDER RULE 18:**
> Motion is a first-class citizen of the Edclipse design system (`DEC-015`). This specification establishes the timing tokens, easing curves, interaction choreography, and reduced-motion standards. **Zero production application code or dependencies may be modified until the founder reviews and approves the accompanying mockups and prototypes.**

---

## 1. Executive Motion Principles & Philosophy

At Edclipse, animation is never decorative fluff—it is **functional communication**. Motion communicates state transitions, spatial hierarchy, operational progress, and tactile responsiveness.

### Inviolable Motion Invariants:
1. **Restrained & Professional:** Animations must feel snappy, precise, and premium (reminiscent of macOS, Apple Pro hardware, and Linear.app).
2. **Zero Bouncing or Cartoon Physics:** Elastic bounces, spring oscillations, and dramatic rotational spins are **strictly forbidden**.
3. **Zero Distraction During Study:** Video playback surfaces and lecture note reading spaces must remain calm. Perpetual ambient loops and distracting pulses during video lectures are banned.
4. **Zero Layout Shifts (CLS):** Transitions must never alter document flow dimensions, induce scroll jumps, or cause elements to reflow unexpectedly.
5. **GPU Acceleration Only:** Animations must exclusively animate `transform`, `opacity`, and `filter` to leverage GPU compositing and maintain 60–120 FPS on standard hardware.
6. **Accessibility First (`prefers-reduced-motion`):** When the operating system requests reduced motion, all spatial translations collapse to immediate or simple opacity crossfades.

---

## 2. Motion Timing Tokens & Duration Scale

| Token Name | Duration | Typical Application | UX Rationale |
|---|---|---|---|
| `--motion-instant` | **80ms – 100ms** | Button `:active` press, checkbox/radio toggle, tab click | Immediate physical feedback to user action |
| `--motion-quick` | **120ms – 150ms** | Hover state background shift, focus ring expansion, badge pulse | Snappy visual confirmation without perceived lag |
| `--motion-medium` | **180ms – 220ms** | Dropdown menus, tooltips, accordion expand/collapse, popovers | Smooth unfolding that feels intentional |
| `--motion-deliberate`| **250ms – 300ms** | Modals, slide-out inspector drawers, full-screen sheets | Spatial transitions establishing context and depth |
| `--motion-ambient` | **1500ms** | Skeleton shimmer pulse, live SSE connection heartbeat | Calm background rhythm; non-intrusive |

---

## 3. Easing Curves & Mathematical Bezier Tokens

| Easing Token | Cubic-Bezier Curve | CSS Definition | Intended Role |
|---|---|---|---|
| `--ease-standard` | `cubic-bezier(0.2, 0.0, 0.0, 1.0)` | `cubic-bezier(0.2, 0, 0, 1)` | Default decelerated motion; brisk entry, smooth stop |
| `--ease-entrance` | `cubic-bezier(0.0, 0.0, 0.2, 1.0)` | `cubic-bezier(0, 0, 0.2, 1)` | Elements entering the viewport (modals, drawers) |
| `--ease-exit` | `cubic-bezier(0.4, 0.0, 1.0, 1.0)` | `cubic-bezier(0.4, 0, 1, 1)` | Elements leaving the viewport (closing popovers) |
| `--ease-linear` | `linear` | `linear` | Progress bars, continuous timers, spinners |

---

## 4. Microinteractions & Component Choreography

### 4.1 Tactile Button Physics
Buttons provide physical, haptic-like tactile feedback through micro-translations:
```css
.btn-tactile {
  transition: transform var(--motion-instant) var(--ease-standard),
              background-color var(--motion-quick) var(--ease-standard),
              box-shadow var(--motion-quick) var(--ease-standard);
}
.btn-tactile:hover {
  /* Subtle lift & ambient shadow */
  box-shadow: var(--shadow-sm);
}
.btn-tactile:active {
  /* Physical 1px depression */
  transform: translateY(1px);
}
.btn-tactile:focus-visible {
  /* Crisp 2px offset ring */
  outline: none;
  box-shadow: 0 0 0 2px var(--surface-canvas), 0 0 0 4px var(--brand-primary);
}
```

### 4.2 Interactive Overlays (Modals, Sheets & Drawers)
- **Modal Entry:** Backdrop fades in from `opacity: 0` to `opacity: 0.6` over 200ms (`--ease-entrance`). Modal panel scales up subtly from `scale(0.97)` to `scale(1.0)` and translates from `translateY(8px)` to `translateY(0)` over 250ms.
- **Modal Exit:** Modal scales down to `scale(0.98)` and fades out over 150ms (`--ease-exit`).
- **Forensic Inspector Drawer (Desktop Audit Explorer):**
  - Slides in horizontally from the right viewport edge (`translateX(100%)` to `translateX(0)`) over 280ms (`--ease-entrance`).
  - Scroll lock on background table prevents scroll bleeding.
  - `Escape` key immediately triggers reverse slide-out.

### 4.3 Chapter Syllabus Accordion (`/learn/*`)
- Chevron icon rotates smoothly 180 degrees over 180ms (`transform: rotate(180deg)`).
- Collapsible content panel expands smoothly using CSS grid height interpolation (`grid-template-rows: 0fr -> 1fr`) to prevent layout jump.

### 4.4 Trimodal Theme Switch Transition
- When the user toggles between Light and Dark mode, the document does NOT flash or execute a heavy whole-page fade.
- Key surfaces (`background-color`, `border-color`, and `color`) transition smoothly over 180ms (`transition: background-color 180ms var(--ease-standard), border-color 180ms var(--ease-standard)`).
- Instant switch during startup ensures zero FOUC before hydration.

---

## 5. Reduced-Motion & Accessibility Architecture

Under WCAG 2.1 Criterion 2.3.3 (Animation from Interactions) and Windows 11 Accessibility standards:

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
  
  /* Fallback to simple opacity crossfade where state clarity requires transition */
  .modal-overlay,
  .drawer-panel,
  .dropdown-menu {
    transition: opacity 100ms linear !important;
    transform: none !important;
  }
}
```

### Verification Protocol:
1. Toggle "Show animations in Windows" in Windows 11 Accessibility Settings -> System confirms all spatial translations are bypassed immediately.
2. Full keyboard tab navigation through all menus and modals with visible focus retained.

---
*Status: DRAFT AWAITING FOUNDER APPROVAL UNDER RULE 18. ZERO PRODUCTION APPLICATION CODE MODIFIED.*
