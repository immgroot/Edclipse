/**
 * ======================================================================
 * EDCLIPSE 5.0 — DATA-DRIVEN MEMBERSHIP TIER PRESENTATION
 * ======================================================================
 * Canonical utility for tier presentation. Completely decoupled from
 * hardcoded tier names, access modes, and slug assumptions.
 *
 * Tier identity (icon, display name, accent styling) is strictly owned
 * by administrator configuration and explicit record data:
 * - Never infer 🟣 merely because a tier is Mode 1 (SELECTED_COURSE_RULES).
 * - Never infer 👑 merely because a tier is Mode 2 (ALL_ACCESS / ALL_PUBLISHED_COURSES_INCLUDED).
 * - Never infer 💎 merely because a tier is Mode 3 (UNLIMITED_ALLOWANCE).
 * - Respect admin-configured icons (e.g. 🌌 for "Nebula").
 * - Cleanly extract leading emojis from legacy configured names without duplication.
 * - If no icon is configured or embedded, use a neutral platform bullet ("✦").
 */

export interface TierPresentationInput {
  name?: string | null;
  tierName?: string | null;
  slug?: string | null;
  tierSlug?: string | null;
  icon?: string | null;
  color?: string | null;
  accentColor?: string | null;
  chipClasses?: string | null;
  badgeClass?: string | null;
  borderClass?: string | null;
  textClass?: string | null;
  bgClass?: string | null;
  badgeText?: string | null;
  accessMode?: string | null;
  relationship?: string | null;
}

export interface ResolvedTierPresentation {
  /** Clean human-readable tier name stripped of leading emojis or bullet glyphs */
  cleanName: string;
  /** Single authoritative icon/emoji (never duplicate) */
  icon: string;
  /** Primary accent styling for badges/chips */
  chipClasses: string;
  /** Alias for chipClasses for badge styling */
  badgeClass: string;
  /** Border accent class */
  borderClass: string;
  /** Text accent class */
  textClass: string;
  /** Background accent class */
  bgClass: string;
}

// Regex to capture the first leading icon/emoji/glyph
const FIRST_ICON_REGEX = /^[\s\uFE0F]*([\p{Extended_Pictographic}\u2022\u25A0-\u25FF\u2600-\u27BF\u2B50●◆■▲▼★☆♛✦])/u;

// Regex to strip all leading symbols, emojis, and glyphs to produce a clean human-readable name
const STRIP_ALL_LEADING_SYMBOLS_REGEX = /^[\s\uFE0F\p{Extended_Pictographic}\u2022\u25A0-\u25FF\u2600-\u27BF\u2B50●◆■▲▼★☆♛✦]+/u;

/**
 * Strips any leading emoji, bullet, or decorative glyph from a tier name,
 * returning the clean canonical title.
 */
export function sanitizeTierName(rawName?: string | null): string {
  if (!rawName) return "Standard Plan";
  const cleaned = rawName.replace(STRIP_ALL_LEADING_SYMBOLS_REGEX, "").trim();
  return cleaned || rawName.trim();
}

/**
 * Extracts a custom leading icon/emoji from a tier name or text if present.
 */
export function extractLeadingIcon(rawText?: string | null): string | null {
  if (!rawText) return null;
  const match = rawText.match(FIRST_ICON_REGEX);
  return match && match[1] ? match[1] : null;
}

/**
 * Resolves the unified presentation for a membership tier, ensuring:
 * 1. Single authoritative icon (never forced by accessMode or slug)
 * 2. Clean display name without duplicate prepended symbols
 * 3. Configured or neutral styling classes (never forced by mode)
 */
export function getTierPresentation(
  input: TierPresentationInput | string,
  nameOrFallback?: string
): ResolvedTierPresentation {
  const normInput: TierPresentationInput =
    typeof input === "string"
      ? { slug: input, name: nameOrFallback || input }
      : (input || {});

  const rawName = normInput.tierName || normInput.name || "";
  const cleanName = sanitizeTierName(rawName);

  // 1. Authoritative Icon Resolution (Administrator configuration owns identity)
  // Priority:
  // a) Explicitly configured input.icon
  // b) Leading icon embedded in configured name (e.g. "🌌 Nebula" -> "🌌", "🟣 Core" -> "🟣")
  // c) Leading icon in badgeText
  // d) Neutral fallback "✦" (NEVER force 🟣 or 👑 based on access mode!)
  const explicitIcon = normInput.icon ? normInput.icon.trim() : null;
  const embeddedIcon = extractLeadingIcon(rawName) || extractLeadingIcon(normInput.badgeText);
  const icon = explicitIcon || embeddedIcon || "✦";

  // Deduplicate cleanName if needed
  const finalCleanName = sanitizeTierName(cleanName);

  // 2. Styling Classes Resolution
  // If administrator provided explicit classes, use them directly
  if (normInput.chipClasses || normInput.badgeClass) {
    const chip = normInput.chipClasses || normInput.badgeClass || "";
    return {
      cleanName: finalCleanName,
      icon,
      chipClasses: chip,
      badgeClass: chip,
      borderClass: normInput.borderClass || "border-zinc-700/50",
      textClass: normInput.textClass || "text-zinc-300",
      bgClass: normInput.bgClass || "bg-zinc-900/60",
    };
  }

  // Check for configured color name or accent token
  const colorToken = (normInput.color || normInput.accentColor || "").toLowerCase().trim();
  let chipClasses = "bg-zinc-900/60 text-zinc-300 border-zinc-700/50";
  let borderClass = "border-zinc-700/50";
  let textClass = "text-zinc-300";
  let bgClass = "bg-zinc-900/60";

  if (colorToken === "violet" || colorToken === "purple") {
    chipClasses = "bg-violet-950/40 text-violet-300 border-violet-800/40";
    borderClass = "border-violet-800/40";
    textClass = "text-violet-300";
    bgClass = "bg-violet-950/40";
  } else if (colorToken === "amber" || colorToken === "gold" || colorToken === "yellow") {
    chipClasses = "bg-amber-950/40 text-amber-300 border-amber-800/40";
    borderClass = "border-amber-800/40";
    textClass = "text-amber-300";
    bgClass = "bg-amber-950/40";
  } else if (colorToken === "indigo" || colorToken === "blue") {
    chipClasses = "bg-indigo-950/40 text-indigo-300 border-indigo-800/40";
    borderClass = "border-indigo-800/40";
    textClass = "text-indigo-300";
    bgClass = "bg-indigo-950/40";
  } else if (colorToken === "emerald" || colorToken === "green") {
    chipClasses = "bg-emerald-950/40 text-emerald-300 border-emerald-800/40";
    borderClass = "border-emerald-800/40";
    textClass = "text-emerald-300";
    bgClass = "bg-emerald-950/40";
  } else if (colorToken === "rose" || colorToken === "red") {
    chipClasses = "bg-rose-950/40 text-rose-300 border-rose-800/40";
    borderClass = "border-rose-800/40";
    textClass = "text-rose-300";
    bgClass = "bg-rose-950/40";
  } else if (colorToken === "cyan" || colorToken === "sky") {
    chipClasses = "bg-cyan-950/40 text-cyan-300 border-cyan-800/40";
    borderClass = "border-cyan-800/40";
    textClass = "text-cyan-300";
    bgClass = "bg-cyan-950/40";
  }

  return {
    cleanName: finalCleanName,
    icon,
    chipClasses,
    badgeClass: chipClasses,
    borderClass,
    textClass,
    bgClass,
  };
}
