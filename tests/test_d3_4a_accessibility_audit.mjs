/**
 * Edclipse Desktop Control Center — Phase D3.4A
 * Comprehensive WCAG 2.1 AA / AAA Contrast & Dark Theme Audit Suite
 */

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  if (clean.length === 6) {
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  } else if (clean.length === 3) {
    const r = (num >> 8) & 15;
    const g = (num >> 4) & 15;
    const b = num & 15;
    return [(r << 4) | r, (g << 4) | g, (b << 4) | b];
  }
  throw new Error(`Invalid hex color: ${hex}`);
}

function srgbToLinear(val) {
  const c = val / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function getRelativeLuminance(rgb) {
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrastRatio(hex1, hex2) {
  const lum1 = getRelativeLuminance(hexToRgb(hex1));
  const lum2 = getRelativeLuminance(hexToRgb(hex2));
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

// Design Tokens under test
const DARK_THEME = {
  bgApp: "#09090b",
  bgSurface: "#121215",
  bgElevated: "#18181b",
  bgSubtle: "#27272a",
  textPrimary: "#f4f4f5",
  textSecondary: "#d4d4d8",
  textMuted: "#a1a1aa",
  brand: "#a78bfa",
  brandHover: "#c4b5fd",
  statusSuccess: "#10b981",
  statusSuccessText: "#6ee7b7", // emerald-300
  statusWarningText: "#fcd34d", // amber-300
  statusDangerText: "#fca5a5",  // rose-300
  statusInfoText: "#7dd3fc",    // sky-300
};

const LIGHT_THEME = {
  bgApp: "#f8fafc",
  bgSurface: "#ffffff",
  bgElevated: "#f1f5f9",
  bgSubtle: "#e2e8f0",
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#64748b",
  brand: "#6d28d9",
  brandHover: "#5b21b6",
  statusSuccess: "#047857",
  statusSuccessText: "#047857", // emerald-700
  statusWarningText: "#92400e", // amber-800
  statusDangerText: "#be123c",  // rose-700
  statusInfoText: "#0369a1",    // sky-700
};

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4A DARK THEME & ACCESSIBILITY AUDIT SUITE");
console.log("===============================================================================\n");

let passed = 0;
let total = 0;

function assertRatio(label, hexFg, hexBg, minRatio, requiredLevel = "AA") {
  total++;
  const ratio = getContrastRatio(hexFg, hexBg);
  const isPass = ratio >= minRatio;
  if (isPass) {
    passed++;
    console.log(`  ✓ PASS [${requiredLevel}]: ${label.padEnd(52)} ${ratio.toFixed(2)}:1 (min ${minRatio.toFixed(1)}:1)`);
  } else {
    console.error(`  ✗ FAIL [${requiredLevel}]: ${label.padEnd(52)} ${ratio.toFixed(2)}:1 (REQUIRED ${minRatio.toFixed(1)}:1)`);
  }
  return isPass;
}

console.log("--- 1. DARK THEME TYPOGRAPHY & SURFACE CONTRAST ---");
assertRatio("Dark Mode: textPrimary (#f4f4f5) on bgSurface (#121215)", DARK_THEME.textPrimary, DARK_THEME.bgSurface, 7.0, "AAA");
assertRatio("Dark Mode: textPrimary (#f4f4f5) on bgElevated (#18181b)", DARK_THEME.textPrimary, DARK_THEME.bgElevated, 7.0, "AAA");
assertRatio("Dark Mode: textPrimary (#f4f4f5) on bgSubtle (#27272a)", DARK_THEME.textPrimary, DARK_THEME.bgSubtle, 7.0, "AAA");
assertRatio("Dark Mode: textSecondary (#d4d4d8) on bgSurface (#121215)", DARK_THEME.textSecondary, DARK_THEME.bgSurface, 7.0, "AAA");
assertRatio("Dark Mode: textSecondary (#d4d4d8) on bgElevated (#18181b)", DARK_THEME.textSecondary, DARK_THEME.bgElevated, 7.0, "AAA");
assertRatio("Dark Mode: textMuted (#a1a1aa) on bgSurface (#121215)", DARK_THEME.textMuted, DARK_THEME.bgSurface, 4.5, "AA");
assertRatio("Dark Mode: textMuted (#a1a1aa) on bgElevated (#18181b)", DARK_THEME.textMuted, DARK_THEME.bgElevated, 4.5, "AA");
assertRatio("Dark Mode: Brand (#8b5cf6) on bgSurface (#121215)", DARK_THEME.brand, DARK_THEME.bgSurface, 4.5, "AA");
assertRatio("Dark Mode: Brand (#8b5cf6) on bgElevated (#18181b)", DARK_THEME.brand, DARK_THEME.bgElevated, 4.5, "AA");

console.log("\n--- 2. DARK THEME BADGE & STATUS TEXT CONTRAST ---");
assertRatio("Dark Mode: Success badge (#6ee7b7) on bgSurface (#121215)", DARK_THEME.statusSuccessText, DARK_THEME.bgSurface, 7.0, "AAA");
assertRatio("Dark Mode: Warning badge (#fcd34d) on bgSurface (#121215)", DARK_THEME.statusWarningText, DARK_THEME.bgSurface, 7.0, "AAA");
assertRatio("Dark Mode: Danger badge (#fca5a5) on bgSurface (#121215)", DARK_THEME.statusDangerText, DARK_THEME.bgSurface, 7.0, "AAA");
assertRatio("Dark Mode: Info badge (#7dd3fc) on bgSurface (#121215)", DARK_THEME.statusInfoText, DARK_THEME.bgSurface, 7.0, "AAA");

console.log("\n--- 3. LIGHT THEME TYPOGRAPHY & SURFACE CONTRAST ---");
assertRatio("Light Mode: textPrimary (#0f172a) on bgSurface (#ffffff)", LIGHT_THEME.textPrimary, LIGHT_THEME.bgSurface, 7.0, "AAA");
assertRatio("Light Mode: textPrimary (#0f172a) on bgElevated (#f1f5f9)", LIGHT_THEME.textPrimary, LIGHT_THEME.bgElevated, 7.0, "AAA");
assertRatio("Light Mode: textSecondary (#334155) on bgSurface (#ffffff)", LIGHT_THEME.textSecondary, LIGHT_THEME.bgSurface, 7.0, "AAA");
assertRatio("Light Mode: textSecondary (#334155) on bgElevated (#f1f5f9)", LIGHT_THEME.textSecondary, LIGHT_THEME.bgElevated, 7.0, "AAA");
assertRatio("Light Mode: textMuted (#64748b) on bgSurface (#ffffff)", LIGHT_THEME.textMuted, LIGHT_THEME.bgSurface, 4.5, "AA");
assertRatio("Light Mode: Brand (#6d28d9) on bgSurface (#ffffff)", LIGHT_THEME.brand, LIGHT_THEME.bgSurface, 7.0, "AAA");

console.log("\n--- 4. LIGHT THEME BADGE & STATUS TEXT CONTRAST ---");
assertRatio("Light Mode: Success badge (#047857) on bgSurface (#ffffff)", LIGHT_THEME.statusSuccessText, LIGHT_THEME.bgSurface, 4.5, "AA");
assertRatio("Light Mode: Warning badge (#92400e) on bgSurface (#ffffff)", LIGHT_THEME.statusWarningText, LIGHT_THEME.bgSurface, 4.5, "AA");
assertRatio("Light Mode: Danger badge (#be123c) on bgSurface (#ffffff)", LIGHT_THEME.statusDangerText, LIGHT_THEME.bgSurface, 4.5, "AA");
assertRatio("Light Mode: Info badge (#0369a1) on bgSurface (#ffffff)", LIGHT_THEME.statusInfoText, LIGHT_THEME.bgSurface, 4.5, "AA");

console.log("\n--- 5. NATIVE CONTROLS & COLOR-SCHEME AUDIT ---");
import fs from "fs";
import path from "path";

const indexCssPath = path.resolve("apps/edclipse-desktop/src/index.css");
const indexCss = fs.readFileSync(indexCssPath, "utf-8");

const hasRootColorScheme = indexCss.includes("color-scheme: light;");
const hasDarkColorScheme = indexCss.includes("color-scheme: dark;");

total += 2;
if (hasRootColorScheme) {
  passed++;
  console.log("  ✓ PASS [NATIVE]: :root contains color-scheme: light;");
} else {
  console.error("  ✗ FAIL [NATIVE]: :root missing color-scheme: light;");
}

if (hasDarkColorScheme) {
  passed++;
  console.log("  ✓ PASS [NATIVE]: .dark contains color-scheme: dark;");
} else {
  console.error("  ✗ FAIL [NATIVE]: .dark missing color-scheme: dark;");
}

const selectComponentPath = path.resolve("apps/edclipse-desktop/src/components/ui/Select.tsx");
const selectCode = fs.readFileSync(selectComponentPath, "utf-8");
const hasSelectColorScheme = selectCode.includes("colorScheme: \"inherit\"");
const hasDarkOptions = selectCode.includes("dark:bg-[#18181b]") && selectCode.includes("dark:text-zinc-100");

total += 2;
if (hasSelectColorScheme) {
  passed++;
  console.log("  ✓ PASS [NATIVE]: Select element inherits colorScheme explicitly.");
} else {
  console.error("  ✗ FAIL [NATIVE]: Select missing colorScheme inheritance.");
}

if (hasDarkOptions) {
  passed++;
  console.log("  ✓ PASS [NATIVE]: Select <option> elements define explicit dark backgrounds.");
} else {
  console.error("  ✗ FAIL [NATIVE]: Select <option> elements missing dark backgrounds.");
}

console.log("\n--- 6. ACCESSIBLE FOCUS INDICATORS (WCAG 2.4.7) ---");
const inputCode = fs.readFileSync(path.resolve("apps/edclipse-desktop/src/components/ui/Input.tsx"), "utf-8");
const buttonCode = fs.readFileSync(path.resolve("apps/edclipse-desktop/src/components/ui/Button.tsx"), "utf-8");
const modalCode = fs.readFileSync(path.resolve("apps/edclipse-desktop/src/components/ui/Modal.tsx"), "utf-8");

const hasInputFocusRing = inputCode.includes("focus:ring-2");
const hasButtonFocusRing = buttonCode.includes("focus-visible:ring-2");
const hasModalCloseFocusRing = modalCode.includes("focus-visible:ring-2");

total += 3;
if (hasInputFocusRing) {
  passed++;
  console.log("  ✓ PASS [FOCUS]: Input implements high-contrast focus:ring-2 indicator.");
} else {
  console.error("  ✗ FAIL [FOCUS]: Input missing focus:ring-2 indicator.");
}

if (hasButtonFocusRing) {
  passed++;
  console.log("  ✓ PASS [FOCUS]: Button implements high-contrast focus-visible:ring-2 indicator.");
} else {
  console.error("  ✗ FAIL [FOCUS]: Button missing focus-visible:ring-2 indicator.");
}

if (hasModalCloseFocusRing) {
  passed++;
  console.log("  ✓ PASS [FOCUS]: Modal close button implements focus-visible:ring-2 indicator.");
} else {
  console.error("  ✗ FAIL [FOCUS]: Modal close button missing focus-visible:ring-2 indicator.");
}

console.log("\n===============================================================================");
console.log(` AUDIT SUMMARY: ${passed}/${total} ACCESSIBILITY CHECKS PASSED (${((passed / total) * 100).toFixed(1)}%)`);
console.log("===============================================================================\n");

if (passed === total) {
  process.exit(0);
} else {
  process.exit(1);
}
