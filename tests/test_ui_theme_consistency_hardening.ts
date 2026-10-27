/**
 * EDCLIPSE GLOBAL LIGHT/DARK THEME & UI/UX CONSISTENCY HARDENING VERIFICATION SUITE
 * Validates:
 * 1. Account Navigation Parity (5/5 tabs persistent on all subpages, resolving disappearing tabs)
 * 2. Design Token System & Globals CSS Safety Harnesses
 * 3. Inverted Hover & Rogue White Rows Elimination across Admin & Components
 * 4. Shared UI Primitives (Modal, ConfirmDialog, Badge) Theme Architecture
 * 5. WCAG 2.2 AA / AAA Mathematical Color Contrast Compliance
 */

import fs from "fs";
import path from "path";

// WCAG Contrast Mathematical Verification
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

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`  ✔ [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  ✖ [FAIL] ${testName} ${details ? `(${details})` : ""}`);
    failed++;
  }
}

function runAudit() {
  console.log("==============================================================================");
  console.log("  EDCLIPSE UI/UX CONSISTENCY & LIGHT/DARK THEME HARDENING VERIFICATION       ");
  console.log("==============================================================================\n");

  // SECTION 1: ACCOUNT NAVIGATION PARITY
  console.log("--- 1. Account Navigation Parity & Subpage Consistency ---");
  {
    const navPath = path.resolve("src/components/account/AccountNav.tsx");
    assert(fs.existsSync(navPath), "1.1: Shared AccountNav component exists");

    const navContent = fs.readFileSync(navPath, "utf8");
    const requiredTabs = [
      { id: "overview", label: "Overview", href: "/account" },
      { id: "security", label: "Security & Sessions", href: "/account/security" },
      { id: "wallet", label: "Digital Wallet", href: "/wallet" },
      { id: "rewards", label: "Rewards Hub", href: "/rewards" },
      { id: "memberships", label: "Memberships", href: "/subscribe" },
    ];

    requiredTabs.forEach((tab) => {
      assert(
        navContent.includes(tab.href) && navContent.includes(tab.label),
        `1.2: AccountNav contains ${tab.label} (${tab.href})`
      );
    });

    const accountPages = [
      { path: "src/app/account/page.tsx", activeTab: "overview" },
      { path: "src/app/account/security/page.tsx", activeTab: "security" },
      { path: "src/app/wallet/page.tsx", activeTab: "wallet" },
      { path: "src/app/rewards/page.tsx", activeTab: "rewards" },
      { path: "src/app/subscribe/page.tsx", activeTab: "memberships" },
    ];

    accountPages.forEach(({ path: pagePath, activeTab }) => {
      const content = fs.readFileSync(path.resolve(pagePath), "utf8");
      assert(
        content.includes("<AccountNav") && content.includes(`activeTab="${activeTab}"`),
        `1.3: ${pagePath} integrates <AccountNav activeTab="${activeTab}" />`
      );
    });

    // Specifically verify the security page regression fix
    const secContent = fs.readFileSync(path.resolve("src/app/account/security/page.tsx"), "utf8");
    assert(
      !secContent.includes('const tabs = [\n    { id: "overview"'),
      "1.4: /account/security no longer contains hardcoded 2-tab truncated navigation"
    );
  }

  // SECTION 2: DESIGN SYSTEM TOKENS & GLOBALS CSS
  console.log("\n--- 2. Unified Design Tokens & Globals.css Safety Harnesses ---");
  {
    const cssPath = path.resolve("src/app/globals.css");
    const cssContent = fs.readFileSync(cssPath, "utf8");

    assert(cssContent.includes("--background:"), "2.1: Authoritative --background defined");
    assert(cssContent.includes("--surface:"), "2.2: Authoritative --surface defined");
    assert(cssContent.includes("--text-primary:"), "2.3: Authoritative --text-primary defined");
    assert(cssContent.includes("--surface-border:"), "2.4: Authoritative --surface-border defined");
    assert(cssContent.includes("--accent:"), "2.5: Canonical brand accent defined");
    assert(
      cssContent.includes("preserve-dark-text") && cssContent.includes("data-theme-container"),
      "2.6: Dark gradient & video overlay protection (.preserve-dark-text) active"
    );
    assert(
      cssContent.includes("html.dark table tbody tr.bg-white") ||
      cssContent.includes("html.dark .bg-white:not"),
      "2.7: Dark theme rogue white background safety override active"
    );
    assert(
      cssContent.includes(":focus-visible"),
      "2.8: WCAG 2.2 AA compliant focus ring rules implemented"
    );
  }

  // SECTION 3: INVERTED HOVER PATTERNS & ROGUE WHITE CLASSES IN ADMIN
  console.log("\n--- 3. Inverted Hover Patterns & Corrupted Classes Audit ---");
  {
    function walk(dir: string, fileList: string[] = []): string[] {
      fs.readdirSync(dir).forEach((file) => {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
          if (file !== "node_modules" && file !== ".next") walk(fullPath, fileList);
        } else if (file.endsWith(".tsx") || file.endsWith(".ts")) {
          fileList.push(fullPath);
        }
      });
      return fileList;
    }

    const allSourceFiles = walk(path.resolve("src"));
    let invertedHoverCount = 0;
    let corruptedPrefixCount = 0;

    allSourceFiles.forEach((file) => {
      const content = fs.readFileSync(file, "utf8");
      const lines = content.split("\n");
      lines.forEach((l) => {
        if (/hover:dark:bg-\S+\s+bg-(white|stone-50|stone-100)\b/.test(l)) {
          invertedHoverCount++;
        }
        if (/dark:dark:/.test(l) || /dark:hover:dark:/.test(l)) {
          corruptedPrefixCount++;
        }
      });
    });

    assert(
      invertedHoverCount === 0,
      `3.1: Zero inverted hover patterns remaining across src/ (found ${invertedHoverCount})`
    );
    assert(
      corruptedPrefixCount === 0,
      `3.2: Zero corrupted class prefixes remaining across src/ (found ${corruptedPrefixCount})`
    );

    // Verify Payments Table dark mode fix
    const paymentsContent = fs.readFileSync(path.resolve("src/app/admin/payments/page.tsx"), "utf8");
    assert(
      !paymentsContent.includes('className="hover:dark:bg-[#12121a] bg-white'),
      "3.3: Payments table rows do not have unconditional bg-white in dark mode"
    );

    // Verify Console Access Designer dark mode fix
    const consoleAccessContent = fs.readFileSync(
      path.resolve("src/components/admin/ConsoleAccessDesigner.tsx"),
      "utf8"
    );
    assert(
      !consoleAccessContent.includes('hover:dark:bg-[#12121a] bg-white transition"'),
      "3.4: ConsoleAccessDesigner capability panels do not have unconditional bg-white"
    );

    // Verify Support Desk message bubble contrast
    const supportContent = fs.readFileSync(path.resolve("src/app/admin/support/page.tsx"), "utf8");
    assert(
      supportContent.includes("bg-amber-50 dark:bg-amber-950/30") &&
      supportContent.includes("text-amber-950 dark:text-amber-100"),
      "3.5: Support Desk internal note bubbles provide high contrast in both themes"
    );
  }

  // SECTION 4: SHARED COMPONENT HARDENING
  console.log("\n--- 4. Shared UI Components (Modal, ConfirmDialog, Badge) ---");
  {
    const modalContent = fs.readFileSync(path.resolve("src/components/ui/Modal.tsx"), "utf8");
    assert(
      modalContent.includes("dark:bg-[#12121a]") && modalContent.includes("bg-white"),
      "4.1: Modal container adapts to dark and light backgrounds"
    );
    assert(
      modalContent.includes("text-stone-900") && modalContent.includes("dark:text-zinc-100"),
      "4.2: Modal header adapts text contrast for both themes"
    );

    const dialogContent = fs.readFileSync(
      path.resolve("src/components/ui/ConfirmDialog.tsx"),
      "utf8"
    );
    assert(
      dialogContent.includes("dark:bg-zinc-950/60") && dialogContent.includes("bg-stone-100"),
      "4.3: ConfirmDialog affected-items block is theme-aware (bg-stone-100 dark:bg-zinc-950/60)"
    );

    const storefrontContent = fs.readFileSync(
      path.resolve("src/components/home/DiscoveryStorefront.tsx"),
      "utf8"
    );
    assert(
      storefrontContent.includes('preserve-dark-text') &&
      storefrontContent.includes('data-theme-container="dark"'),
      "4.4: Membership banner text protected against light-mode blackening"
    );
  }

  // SECTION 5: WCAG 2.2 AA MATHEMATICAL CONTRAST COMPLIANCE
  console.log("\n--- 5. WCAG 2.2 AA / AAA Mathematical Color Contrast Compliance ---");
  {
    // Test pairs: [Foreground, Background, MinimumRequired, Label]
    const contrastPairs: Array<[string, string, number, string]> = [
      ["#0f172a", "#f8fafc", 4.5, "Light Mode Primary Text (#0f172a on #f8fafc)"],
      ["#334155", "#f8fafc", 4.5, "Light Mode Secondary Text (#334155 on #f8fafc)"],
      ["#64748b", "#f8fafc", 4.5, "Light Mode Muted/Placeholder Text (#64748b on #f8fafc)"],
      ["#f8fafc", "#09090d", 4.5, "Dark Mode Primary Text (#f8fafc on #09090d)"],
      ["#cbd5e1", "#09090d", 4.5, "Dark Mode Secondary Text (#cbd5e1 on #09090d)"],
      ["#94a3b8", "#09090d", 4.5, "Dark Mode Muted Text (#94a3b8 on #09090d)"],
      ["#ffffff", "#7c3aed", 4.5, "Primary Violet CTA Button (#ffffff on #7c3aed)"],
      ["#ffffff", "#6d28d9", 4.5, "Hover Violet CTA Button (#ffffff on #6d28d9)"],
      ["#065f46", "#d1fae5", 4.5, "Light Mode Emerald Badge (#065f46 on #d1fae5)"],
      ["#6ee7b7", "#022c22", 4.5, "Dark Mode Emerald Badge (#6ee7b7 on #022c22)"],
      ["#78350f", "#fef3c7", 4.5, "Light Mode Amber Badge (#78350f on #fef3c7)"],
      ["#fcd34d", "#451a03", 4.5, "Dark Mode Amber Badge (#fcd34d on #451a03)"],
      ["#1e1b4b", "#ede9fe", 4.5, "Light Mode Violet Badge (#1e1b4b on #ede9fe)"],
      ["#c4b5fd", "#2e1065", 4.5, "Dark Mode Violet Badge (#c4b5fd on #2e1065)"],
    ];

    contrastPairs.forEach(([fg, bg, minRatio, label]) => {
      const ratio = getContrastRatio(fg, bg);
      assert(
        ratio >= minRatio,
        `5.${passed + 1}: ${label} ratio is ${ratio.toFixed(2)}:1 (>= ${minRatio}:1)`
      );
    });
  }

  console.log("\n==============================================================================");
  console.log(`  VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("==============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runAudit();
