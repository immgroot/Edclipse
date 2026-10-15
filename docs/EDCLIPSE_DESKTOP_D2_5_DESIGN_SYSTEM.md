# EDCLIPSE DESKTOP CONTROL CENTER
# PHASE D2.5 — UNIFIED DESIGN SYSTEM SPECIFICATION
## Design Tokens, Component Standards, Color Systems & Accessibility Guidelines

---

## 1. DESIGN PHILOSOPHY & IDENTITY

Edclipse Desktop is a professional companion console for the Edclipse 7.0 Learning Management Platform. Its design philosophy balances **modern-classic desktop craftsmanship** with **high-efficiency administrative utility**.

### Guiding Principles
1. **Utility-First Elegance:** Every pixel serves a functional purpose. Minimal without being empty; powerful without being cluttered.
2. **Dark, Light & System Mode Equality:** Dark mode provides a deep, low-fatigue environment for long administrative sessions; Light mode provides high contrast and crisp daylight readability.
3. **Information Hierarchy & Tabular Precision:** Crucial telemetry, cue timestamps, progress percentages, and cryptographic states use tabular monospace numbers (`tabular-nums font-mono`) to prevent layout shifts.
4. **Predictable Navigation & Mental Model:** Adheres to established LMS domain groupings:
   - **HOME:** Operational overview and live activity stream.
   - **CONTENT:** Courses, lectures, videos, AI subtitles, local history.
   - **MANAGEMENT:** Students, memberships, commerce, support.
   - **ADMINISTRATION:** Staff, permissions, audit logs, system features.
   - **SYSTEM:** Hardware telemetry, device security, local settings, about.
5. **Fail-Closed Permission Clarity:** When an action or module is denied or unassigned, the interface explicitly explains *why* using canonical 4.0 capability identifiers.

---

## 2. COLOR SYSTEM & SEMANTIC DESIGN TOKENS

The design system utilizes semantic CSS custom properties mapped to Tailwind utility classes, enabling instantaneous, glitch-free switching between **Dark**, **Light**, and **System** themes.

### 2.1 Design Token Mapping

| Token Name | Dark Theme Value | Light Theme Value | Semantic Role |
| :--- | :--- | :--- | :--- |
| `--bg-app` | `#09090b` (`zinc-950`) | `#f8fafc` (`slate-50`) | Global application backdrop |
| `--bg-surface` | `#121215` (`zinc-900`/60) | `#ffffff` (`white`) | Primary card, sidebar, panel surface |
| `--bg-surface-elevated` | `#18181b` (`zinc-900`) | `#f1f5f9` (`slate-100`) | Hovered states, modal surfaces, tooltips |
| `--bg-surface-subtle` | `#27272a` (`zinc-800`) | `#e2e8f0` (`slate-200`) | Code blocks, pill badges, input backgrounds |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.08)` | Dividers, subtle borders |
| `--border-base` | `rgba(255, 255, 255, 0.14)` | `rgba(0, 0, 0, 0.14)` | Card outlines, input borders |
| `--border-focus` | `#8b5cf6` (`violet-500`) | `#7c3aed` (`violet-600`) | Focus indicators, active navigation rings |
| `--text-primary` | `#f4f4f5` (`zinc-100`) | `#0f172a` (`slate-900`) | Main headings, body text, high-contrast labels |
| `--text-secondary` | `#a1a1aa` (`zinc-400`) | `#475569` (`slate-600`) | Descriptions, subheaders, helper text |
| `--text-muted` | `#71717a` (`zinc-500`) | `#94a3b8` (`slate-400`) | Placeholders, inactive icons, timestamps |
| `--brand-primary` | `#8b5cf6` (`violet-500`) | `#7c3aed` (`violet-600`) | Primary buttons, brand accents, active state |
| `--brand-hover` | `#7c3aed` (`violet-600`) | `#6d28d9` (`violet-700`) | Primary button hover |
| `--brand-subtle` | `rgba(139, 92, 246, 0.15)` | `rgba(124, 58, 237, 0.10)` | Brand badge background, active nav item |
| `--status-success` | `#10b981` (`emerald-500`) | `#059669` (`emerald-600`) | Active devices, connected status, verified cues |
| `--status-warning` | `#f59e0b` (`amber-500`) | `#d97706` (`amber-600`) | Expiring sessions, CPU fallback, warnings |
| `--status-danger` | `#f43f5e` (`rose-500`) | `#e11d48` (`rose-600`) | Revoked devices, permission denied, deletions |
| `--status-info` | `#0ea5e9` (`sky-500`) | `#0284c7` (`sky-600`) | Hardware telemetry, information indicators |

---

## 3. TYPOGRAPHY HIERARCHY

The font hierarchy relies on high-legibility system fonts (`Inter`, system UI fallback) combined with `JetBrains Mono` for cryptographic signatures, hashes, cue timestamps, and telemetry.

```text
Display Title:      24px (1.500rem)  | Font-Weight: 700 (Bold)      | Line-Height: 1.25  | Tracking: -0.025em
Page Header:        18px (1.125rem)  | Font-Weight: 700 (Bold)      | Line-Height: 1.30  | Tracking: -0.015em
Section Subtitle:   14px (0.875rem)  | Font-Weight: 600 (Semibold)  | Line-Height: 1.35  | Tracking: -0.010em
Body Text:          13px (0.8125rem) | Font-Weight: 400 (Regular)   | Line-Height: 1.50  | Tracking: normal
Caption / Helper:   12px (0.750rem)  | Font-Weight: 500 (Medium)    | Line-Height: 1.40  | Tracking: normal
Telemetry / Code:   11px (0.6875rem) | Font-Weight: 600 (font-mono) | Line-Height: 1.20  | Tabular: tabular-nums
Micro Badge:        10px (0.625rem)  | Font-Weight: 700 (font-mono) | Line-Height: 1.00  | Uppercase, Tracking: 0.05em
```

---

## 4. SPACING SCALE & LAYOUT DENSITY

```text
4px  (0.25rem):  Micro gap (icon to label, inline tags)
8px  (0.50rem):  Compact spacing (button padding-y, list gap)
12px (0.75rem):  Standard control gap (card internal item spacing)
16px (1.00rem):  Component padding (card padding, modal padding)
20px (1.25rem):  Section separation (grid gap, form row gap)
24px (1.50rem):  Major module spacing (page header to content body)
32px (2.00rem):  Top-level view boundaries
```

---

## 5. REUSABLE COMPONENT SPECIFICATION

### 5.1 Button Variants (`Button.tsx`)
- **Primary:** Violet filled (`bg-brand text-white hover:bg-brand-hover`). For primary user actions.
- **Secondary:** Surface elevated (`bg-surface-elevated border border-base hover:bg-surface-subtle`).
- **Danger:** Rose outline or filled (`bg-rose-500/10 text-rose-400 border border-rose-500/30 hover:bg-rose-500/20`). For device revocation, session termination.
- **Ghost:** Borderless, subtle hover highlight. For icon toggles and table actions.
- **States:** Default, Hover, Active, Focus-Visible (`ring-2 ring-violet-500 ring-offset-2`), Disabled (`opacity-50 cursor-not-allowed`), Loading (inlined spinner, aria-busy).

### 5.2 Form Inputs & Search Fields (`Input.tsx`, `SearchInput.tsx`, `Select.tsx`)
- Standard 36px height with smooth 8px rounded corners (`rounded-lg`).
- High-contrast border with clear focus ring (`focus:border-violet-500 focus:ring-1 focus:ring-violet-500`).
- Clear button (`X`) on search fields when content is entered.
- Integrated keyboard shortcuts indicator (e.g. `Ctrl+K` for global search).

### 5.3 Status Badges & Pills (`Badge.tsx`)
- Small, rounded-md or rounded-full pills with subtle background and crisp border:
  - `success`: Emerald background, emerald text, green indicator dot.
  - `warning`: Amber background, amber text.
  - `danger`: Rose background, rose text.
  - `info`: Sky background, sky text.
  - `neutral`: Zinc/Slate background, muted text.
  - `brand`: Violet background, violet text.

### 5.4 Cards & Surfaces (`Card.tsx`)
- Rounded-xl (12px) or rounded-2xl (16px) with 1px border.
- Subtle inner gradient or elevated surface color.
- Optional header with icon, title, subtitle, and action slot.

### 5.5 Modals & Confirmation Dialogs (`Modal.tsx`)
- Backdrop with blur (`backdrop-blur-sm bg-black/60`).
- Trap focus, `Escape` key dismissal.
- Clean header, body, and action footer (Cancel + Confirm).

### 5.6 Data States: Empty, Loading, and Permission-Denied
- **Empty State (`EmptyState.tsx`):** Centered icon, clean title, helpful description, and optional action button.
- **Skeleton (`Skeleton.tsx`):** Subtle pulse animation matching surface colors for cards, tables, and metric pills.
- **Permission-Denied State (`PermissionDeniedState.tsx`):** Centered shield-lock icon, red/amber warning badge, explanation of the required capability ID (e.g. `content.curriculum.subtitles.manage`), and navigation escape button.
