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

### `DEC-014`: Preferred Visual Exploration Foundation (Direction 1 + Refinements)
- **Date:** October 20, 2026
- **Status:** **`CONFIRMED (FOUNDER DIRECTIVE)`** (Exploration baseline; final mockup approval pending)
- **Decision:** Direction 1 (**Obsidian & Amethyst**) is approved as the preferred visual foundation for further design exploration across the platform.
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

## 2. Open Design & Architectural Decisions

| Decision ID | Domain | Topic | Context & Current Status | Status |
|:---:|---|---|---|:---:|
| **`OPEN-DEC-09`** | Video Delivery / Security | Bunny Stream Forensic Watermarking vs Custom HLS Playback | Investigate Bunny's supported features, signed streams, fullscreen overlays, and player controls before deciding playback architecture. Neither DOM watermark nor custom player guarantees copy protection. | **`OPEN`** |
| **`OPEN-DESIGN-01`** | Typography Licensing | Web Font Hosting vs System Font Stack | Finalize whether to self-host *Cabinet Grotesk* and *Newsreader* WOFF2 files within the repository or rely on system fallback grotesque/serif fonts to minimize bundle impact. | **`OPEN`** |
| **`OPEN-DESIGN-02`** | Desktop Materials | Windows 11 Mica vs Acrylic vs Solid Canvas | Benchmark GPU power consumption of Tauri v2 Mica window backdrop on laptops vs solid `#09090b` canvas. | **`OPEN`** |

---
*Status: DRAFT AWAITING FOUNDER APPROVAL UNDER RULE 18. ZERO PRODUCTION APPLICATION CODE MODIFIED.*
