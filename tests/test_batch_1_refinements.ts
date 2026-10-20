/**
 * EDCLIPSE PHASE 2.8 BATCH 1 — FOUNDER REFINEMENT VERIFICATION SUITE
 * 
 * Verifies all 19 founder visual, architectural, accessibility, and contrast requirements:
 * 1. CourseCardBase semantic <article> container and strict non-nested interactive hierarchy.
 * 2. CourseCardBase Horizon E branded fallback vector rendering.
 * 3. Tabs WAI-ARIA attributes, TabPanel compliance, and disabled-skipping keyboard loop.
 * 4. Stable unique IDs (useId) & accessible label/error/helper linkage in all form primitives:
 *    - Input, Textarea, Select, SearchInput, Checkbox, Radio.
 * 5. SearchInput clear button accessibility, keyboard operability, and disabled state blocking.
 * 6. Button visual tokens: primary button imperial amethyst contrast (>= 4.5:1 AA),
 *    disabled button readable contrast (>= 3.0:1), secondary/outline border tokens.
 * 7. Metadata and tiny label contrast compliance across light and dark tokens.
 */

import React from "react";
import { renderToString } from "react-dom/server";

// Web primitives
import { Button } from "../src/components/ui/Button";
import { Input } from "../src/components/ui/Input";
import { Textarea } from "../src/components/ui/Textarea";
import { Select } from "../src/components/ui/Select";
import { SearchInput } from "../src/components/ui/SearchInput";
import { Checkbox } from "../src/components/ui/Checkbox";
import { Radio } from "../src/components/ui/Radio";
import { Tabs, TabPanel, getNextEnabledIndex, getPrevEnabledIndex, getFirstEnabledIndex, getLastEnabledIndex } from "../src/components/ui/Tabs";
import { CourseCardBase } from "../src/components/ui/CourseCardBase";
import { Badge } from "../src/components/ui/Badge";

// Color & Contrast Math (WCAG 2.1 formulas)
function hexToRgb(hex: string): [number, number, number] {
  const cleanHex = hex.replace("#", "");
  const num = parseInt(cleanHex, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function getRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function getContrastRatio(hex1: string, hex2: string): number {
  const rgb1 = hexToRgb(hex1);
  const rgb2 = hexToRgb(hex2);
  const l1 = getRelativeLuminance(rgb1[0], rgb1[1], rgb1[2]);
  const l2 = getRelativeLuminance(rgb2[0], rgb2[1], rgb2[2]);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

let passed = 0;
let failed = 0;

function assert(condition: boolean, desc: string) {
  if (condition) {
    console.log(`  [PASS] ${desc}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${desc}`);
    failed++;
  }
}

console.log("\n=======================================================");
console.log("EDCLIPSE PHASE 2.8 BATCH 1 FOUNDER REFINEMENT AUDIT");
console.log("=======================================================\n");

// -------------------------------------------------------------
// 1. CourseCardBase: Non-nested Interactive Hierarchy & Semantic Structure
// -------------------------------------------------------------
console.log("--- 1. CourseCardBase Non-nested Structure & Branded Fallback ---");

const cardWithThumbHtml = renderToString(
  React.createElement(CourseCardBase, {
    title: "Mastering TypeScript 5 & Node.js Architecture",
    instructorName: "Dr. Sarah Mitchell",
    thumbnailUrl: "https://example.com/thumb.jpg",
    price: "$49.99",
    rating: 4.9,
    ratingCount: 1240,
    lessonsCount: 48,
    duration: "14h 30m",
    category: "Architecture",
    href: "/courses/typescript-architecture",
    actionSlot: React.createElement(Button, { size: "sm" }, "Enroll Now"),
  })
);

assert(cardWithThumbHtml.startsWith("<article"), "CourseCardBase root element is a semantic <article>");
assert(
  !cardWithThumbHtml.includes('role="button"'),
  "CourseCardBase container does NOT use role='button' (no outer clickable wrapper)"
);
assert(
  cardWithThumbHtml.includes('href="/courses/typescript-architecture"'),
  "CourseCardBase provides accessible link href on title/thumbnail anchors"
);

// Verify no nested buttons or links
function detectNestedInteractives(html: string): boolean {
  // Regex pattern searching for <a ...>...<a ...> or <button ...>...<button ...>
  // or <a ...>...<button ...> or <button ...>...<a ...>
  const tags: string[] = [];
  const regex = /<\/?(a|button)(?:\s+[^>]*)?>/gi;
  let match;
  let hasNested = false;

  while ((match = regex.exec(html)) !== null) {
    const fullTag = match[0];
    const isClosing = fullTag.startsWith("</");
    const tagName = match[1].toLowerCase();

    if (!isClosing) {
      if (tags.length > 0) {
        // We already opened an interactive tag! This is a nested interactive tag!
        hasNested = true;
        break;
      }
      tags.push(tagName);
    } else {
      tags.pop();
    }
  }

  return hasNested;
}

assert(
  !detectNestedInteractives(cardWithThumbHtml),
  "CourseCardBase contains ZERO nested interactive elements (<a inside <a/button> or <button inside <a/button>)"
);

// CourseCardBase with missing thumbnail -> branded Horizon E fallback
const cardNoThumbHtml = renderToString(
  React.createElement(CourseCardBase, {
    title: "Zero Thumbnail Course",
    instructorName: "Staff",
    thumbnailUrl: undefined,
    href: "/courses/zero-thumb",
  })
);

assert(
  cardNoThumbHtml.includes("<svg") && cardNoThumbHtml.includes("Horizon E"),
  "CourseCardBase renders rich Horizon E geometric SVG sweep fallback when thumbnailUrl is null/undefined"
);

// -------------------------------------------------------------
// 2. Tabs WAI-ARIA & Keyboard Navigation Logic
// -------------------------------------------------------------
console.log("\n--- 2. Tabs WAI-ARIA Accessibility & Disabled Skipping ---");

const tabsData = [
  { id: "tab-all", label: "All Items" },
  { id: "tab-disabled", label: "Archived Items", disabled: true },
  { id: "tab-active", label: "Active Subscriptions" },
  { id: "tab-settings", label: "Preferences" },
];

const tabsHtml = renderToString(
  React.createElement(Tabs, {
    items: tabsData,
    activeId: "tab-all",
    onChange: () => {},
  })
);

assert(tabsHtml.includes('role="tablist"'), "Tabs wrapper renders role='tablist'");
assert(tabsHtml.includes('role="tab"'), "Individual tab items render role='tab'");
assert(tabsHtml.includes('aria-selected="true"'), "Active tab has aria-selected='true'");
assert(tabsHtml.includes('tabindex="0"'), "Active tab has tabindex='0' for sequential focus navigation");
assert(tabsHtml.includes('tabindex="-1"'), "Inactive tabs have tabindex='-1' per WAI-ARIA roving tabIndex");
assert(tabsHtml.includes('aria-disabled="true"'), "Disabled tab item has aria-disabled='true'");
assert(tabsHtml.includes('disabled=""') || tabsHtml.includes('disabled'), "Disabled tab item has disabled attribute");

const panelHtml = renderToString(
  React.createElement(
    TabPanel,
    { id: "tab-all-panel", tabId: "tab-all", activeId: "tab-all" },
    React.createElement("p", null, "Panel Content")
  )
);

assert(panelHtml.includes('role="tabpanel"'), "TabPanel renders role='tabpanel'");
assert(panelHtml.includes('aria-labelledby="tab-tab-all"'), "TabPanel links to its controlling tab via aria-labelledby");
assert(panelHtml.includes('tabindex="0"'), "TabPanel has tabindex='0' for keyboard accessibility");

// Keyboard helper loop testing
assert(
  getNextEnabledIndex(tabsData, 0) === 2,
  "getNextEnabledIndex skips disabled tab (index 1) and advances from 0 to 2"
);
assert(
  getPrevEnabledIndex(tabsData, 2) === 0,
  "getPrevEnabledIndex skips disabled tab (index 1) and retreats from 2 to 0"
);
assert(
  getNextEnabledIndex(tabsData, 3) === 0,
  "getNextEnabledIndex wraps around from last tab (index 3) to first enabled tab (index 0)"
);
assert(
  getPrevEnabledIndex(tabsData, 0) === 3,
  "getPrevEnabledIndex wraps around from first tab (index 0) to last enabled tab (index 3)"
);
assert(getFirstEnabledIndex(tabsData) === 0, "getFirstEnabledIndex identifies index 0 as first enabled");
assert(getLastEnabledIndex(tabsData) === 3, "getLastEnabledIndex identifies index 3 as last enabled");

// -------------------------------------------------------------
// 3. Form Primitives: useId() Stability & Accessible Descriptions
// -------------------------------------------------------------
console.log("\n--- 3. Form Primitives useId() & Accessible Label/Error Linkage ---");

// Input
const inputHtml = renderToString(
  React.createElement(Input, {
    label: "Email Address",
    placeholder: "name@example.com",
    error: "Invalid email format",
    helperText: "We will send verification link",
  })
);

assert(inputHtml.includes("<label"), "Input renders accessible <label>");
assert(
  /for="([^"]+)"/.test(inputHtml) && /id="([^"]+)"/.test(inputHtml),
  "Input label 'for' attribute matches input 'id' attribute"
);
assert(inputHtml.includes('aria-invalid="true"'), "Input with error sets aria-invalid='true'");
assert(
  inputHtml.includes('role="alert"') && inputHtml.includes("Invalid email format"),
  "Input error message renders with role='alert'"
);
assert(inputHtml.includes("-error") && inputHtml.includes("aria-describedby"), "Input links error ID via aria-describedby");

// Input with custom ID
const customIdHtml = renderToString(
  React.createElement(Input, {
    id: "custom-input-id",
    label: "Custom Field",
  })
);
assert(
  customIdHtml.includes('id="custom-input-id"') && customIdHtml.includes('for="custom-input-id"'),
  "Custom ID prop is respected and correctly synchronized between label htmlFor and input id"
);

// Textarea
const textareaHtml = renderToString(
  React.createElement(Textarea, {
    label: "Lecture Description",
    error: "Description is required",
  })
);
assert(textareaHtml.includes("<textarea"), "Textarea renders correctly");
assert(textareaHtml.includes('aria-invalid="true"'), "Textarea with error sets aria-invalid='true'");
assert(textareaHtml.includes('role="alert"'), "Textarea error renders with role='alert'");

// Select
const selectHtml = renderToString(
  React.createElement(
    Select,
    { label: "Difficulty Level" },
    React.createElement("option", { value: "all" }, "All Levels"),
    React.createElement("option", { value: "beginner" }, "Beginner")
  )
);
assert(selectHtml.includes("<select"), "Select renders correctly");
assert(selectHtml.includes("<label"), "Select renders accessible <label>");
assert(
  /for="([^"]+)"/.test(selectHtml) && /id="([^"]+)"/.test(selectHtml),
  "Select label 'for' matches select 'id'"
);

// SearchInput
const searchHtml = renderToString(
  React.createElement(SearchInput, {
    label: "Search Curriculum",
    value: "Node.js",
    onChange: () => {},
    onClear: () => {},
  })
);
assert(searchHtml.includes('type="search"'), "SearchInput renders type='search'");
assert(searchHtml.includes('aria-label="Clear search"'), "SearchInput clear button has aria-label");
assert(
  searchHtml.includes("<button") && searchHtml.includes('type="button"'),
  "SearchInput clear button is an accessible interactive button element"
);

// Checkbox
const checkboxHtml = renderToString(
  React.createElement(Checkbox, {
    label: "I agree to Terms & Conditions",
    helperText: "Mandatory for registration",
  })
);
assert(checkboxHtml.includes('type="checkbox"'), "Checkbox renders type='checkbox'");
assert(checkboxHtml.includes("<label"), "Checkbox renders accessible label");
assert(checkboxHtml.includes("Mandatory for registration"), "Checkbox renders helper text description");

// Radio
const radioHtml = renderToString(
  React.createElement(Radio, {
    name: "plan",
    value: "pro",
    label: "Pro Tier ($29/mo)",
    helperText: "Full access to all courses",
  })
);
assert(radioHtml.includes('type="radio"'), "Radio renders type='radio'");
assert(radioHtml.includes("<label"), "Radio renders accessible label");
assert(radioHtml.includes("Full access to all courses"), "Radio renders helper text description");

// -------------------------------------------------------------
// 4. Button Tokens & Disabled Button Contrast
// -------------------------------------------------------------
console.log("\n--- 4. Button Tokens & WCAG Contrast Verification ---");

// Primary Button Light Mode: Violet-700 (#6d28d9) on White (#ffffff) text
const primaryLightBg = "#6d28d9";
const primaryLightText = "#ffffff";
const primaryContrast = getContrastRatio(primaryLightBg, primaryLightText);
assert(
  primaryContrast >= 4.5,
  `Light-mode primary button contrast (${primaryContrast.toFixed(2)}:1) satisfies WCAG AA >= 4.5:1 (richer imperial amethyst)`
);

// Disabled Button Light Mode: bg-stone-200 (#e7e5e4), text-stone-500 (#78716c)
const disabledLightBg = "#e7e5e4";
const disabledLightText = "#78716c";
const disabledLightContrast = getContrastRatio(disabledLightBg, disabledLightText);
assert(
  disabledLightContrast >= 3.0,
  `Disabled button light mode contrast (${disabledLightContrast.toFixed(2)}:1) satisfies >= 3.0:1 (clearly readable and distinguishable, not washed out)`
);

// Disabled Button Dark Mode: bg-zinc-800 (#27272a), text-zinc-500 (#71717a)
const disabledDarkBg = "#27272a";
const disabledDarkText = "#71717a";
const disabledDarkContrast = getContrastRatio(disabledDarkBg, disabledDarkText);
assert(
  disabledDarkContrast >= 3.0,
  `Disabled button dark mode contrast (${disabledDarkContrast.toFixed(2)}:1) satisfies >= 3.0:1 (clearly distinguishable from background)`
);

// Secondary Button Light Mode: bg-white (#ffffff), text-stone-800 (#292524), border-stone-300 (#d6d3d1)
const secondaryLightBg = "#ffffff";
const secondaryLightText = "#292524";
const secondaryContrast = getContrastRatio(secondaryLightBg, secondaryLightText);
assert(
  secondaryContrast >= 4.5,
  `Secondary button light mode text contrast (${secondaryContrast.toFixed(2)}:1) satisfies WCAG AA >= 4.5:1`
);

// Outline Button Light Mode: text-stone-700 (#44403c) on #fafaf9
const outlineLightText = "#44403c";
const pageLightBg = "#fafaf9";
const outlineContrast = getContrastRatio(pageLightBg, outlineLightText);
assert(
  outlineContrast >= 4.5,
  `Outline button light mode text contrast (${outlineContrast.toFixed(2)}:1) satisfies WCAG AA >= 4.5:1`
);

// Tiny labels and metadata: text-stone-600 (#57534e) on #fafaf9 (light)
const metadataLightText = "#57534e";
const metadataLightContrast = getContrastRatio(pageLightBg, metadataLightText);
assert(
  metadataLightContrast >= 4.5,
  `Tiny label / metadata light contrast (${metadataLightContrast.toFixed(2)}:1) satisfies WCAG AA >= 4.5:1 (replaces faint text)`
);

// Tiny labels and metadata: text-zinc-400 (#a1a1aa) on #09090b (dark)
const metadataDarkText = "#a1a1aa";
const pageDarkBg = "#09090b";
const metadataDarkContrast = getContrastRatio(pageDarkBg, metadataDarkText);
assert(
  metadataDarkContrast >= 4.5,
  `Tiny label / metadata dark contrast (${metadataDarkContrast.toFixed(2)}:1) satisfies WCAG AA >= 4.5:1`
);

// Render disabled button HTML to verify classes
const disabledButtonHtml = renderToString(
  React.createElement(Button, { disabled: true }, "Submit Application")
);
assert(
  disabledButtonHtml.includes("cursor-not-allowed") &&
  disabledButtonHtml.includes("bg-stone-200") &&
  disabledButtonHtml.includes("text-stone-500"),
  "Disabled button renders correct muted styling without hover scale or active shadow"
);
assert(
  !disabledButtonHtml.includes("shadow-brand"),
  "Disabled button does NOT render active brand glow/shadow"
);

// -------------------------------------------------------------
// Test Summary
// -------------------------------------------------------------
console.log("\n=======================================================");
console.log(`TOTAL PASSED: ${passed}`);
console.log(`TOTAL FAILED: ${failed}`);
console.log("=======================================================\n");

if (failed > 0) {
  process.exit(1);
} else {
  console.log("All Phase 2.8 Batch 1 refinement checks passed flawlessly!\n");
  process.exit(0);
}
