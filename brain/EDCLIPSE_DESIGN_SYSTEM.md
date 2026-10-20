# Edclipse Design System Specification (Canonical Foundation)

**Document Type:** Living Design System Specification & Token Architecture  
**Status:** `CONFIRMED FOUNDATION — BATCH 1 SHARED PRIMITIVES IMPLEMENTED (DEC-024)`  
**Phase:** 2.8 — Universal Platform UI/UX Redesign & Design System Architecture  
**Date:** October 20, 2026  
**Governing Rules:** Rule 17 (Documentation Synchronization) & Rule 18 (UI/UX Design System Governance)  
**Foundational Decisions:** `DEC-021` (Sovereign Amethyst Foundation), `DEC-023` (Official Horizon E Brand Identity), `DEC-024` (Batch 1 Shared UI Foundation)  
**Target Surfaces:** Edclipse Web (Storefront, Learning Space, 20 Admin Consoles) & Windows Desktop Control Center (21 Views)  

---

> [!IMPORTANT]
> **GOVERNANCE NOTICE UNDER RULE 18:**
> Phase 2.8 Batch 1 establishes the centralized, reusable UI primitives (`Button`, `Badge`, `Input`, `Textarea`, `Select`, `SearchInput`, `Checkbox`, `Radio`, `Card`, `CourseCardBase`, `Tabs`, `EmptyState`) in `src/components/ui/` and harmonizes tokens across Web and Desktop. The official Horizon E brand identity is merged in `main`. Local verification is complete. Deployment to Contabo VPS and desktop installer publishing remain strictly on hold pending explicit founder authorization.

---

## 1. System Vision & Sovereign Amethyst Aesthetic

The Edclipse design system unifies the entire platform under **Sovereign Amethyst**:

- **Dark Mode:** Deep Sovereign Canvas (`#09090d`), elevated surface (`#12121a`), card surface (`#181824`), subtle borders (`#2d2b42`), vibrant amethyst accents (`#8b5cf6` / `#7c3aed`), and high-contrast text (`#f4f4f5`).
- **Light Mode:** Cashmere Alabaster canvas (`#f9f8f6`), pure white card surfaces (`#ffffff`), elevated surface (`#f2efe9`), warm stone borders (`#e7e5e4`), imperial amethyst accent (`#7c3aed` / `#6d28d9`), and rich warm slate text (`#1c1917` / `#57534e`).
- **Radii Hierarchy (Founder Directive):**
  - Standard controls (buttons, inputs, select triggers): **12px** (`rounded-xl`).
  - Compact controls (badges, small buttons, inner chips): **8px** (`rounded-lg`).
  - Containers & cards: **16px** (`rounded-2xl`).
- **Dimensional Specular Highlight:** Primary buttons feature a subtle top highlight (`border-t border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_6px_rgba(124,58,237,0.28)]`) and tactile micro-press (`active:scale-[0.98]`).
- **WCAG AA Compliance:** White text on violet CTA button achieves **5.7:1** contrast; placeholder text achieves **4.76:1** on white canvas.

---

## 2. Design Token Architecture & CSS Variable Mappings

### 2.1 Surface & Background Tokens
| Token Name | Dark Mode (`.dark`) | Light Mode (`.light`) | WCAG Role & Usage |
|---|---|---|---|
| `--background` / `--bg-app` | `#09090d` (Sovereign Canvas) | `#f9f8f6` (Cashmere Alabaster) | Window / Viewport Root Canvas |
| `--surface` / `--bg-surface` | `#12121a` (Elevated Obsidian) | `#ffffff` (Pure White) | Navigation Rails, Toolbars, Headers |
| `--surface-raised` / `--bg-surface-elevated` | `#181824` (Deep Amethyst Stone) | `#f2efe9` (Warm Alabaster Sheet) | Content Cards, Data Tables, Panels |
| `--surface-border` / `--border-base` | `#2d2b42` (Amethyst Hairline) | `#e7e5e4` (Stone Hairline) | 1px card borders, standard panel edges |
| `--accent` / `--brand-primary` | `#8b5cf6` (Royal Amethyst) | `#7c3aed` (Imperial Violet) | Primary CTAs, active highlights |
| `--accent-hover` / `--brand-hover` | `#7c3aed` (Deep Violet) | `#6d28d9` (Deep Royal) | Hover states |

### 2.2 Corner Radii Standards
| Radius Token | Measurement | Tailwind Class | Application |
|---|---|---|---|
| Compact | 8px | `rounded-lg` | Badges, compact buttons (`sm`), inner chip items |
| Standard | 12px | `rounded-xl` | Buttons (`md`, `lg`), inputs, textareas, selects, search |
| Container | 16px | `rounded-2xl` | Cards, empty states, modals, floating panels |
| Pill | 9999px | `rounded-full` | Radio indicators, status dots, avatar frames |

---

## 3. Implemented Shared UI Primitives (`src/components/ui/`)

1. **`Button`**:
   - Variants: `primary`, `secondary`, `outline`, `ghost`, `destructive` / `danger`, `link`.
   - Sizes: `sm` (32px, 8px radius), `md` (40px, 12px radius), `lg` (48px, 12px radius), `icon`, `icon-sm`.
   - States: hover, focus ring with theme-aware offset, `active:scale-[0.98]`, disabled, `isLoading` with animated spinner, `leftIcon`, `rightIcon`.
2. **`Badge`**:
   - Variants: `brand`, `success`, `warning`, `error`/`danger`, `info`, `neutral`.
   - Membership Tiers: `starter`, `core`, `plus`, `elite`.
   - Sizes: `sm` and `md` (8px radius); optional status dot indicator.
3. **`Input`**:
   - Label, helper text, error message, success state, left icon, right icon (interactive toggle support).
   - Sizes: `md` (40px) and `lg` (48px), 12px radius.
   - Placeholder contrast: `#64748b` (4.76:1 WCAG AA text contrast).
4. **`Textarea`**:
   - Multi-line text input with label, error, helper text, 12px radius, theme-aware focus states.
5. **`Select`**:
   - Dropdown with custom `ChevronDown`, label, error, helper text, 12px radius.
6. **`SearchInput`**:
   - Search icon, clear button ("X"), keyboard shortcut badge (`Ctrl+K`), 12px radius.
7. **`Checkbox` & `Radio`**:
   - Accessible custom controls with `peer sr-only` and `focus-visible:ring-2 focus-visible:ring-violet-500`.
8. **`Card`**:
   - Variants: `default`, `interactive` (`hover:border-violet-500/40 hover:shadow-md`), `elevated`.
   - Compound subcomponents: `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`. 16px radius.
9. **`CourseCardBase`**:
   - Reusable course card foundation with 16:9 thumbnail frame (`aspect-video`), anchored category/membership badges, title, instructor, rating, duration, price, and CTA action slot.
10. **`Tabs`**:
    - Accessible navigation tabs with active indicator and touch targets &ge; 40px (`h-10`).
11. **`EmptyState`**:
    - Reusable empty state surface with icon container, title, description, and primary CTA slot.
12. **`index.ts`**:
    - Centralized barrel exports for `@/components/ui`.

---

## 4. Public Storefront & Catalog Layout Specifications (Batch 2 Exploration — DEC-025)

### 4.1 Grid & Container Architecture
- **Max-width Containers:**
  - Storefront Hero & Full Width Sections: `max-w-7xl` (1280px) with `px-4 sm:px-6 lg:px-8`.
  - Course Overview & Reading Canvas: `max-w-6xl` (1152px) with `px-4 sm:px-6 lg:px-8`.
  - Reading / Text Columns: `max-w-3xl` (768px).
- **Storefront Hero Hierarchy:**
  - 2-Column Asymmetric Grid: `grid-cols-1 lg:grid-cols-12 gap-12 items-center`.
  - Primary Copy & CTAs: `lg:col-span-7`.
  - Interactive Preview & Carousel: `lg:col-span-5`.

### 4.2 Content Density & Shelf Invariants
- **8-Course Shelf Density Invariant:**
  - Default course shelves across the storefront are capped at **8 courses** (2 rows of 4 on desktop, `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6`).
  - Unbounded vertical course lists are prohibited on the storefront; every shelf links directly to the full catalog with pre-selected filters via "View All Courses".
- **Category & Access Filter Controls:**
  - Filter Pills: 8px radius (`rounded-lg`), `px-3.5 py-1.5`, 13px text (`text-xs font-medium`).
  - Active State: Amethyst Accent (`bg-violet-600 text-white shadow-sm` dark / `bg-violet-700 text-white shadow-sm` light).
  - Inactive State: Subtle Surface (`bg-stone-100 hover:bg-stone-200 text-stone-700` light / `bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300` dark).

### 4.3 Course Overview & Curriculum Invariants
- **Asymmetric 2-Column Overview:**
  - Left Curriculum & Details Column: `lg:col-span-8`.
  - Right Sticky Pricing Column: `lg:col-span-4`, `sticky top-24`.
- **Interactive Accordion Curriculum:**
  - Section Container: 16px radius (`rounded-2xl`), `border border-stone-200` light / `border-zinc-800/80` dark.
  - Section Header: Clickable button trigger with section title, lecture count, and duration summary.
  - Lecture Rows: 12px radius, `hover:bg-stone-50` light / `hover:bg-zinc-800/50` dark, clear duration labels, and dedicated "Free Preview" badges.
- **Pricing & Credit Card:**
  - Prominent 1-credit manual redemption button ("Unlock with 1 Credit").
  - Cash purchase CTA ("Buy Course for $X").
  - Transparent 3-tier membership inclusion indicator ("Included in Core, Plus & Elite Passes").

---

*Status: PHASE 2.8 BATCH 2 SOVEREIGN AMETHYST STOREFRONT DESIGN PROTOTYPES COMPLETED & LOCALLY VERIFIED (DEC-025). STOPPED FOR FOUNDER VISUAL APPROVAL. RULE 18 RELEASE HOLD ACTIVE.*
