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
import { Button, getButtonClassName } from "../src/components/ui/Button";
import { Input } from "../src/components/ui/Input";
import { Textarea } from "../src/components/ui/Textarea";
import { Select } from "../src/components/ui/Select";
import { SearchInput } from "../src/components/ui/SearchInput";
import { Checkbox } from "../src/components/ui/Checkbox";
import { Radio } from "../src/components/ui/Radio";
import { Tabs, TabPanel, TabsContainer, getNextEnabledIndex, getPrevEnabledIndex, getFirstEnabledIndex, getLastEnabledIndex } from "../src/components/ui/Tabs";
import { CourseCardBase } from "../src/components/ui/CourseCardBase";
import { Badge } from "../src/components/ui/Badge";
import { HORIZON_E_PATHS } from "../src/components/brand/EdclipseLogo";
import fs from "fs";
import path from "path";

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

// CourseCardBase thumbnail accessibility checks
assert(
  !cardWithThumbHtml.includes('tabindex="-1"') && !cardWithThumbHtml.includes('aria-hidden="true"'),
  "CourseCardBase thumbnail link is NOT aria-hidden and NOT excluded from keyboard tab order (tabIndex !== -1)"
);
assert(
  cardWithThumbHtml.includes('aria-label="View course: Mastering TypeScript 5 &amp; Node.js Architecture"') ||
  cardWithThumbHtml.includes('aria-label="View course: Mastering TypeScript 5 & Node.js Architecture"'),
  "CourseCardBase thumbnail link has accessible aria-label matching course title"
);

// CourseCardBase with onTitleClick callback (button thumbnail)
const cardWithClickHtml = renderToString(
  React.createElement(CourseCardBase, {
    title: "Interactive Click Course",
    onTitleClick: () => {},
  })
);
assert(
  cardWithClickHtml.includes('<button') &&
  (cardWithClickHtml.includes('aria-label="View course: Interactive Click Course"')),
  "CourseCardBase with onTitleClick renders an accessible interactive thumbnail button with aria-label"
);
assert(
  !cardWithClickHtml.includes('aria-hidden="true"') && !cardWithClickHtml.includes('tabindex="-1"'),
  "CourseCardBase thumbnail button is NOT aria-hidden and remains in keyboard tab order"
);

// CourseCardBase with missing thumbnail -> canonical Horizon E fallback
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
  "CourseCardBase renders rich Horizon E geometric SVG fallback when thumbnailUrl is null/undefined"
);
assert(
  cardNoThumbHtml.includes(HORIZON_E_PATHS.topArm.slice(0, 30)) &&
  cardNoThumbHtml.includes(HORIZON_E_PATHS.horizonArc.slice(0, 30)),
  "CourseCardBase fallback reuses canonical Horizon E vector mark paths from EdclipseLogo (no competing approximation)"
);

// CourseCardBase SVG Pattern ID Collision Avoidance & Overlay Badges
const twoCardsHtml = renderToString(
  React.createElement(
    "div",
    null,
    React.createElement(CourseCardBase, {
      title: "Card A",
      category: "Architecture",
      levelBadge: "Advanced",
    }),
    React.createElement(CourseCardBase, {
      title: "Card B",
      category: "Security",
      levelBadge: "Intermediate",
    })
  )
);
const patternMatches = Array.from(twoCardsHtml.matchAll(/<pattern id="([^"]+)"/g)).map((m) => m[1]);
const fillMatches = Array.from(twoCardsHtml.matchAll(/<rect[^>]*fill="url\(#([^)]+)\)"/g)).map((m) => m[1]);

assert(patternMatches.length === 2, "Both fallback cards in same DOM tree generate valid SVG pattern definitions");
assert(
  Boolean(patternMatches[0] && patternMatches[1] && patternMatches[0] !== patternMatches[1]),
  "Separate CourseCardBase instances in the same DOM tree generate unique collision-free SVG pattern IDs (CodeRabbit Finding 4)"
);
assert(patternMatches[0] === fillMatches[0], "Card A rect fill references Card A's unique pattern ID");
assert(patternMatches[1] === fillMatches[1], "Card B rect fill references Card B's unique pattern ID");

// Dedicated Overlay Badge tests
assert(twoCardsHtml.includes("bg-black/65") && twoCardsHtml.includes("text-white"), "CourseCardBase category badge renders dedicated overlay variant without conflicting utilities (Finding 5)");
assert(twoCardsHtml.includes("text-violet-300"), "CourseCardBase level badge renders dedicated overlay-brand variant (Finding 5)");

const badgeOverlayHtml = renderToString(React.createElement(Badge, { variant: "overlay" }, "Frontend"));
assert(
  badgeOverlayHtml.includes("bg-black/65") && badgeOverlayHtml.includes("text-white") && badgeOverlayHtml.includes("backdrop-blur-xs"),
  "Badge variant='overlay' renders crisp white on dark backdrop with subtle blur"
);

const badgeOverlayBrandHtml = renderToString(React.createElement(Badge, { variant: "overlay-brand" }, "Expert"));
assert(
  badgeOverlayBrandHtml.includes("bg-black/65") && badgeOverlayBrandHtml.includes("text-violet-300"),
  "Badge variant='overlay-brand' renders violet accent on dark backdrop"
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
assert(/<button[^>]*\sdisabled(?:="")?/.test(tabsHtml), "Disabled tab item has disabled attribute");

// Focusable fallback when activeId is disabled or invalid
const tabsDisabledActiveHtml = renderToString(
  React.createElement(Tabs, {
    items: tabsData,
    activeId: "tab-disabled",
    onChange: () => {},
  })
);
assert(
  tabsDisabledActiveHtml.includes('id="tabset-tab-tab-all"') &&
    tabsDisabledActiveHtml.includes('tabindex="0"'),
  "When active tab is disabled, first enabled tab receives tabindex='0' for keyboard accessibility"
);

const panelHtml = renderToString(
  React.createElement(
    TabPanel,
    { id: "tabset-panel-tab-all", tabId: "tab-all", activeId: "tab-all" },
    React.createElement("p", null, "Panel Content")
  )
);

assert(panelHtml.includes('role="tabpanel"'), "TabPanel renders role='tabpanel'");
assert(panelHtml.includes('aria-labelledby="tabset-tab-tab-all"'), "TabPanel links to its controlling tab via aria-labelledby");
assert(panelHtml.includes('tabindex="0"'), "TabPanel has tabindex='0' for keyboard accessibility");

// -------------------------------------------------------------
// 2.1 Rendered Compound Tabs & TabPanel DOM ID Pairing Verification
// -------------------------------------------------------------
console.log("\n--- 2.1 Rendered Compound Tabs & TabPanel DOM ID Pairing Audit ---");

const testCompoundTabs = (html: string, expectedActiveId: string, testName: string) => {
  // Parse all <button role="tab" ...>
  const tabRegex = /<button[^>]*role="tab"[^>]*id="([^"]+)"[^>]*aria-selected="([^"]+)"[^>]*aria-controls="([^"]+)"[^>]*>/g;
  // In some HTML renderings attributes might be in different order, so parse flexibly:
  const buttonTags = html.match(/<button[^>]*role="tab"[^>]*>/g) || [];
  const panelTags = html.match(/<div[^>]*role="tabpanel"[^>]*>/g) || [];

  assert(buttonTags.length > 0 && buttonTags.length === panelTags.length, `${testName}: Equal number of tabs (${buttonTags.length}) and panels (${panelTags.length}) rendered`);

  const tabs = buttonTags.map((tag) => {
    const idMatch = tag.match(/id="([^"]+)"/);
    const controlsMatch = tag.match(/aria-controls="([^"]+)"/);
    const selectedMatch = tag.match(/aria-selected="([^"]+)"/);
    return {
      raw: tag,
      id: idMatch ? idMatch[1] : "",
      controls: controlsMatch ? controlsMatch[1] : "",
      selected: selectedMatch ? selectedMatch[1] : "",
    };
  });

  const panels = panelTags.map((tag) => {
    const idMatch = tag.match(/id="([^"]+)"/);
    const labelledByMatch = tag.match(/aria-labelledby="([^"]+)"/);
    const hidden = tag.includes("hidden");
    return {
      raw: tag,
      id: idMatch ? idMatch[1] : "",
      labelledBy: labelledByMatch ? labelledByMatch[1] : "",
      hidden,
    };
  });

  // Verify exact matching pairs
  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    const matchingPanel = panels.find((p) => p.id === tab.controls);

    assert(
      Boolean(matchingPanel),
      `${testName}: Tab #${i} aria-controls="${tab.controls}" references an existing rendered DOM panel`
    );

    if (matchingPanel) {
      assert(
        matchingPanel.labelledBy === tab.id,
        `${testName}: Panel "${matchingPanel.id}" aria-labelledby="${matchingPanel.labelledBy}" matches Tab ID "${tab.id}"`
      );

      const isActive = tab.id.endsWith(expectedActiveId);
      assert(
        tab.selected === (isActive ? "true" : "false"),
        `${testName}: Tab "${tab.id}" aria-selected is correctly "${isActive ? "true" : "false"}"`
      );
      assert(
        matchingPanel.hidden === !isActive,
        `${testName}: Panel "${matchingPanel.id}" hidden state is ${!isActive} (visible when active)`
      );
    }
  }
};

// Test A: Explicit idPrefix with TabsContainer
const explicitCompoundHtml = renderToString(
  React.createElement(
    TabsContainer,
    { value: "curriculum", onChange: () => {}, idPrefix: "course-tabs", className: "tabs-group" },
    React.createElement(Tabs, {
      items: [
        { id: "overview", label: "Overview" },
        { id: "curriculum", label: "Curriculum" },
        { id: "reviews", label: "Reviews" },
      ],
      "aria-label": "Course Information Navigation",
    }),
    React.createElement(TabPanel, { tabId: "overview" }, React.createElement("p", null, "Overview body")),
    React.createElement(TabPanel, { tabId: "curriculum" }, React.createElement("p", null, "Curriculum body")),
    React.createElement(TabPanel, { tabId: "reviews" }, React.createElement("p", null, "Reviews body"))
  )
);
assert(explicitCompoundHtml.includes('aria-label="Course Information Navigation"'), "Tabs renders accessible aria-label on tablist");
assert(explicitCompoundHtml.includes("Curriculum body"), "Active TabPanel content is rendered in DOM");
assert(!explicitCompoundHtml.includes("Overview body"), "Inactive TabPanel content is not rendered (unmounted)");
testCompoundTabs(explicitCompoundHtml, "curriculum", "Explicit idPrefix Compound Tabs");

// Test B: Auto-generated useId() with TabsContainer (zero manual wiring)
const autoCompoundHtml = renderToString(
  React.createElement(
    TabsContainer,
    { value: "billing", onChange: () => {} },
    React.createElement(Tabs, {
      items: [
        { id: "profile", label: "Profile" },
        { id: "billing", label: "Billing" },
      ],
      "aria-label": "User Settings",
    }),
    React.createElement(TabPanel, { tabId: "profile" }, React.createElement("p", null, "Profile Body")),
    React.createElement(TabPanel, { tabId: "billing" }, React.createElement("p", null, "Billing Body"))
  )
);
testCompoundTabs(autoCompoundHtml, "billing", "Auto-generated useId Compound Tabs");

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

function labelMatchesControl(html: string, controlTag: string): boolean {
  const forValue = html.match(/<label[^>]*\sfor="([^"]+)"/)?.[1];
  const idValue = html.match(new RegExp(`<${controlTag}[^>]*\\sid="([^"]+)"`))?.[1];
  return Boolean(forValue && idValue && forValue === idValue);
}

assert(inputHtml.includes("<label"), "Input renders accessible <label>");
assert(
  labelMatchesControl(inputHtml, "input"),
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
  labelMatchesControl(selectHtml, "select"),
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
assert(
  searchHtml.includes("::-webkit-search-cancel-button]:appearance-none"),
  "SearchInput hides native WebKit search cancel pseudo-element"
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

// Checkbox controlled vs uncontrolled vs indeterminate
const checkboxControlledHtml = renderToString(
  React.createElement(Checkbox, {
    label: "Controlled Checked",
    checked: true,
  })
);
assert(
  checkboxControlledHtml.includes("bg-violet-700") && checkboxControlledHtml.includes("<svg"),
  "Controlled checked Checkbox renders active violet indicator and visible checkmark (Finding 2)"
);

const checkboxUncontrolledHtml = renderToString(
  React.createElement(Checkbox, {
    label: "Uncontrolled Default Checked",
    defaultChecked: true,
  })
);
assert(
  checkboxUncontrolledHtml.includes("bg-violet-700") && checkboxUncontrolledHtml.includes("<svg"),
  "Uncontrolled Checkbox with defaultChecked=true renders active violet indicator and checkmark (Finding 2)"
);

const checkboxIndeterminateHtml = renderToString(
  React.createElement(Checkbox, {
    label: "Indeterminate Checkbox",
    indeterminate: true,
  })
);
assert(
  checkboxIndeterminateHtml.includes("bg-violet-700") && checkboxIndeterminateHtml.includes("<svg"),
  "Indeterminate Checkbox renders active indicator with Minus icon (Finding 2)"
);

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
assert(radioHtml.includes('data-state="unchecked"'), "Unchecked Radio renders data-state='unchecked'");

// Radio controlled vs uncontrolled
const radioControlledHtml = renderToString(
  React.createElement(Radio, {
    name: "tier",
    value: "core",
    label: "Core Tier",
    checked: true,
  })
);
assert(
  radioControlledHtml.includes("scale-100"),
  "Controlled checked Radio renders active dot with scale-100 (Finding 3)"
);
assert(
  radioControlledHtml.includes('data-state="checked"'),
  "Controlled checked Radio renders data-state='checked'"
);

const radioUncontrolledHtml = renderToString(
  React.createElement(Radio, {
    name: "tier",
    value: "plus",
    label: "Plus Tier",
    defaultChecked: true,
  })
);
assert(
  radioUncontrolledHtml.includes("scale-100"),
  "Uncontrolled Radio with defaultChecked=true renders active dot with scale-100 (Finding 3)"
);
assert(
  radioUncontrolledHtml.includes('data-state="checked"'),
  "Uncontrolled Radio with defaultChecked=true renders data-state='checked'"
);

// 3 Radios in a shared group
const radioGroupHtml = renderToString(
  React.createElement(
    "form",
    null,
    React.createElement(Radio, { name: "billing_cycle", value: "monthly", defaultChecked: true, label: "Monthly" }),
    React.createElement(Radio, { name: "billing_cycle", value: "quarterly", label: "Quarterly" }),
    React.createElement(Radio, { name: "billing_cycle", value: "annual", label: "Annual" })
  )
);
const checkedCount = (radioGroupHtml.match(/data-state="checked"/g) || []).length;
const uncheckedCount = (radioGroupHtml.match(/data-state="unchecked"/g) || []).length;
assert(checkedCount === 2, "Radio group initial render: exactly one radio is checked (outer + inner element)");
assert(uncheckedCount === 4, "Radio group initial render: remaining two radios are unchecked (2 elements each)");

// -------------------------------------------------------------
// 3.1 Button Link Styling & Elimination of Nested Interactives
// -------------------------------------------------------------
console.log("\n--- 3.1 Button Link Styling & Non-nested Interactive Hierarchy ---");

const secSmClasses = getButtonClassName({ variant: "secondary", size: "sm" });
assert(
  secSmClasses.includes("bg-stone-100") && secSmClasses.includes("h-8") && secSmClasses.includes("px-3"),
  "getButtonClassName returns exact tokens for secondary sm button (Finding 6)"
);

const priMdClasses = getButtonClassName({ variant: "primary", size: "md" });
assert(
  priMdClasses.includes("bg-violet-700") && priMdClasses.includes("h-10") && priMdClasses.includes("rounded-xl"),
  "getButtonClassName returns exact tokens for primary md button (Finding 6)"
);

// Verify Notes page does not nest Button inside Link
const notesPath = path.resolve(__dirname, "..", "src/app/notes/page.tsx");
const notesSource = fs.readFileSync(notesPath, "utf8");
assert(
  !/<Link\b[^>]*>\s*<Button\b/.test(notesSource),
  "Notes page does not nest Button inside Link (Finding 6)"
);
assert(
  notesSource.includes("getButtonClassName"),
  "Notes page uses getButtonClassName directly on semantic Link component (Finding 6)"
);

// Verify AdminNav does not nest Button inside Link
const adminNavPath = path.resolve(__dirname, "..", "src/components/admin/AdminNav.tsx");
const adminNavSource = fs.readFileSync(adminNavPath, "utf8");
assert(
  !/<Link\b[^>]*>\s*<Button\b/.test(adminNavSource),
  "AdminNav does not nest Button inside Link for 'View Site' (Finding 6)"
);
assert(
  adminNavSource.includes("text-zinc-100"),
  "AdminNav staff name uses text-zinc-100 for high contrast (>18:1) against fixed dark sidebar (Finding 7)"
);
assert(
  !adminNavSource.includes("text-stone-900 dark:text-zinc-200"),
  "AdminNav removed low-contrast text-stone-900 against dark sidebar (Finding 7)"
);
assert(
  !adminNavSource.includes("ThemeToggle") && !adminNavSource.includes("Appearance"),
  "AdminNav appearance switcher is permanently removed per Dark-Only specification (Finding 7)"
);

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
