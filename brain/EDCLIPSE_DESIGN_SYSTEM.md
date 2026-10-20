# Edclipse Design System Specification (Canonical Foundation)

**Document Type:** Living Design System Specification & Token Architecture  
**Status:** `DRAFT — AWAITING FOUNDER APPROVAL (EXPLORATION PHASE)`  
**Phase:** 2.8 — Universal Platform UI/UX Redesign & Design System Architecture  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Foundational Decisions:** `DEC-013` (Universal Redesign Mandate), `DEC-014` (Obsidian & Amethyst Preferred Baseline), `DEC-015` (Mandatory Motion Scope)  
**Target Surfaces:** Edclipse Web (Storefront, Learning Space, 20 Admin Consoles) & Windows Desktop Control Center (21 Views)  

---

> [!IMPORTANT]
> **GOVERNANCE NOTICE UNDER RULE 18:**
> This document represents the proposed canonical design system draft based on the founder's preferred exploration direction (`DEC-014`). All tokens, color scales, component states, and motion values are provisional design drafts. **Zero production application code, styles, or dependencies may be modified until the founder explicitly reviews and approves the accompanying mockups and prototypes.**

---

## 1. System Vision & The Three-Pillar Aesthetic

The Edclipse design system unifies the entire platform under **one cohesive visual and interaction identity** while honoring the unique operational needs of each platform zone:

```mermaid
flowchart TD
    subgraph CoreFoundation ["Core Foundation: Direction 1 (Obsidian & Amethyst)"]
        BaseColors["Deep Obsidian (#09090b) / Crisp Porcelain (#fafafa)"]
        BrandAccent["Royal Amethyst (#8b5cf6) & Vivid Violet (#7c3aed)"]
        HairlineBorders["1px Precision Hairline Borders (rgba 0.08)"]
        TactileControls["Tactile Button Physics (1px press, offset focus rings)"]
    end

    subgraph RefinementA ["Workstation Refinement: Direction 2 Density"]
        AdminTables["Compact 32px Table Rows & Monospace Hex/IDs"]
        ForensicLedger["Tamper-Evident Diff Drawers & Status LEDs"]
        DesktopTitlebar["Native Windows 11 Fluent Framing & Mica"]
    end

    subgraph RefinementB ["Curriculum Refinement: Direction 3 Comfort"]
        LongFormReading["Warm Reading Backgrounds & 65-char Line Lengths"]
        Transcripts["Refined Serif Lecture Titles & Subtitle Pacing"]
        CalmSpace["Zero-Distraction Video Focus & Clean Progress Rail"]
    end

    CoreFoundation --> RefinementA
    CoreFoundation --> RefinementB
```

### The Three Operational Pillars:
1. **The Storefront & Discovery Gateway (Inviting & Sovereign):** High-contrast typography, refined Amethyst highlights, elegant course cards with crisp 1px borders, and clear value proposition metrics.
2. **The Student Learning Space (Calm & Focused):** Low-fatigue viewing canvas, distraction-free video player framing, comfortable transcript and syllabus reading typography, and fluid progress indicators.
3. **The Admin & Desktop Workstations (Dense & Forensic):** Maximum information throughput, compact 32px table rows, monospace metadata chips, pulsing live indicators, and instant keyboard shortcuts.

---

## 2. Design Token Architecture & CSS Variable Mappings

The design system is implemented via **semantic CSS custom properties** (`var(--token)`) declared at the root level. This completely replaces the legacy `!important` utility-inversion anti-pattern.

### 2.1 Surface & Background Tokens
| Token Name | Dark Mode (`.dark`) | Light Mode (`.light`) | WCAG Role & Usage |
|---|---|---|---|
| `--surface-canvas` | `#09090b` (Obsidian) | `#fafafa` (Porcelain Alabaster) | Window / Viewport Root Canvas |
| `--surface-raised` | `#121215` (Obsidian Glass) | `#ffffff` (Pure White) | Navigation Rails, Toolbars, Headers |
| `--surface-card` | `#18181b` (Basalt Stone) | `#ffffff` (Card Surface) | Content Cards, Data Tables, Panels |
| `--surface-overlay` | `#222227` (Elevated Panel) | `#f4f4f5` (Layered Sheet) | Modals, Dropdowns, Hover Tooltips |
| `--surface-inset` | `#0f0f12` (Recessed Inset) | `#f1f5f9` (CAD Mist) | Code blocks, Search inputs, Timelines |
| `--surface-accent-muted`| `rgba(139, 92, 246, 0.12)`| `rgba(124, 58, 237, 0.08)`| Highlighted table rows, active nav items |

### 2.2 Text & Content Tokens
| Token Name | Dark Mode (`.dark`) | Light Mode (`.light`) | Contrast Ratio (vs Surface) |
|---|---|---|---|
| `--text-primary` | `#f4f4f5` (Zinc 100) | `#09090b` (Zinc 950) | **14.8:1 (AAA)** / **16.2:1 (AAA)** |
| `--text-secondary` | `#a1a1aa` (Zinc 400) | `#52525b` (Zinc 600) | **7.4:1 (AAA)** / **7.1:1 (AAA)** |
| `--text-muted` | `#71717a` (Zinc 500) | `#71717a` (Zinc 500) | **4.6:1 (AA)** / **4.8:1 (AA)** |
| `--text-inverse` | `#09090b` (Obsidian) | `#ffffff` (White) | High-contrast badges and inverse buttons |
| `--text-brand` | `#a78bfa` (Light Amethyst) | `#6d28d9` (Deep Royal Violet) | **8.2:1 (AAA)** / **7.5:1 (AAA)** |

### 2.3 Stroke & Border Tokens
| Token Name | Dark Mode (`.dark`) | Light Mode (`.light`) | Intended Use |
|---|---|---|---|
| `--stroke-subtle` | `rgba(255, 255, 255, 0.05)` | `rgba(0, 0, 0, 0.05)` | Subtle dividers, secondary table lines |
| `--stroke-base` | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.08)` | 1px card borders, standard panel edges |
| `--stroke-strong` | `rgba(255, 255, 255, 0.16)` | `rgba(0, 0, 0, 0.16)` | Active input borders, focused containers |
| `--stroke-brand` | `#8b5cf6` (Amethyst) | `#7c3aed` (Royal Violet) | Active tabs, selected cards, focus rings |

### 2.4 Brand & Feedback Tokens
| Token Name | Dark Mode (`.dark`) | Light Mode (`.light`) | Semantic Role |
|---|---|---|---|
| `--brand-primary` | `#7c3aed` (Vivid Violet) | `#7c3aed` (Vivid Violet) | Primary CTAs, Key Highlights (5.7:1 WCAG AA text contrast) |
| `--brand-hover` | `#7c3aed` (Deep Violet) | `#6d28d9` (Deep Royal) | Hover state for primary buttons |
| `--brand-active` | `#6d28d9` (Iris Amethyst) | `#5b21b6` (Midnight Violet) | Pressed state for primary buttons |
| `--status-success` | `#10b981` (Emerald) | `#059669` (Deep Emerald) | 200 OK, Verified, Validated |
| `--status-warning` | `#f59e0b` (Amber) | `#d97706` (Industrial Amber) | Stale sessions, Warning alerts |
| `--status-danger` | `#f43f5e` (Rose) | `#e11d48` (Vivid Crimson) | Critical Alarms, Blocked, Revoked |
| `--status-info` | `#0ea5e9` (Ice Cyan) | `#0284c7` (Deep Cerulean) | Informational tags, live SSE pulse |

---

## 3. Typography Scale & Hierarchy

The typographic system combines modern geometric grotesques for display, neutral workhorse sans-serif for interface controls, and monospace tabular fonts for telemetry and financial figures.

### 3.1 Font Families
- **Display & Headings:** `var(--font-heading)` — *Cabinet Grotesk* (Fallback: `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`).
- **Body & Interface:** `var(--font-sans)` — *Inter* (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`).
- **Code, Telemetry & IDs:** `var(--font-mono)` — *JetBrains Mono* (`"Cascadia Code", "Fira Code", monospace`) with `tabular-nums`.
- **Editorial Syllabus & Reading (Direction 3 Refinement):** `var(--font-serif)` — *Newsreader* or *Fraunces* (Fallback: `Georgia, serif`) used selectively for lecture titles and transcript reading.

### 3.2 Scale & Leading
| Size Token | Font Size | Line Height | Letter Spacing | Suggested Usage |
|---|---|---|---|---|
| `--text-2xs` | 11px (0.6875rem) | 14px | `+0.02em` | Monospace timestamps, memory indicators |
| `--text-xs` | 12px (0.75rem) | 16px | `+0.01em` | Table column headers, badge labels |
| `--text-sm` | 14px (0.875rem) | 20px | `0` | Standard UI controls, inputs, body text |
| `--text-base` | 16px (1rem) | 24px | `-0.01em` | Primary body copy, course descriptions |
| `--text-lg` | 18px (1.125rem) | 28px | `-0.015em` | Subsection titles, card headers |
| `--text-xl` | 20px (1.25rem) | 28px | `-0.02em` | Section headings, modal titles |
| `--text-2xl` | 24px (1.5rem) | 32px | `-0.025em` | Page headers, view titles |
| `--text-3xl` | 30px (1.875rem) | 36px | `-0.03em` | Storefront feature titles |
| `--text-4xl` | 36px (2.25rem) | 42px | `-0.035em` | Hero showcase display headings |

---

## 4. Spacing Scale, Grids & Radii

### 4.1 Spacing Scale (4px Base Grid)
| Token | Pixels | Rem | Typical Application |
|---|---|---|---|
| `--space-1` | 4px | 0.25rem | Micro-gap between badge dot and text |
| `--space-2` | 8px | 0.5rem | Gap between icon and button label |
| `--space-3` | 12px | 0.75rem | Internal button padding (horizontal) |
| `--space-4` | 16px | 1.0rem | Standard card internal padding |
| `--space-6` | 24px | 1.5rem | Grid gap between cards, section margins |
| `--space-8` | 32px | 2.0rem | Admin view header margins |
| `--space-12`| 48px | 3.0rem | Hero section top/bottom padding |
| `--space-16`| 64px | 4.0rem | Page section vertical spacing |

### 4.2 Corner Radii
| Token | Radius | Application |
|---|---|---|
| `--radius-xs` | 2px | Monospace status pills, table selection checkboxes |
| `--radius-sm` | 4px | Small utility buttons, search input chips |
| `--radius-md` | 6px | Standard buttons, form text inputs, select triggers |
| `--radius-lg` | 8px | Cards, data table containers, inspector panels |
| `--radius-xl` | 12px | Modals, floating dialogs, toast notifications |
| `--radius-full`| 9999px | Avatar rings, circular play buttons, badge pills |

### 4.3 Elevation & Shadows (Ambient + Hairline)
- `--shadow-none`: `none`
- `--shadow-xs`: `0 1px 2px 0 rgba(0, 0, 0, 0.05)`
- `--shadow-sm`: `0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px -1px rgba(0, 0, 0, 0.1)`
- `--shadow-md`: `0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)`
- `--shadow-lg`: `0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)`
- *All elevated surfaces pair shadow with a 1px border stroke (`--stroke-base`).*

---

## 5. Complete Component State Matrix

Every interactive component across Web and Desktop must explicitly handle all eight interaction states:

### 5.1 Primary Button State Matrix
| State | Visual Treatment | CSS Classes / Tokens | Behavior & Physics |
|---|---|---|---|
| **Default** | Amethyst fill, white text, 1px subtle border | `bg-[var(--brand-primary)] text-white border border-[var(--stroke-brand)]` | Static rest state |
| **Hover** | 8% darker amethyst, elevated shadow | `hover:bg-[var(--brand-hover)] shadow-sm` | `transition: background 150ms ease` |
| **Focus-Visible**| 2px offset ring in brand amethyst | `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)] focus-visible:ring-offset-2` | Keyboard tab navigation only |
| **Active / Pressed**| 1px downward translation, deeper shade | `active:translate-y-px active:bg-[var(--brand-active)]` | Immediate tactile feedback |
| **Disabled** | 40% opacity, muted border, no pointer | `disabled:opacity-40 disabled:cursor-not-allowed disabled:pointer-events-none` | Inert; no focus or hover triggers |
| **Loading** | Spinner replaces leading icon; label dimmed | `opacity-80 pointer-events-none` + animated SVG spinner | Actions blocked during in-flight async |
| **Success** | Emerald green fill, checkmark icon | `bg-[var(--status-success)] text-white` | Temporary 1.5s confirmation pulse |
| **Danger / Destructive**| Rose/Crimson fill, white text | `bg-[var(--status-danger)] hover:bg-[#e11d48]` | Double-confirmation dialog required |

### 5.2 Secondary & Outline Button State Matrix
| State | Secondary (Subtle Surface) | Outline (Border Only) | Ghost (Text Only) |
|---|---|---|---|
| **Default** | `bg-[var(--surface-raised)] border border-[var(--stroke-base)] text-[var(--text-primary)]` | `bg-transparent border border-[var(--stroke-strong)] text-[var(--text-primary)]` | `bg-transparent text-[var(--text-secondary)]` |
| **Hover** | `bg-[var(--surface-overlay)] text-[var(--text-primary)]` | `bg-[var(--surface-accent-muted)] border-[var(--stroke-brand)]` | `bg-[var(--surface-raised)] text-[var(--text-primary)]` |
| **Active** | `active:translate-y-px bg-[var(--surface-inset)]` | `active:translate-y-px bg-[var(--surface-raised)]` | `active:translate-y-px bg-[var(--surface-overlay)]` |
| **Focus-Visible**| Ring-2 with 2px offset | Ring-2 with 2px offset | Ring-2 with 2px offset |

### 5.3 Form Inputs & Select Triggers
- **Default:** `bg-[var(--surface-card)] border border-[var(--stroke-base)] text-[var(--text-primary)] placeholder:[var(--text-muted)] rounded-md px-3 py-2 text-sm`
- **Hover:** `border-[var(--stroke-strong)]`
- **Focus:** `border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)] outline-none`
- **Error:** `border-[var(--status-danger)] ring-1 ring-[var(--status-danger)]`
- **Disabled:** `bg-[var(--surface-inset)] opacity-50 cursor-not-allowed`

---

## 6. Ponytail Component Preservation & Extension Strategy

Under the Ponytail Directive, Edclipse will **not** rebuild functional UI components. Instead:
1. **Preserve Logic & Accessibility:** All 36 components documented in `brain/EDCLIPSE_SCREEN_INVENTORY.md` retain their proven keyboard traps, ARIA attributes, and state logic.
2. **Harmonize Class Variance Authority (`cva`):** Update the CSS class definitions in `button.tsx`, `card.tsx`, `input.tsx`, `dialog.tsx`, `sheet.tsx`, `table.tsx`, and `tabs.tsx` to reference our semantic CSS variables.
3. **Parity Across Web & Desktop:** By using identical variable names (`--surface-canvas`, `--surface-card`, etc.), components are 100% interoperable between Next.js and Tauri.

---
*Status: DRAFT AWAITING FOUNDER APPROVAL UNDER RULE 18. ZERO PRODUCTION APPLICATION CODE MODIFIED.*
