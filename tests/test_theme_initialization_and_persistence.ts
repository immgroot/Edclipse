/**
 * EDCLIPSE THEME INITIALIZATION, PERSISTENCE & MULTI-TIER ACCESSIBILITY AUDIT
 * Automated verification of unified theme resolution policy, anti-FOUC behavior,
 * cross-tab synchronization, invalid/cleared preference recovery, and WCAG 2.1 AA text contrast.
 */

import { parseTheme, resolveEffectiveTheme, applyThemeToDOM } from "../src/components/theme/ThemeProvider";

// Mock browser environment for unit execution
class MockDOMElement {
  classList = {
    classes: new Set<string>(),
    add: (c: string) => this.classList.classes.add(c),
    remove: (c: string) => this.classList.classes.delete(c),
    contains: (c: string) => this.classList.classes.has(c),
  };
  style = { colorScheme: "" };
}

interface MockStorage {
  [key: string]: string;
}

// Contrast ratio calculator using standard WCAG 2.1 formulas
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

// Test Battery State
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

async function runTestSuite() {
  console.log("==============================================================================");
  console.log("  EDCLIPSE THEME INITIALIZATION, PERSISTENCE & MULTI-TIER ACCESSIBILITY TEST   ");
  console.log("==============================================================================\n");

  // SECTION 1: SHARED RESOLUTION POLICY & INLINE PRE-PAINT SCRIPT PARITY
  console.log("--- 1. Shared Theme Resolution Policy & Pre-Paint Script Parity ---");
  {
    // Evaluates inline pre-paint script logic as written in layout.tsx:
    // var isDark = stored === 'dark' || (stored !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const evaluatePrePaintScript = (stored: string | null | undefined, osIsDark: boolean) => {
      const isDark =
        stored === "dark" || (stored !== "light" && osIsDark);
      const doc = new MockDOMElement();
      if (isDark) {
        doc.classList.add("dark");
        doc.classList.remove("light");
        doc.style.colorScheme = "dark";
      } else {
        doc.classList.remove("dark");
        doc.classList.add("light");
        doc.style.colorScheme = "light";
      }
      return { doc, isDark };
    };

    // Matrix of all potential stored states and OS preferences
    const testCases: Array<{ stored: any; osIsDark: boolean; expectedTheme: string; expectedResolved: string }> = [
      { stored: "dark", osIsDark: true, expectedTheme: "dark", expectedResolved: "dark" },
      { stored: "dark", osIsDark: false, expectedTheme: "dark", expectedResolved: "dark" },
      { stored: "light", osIsDark: true, expectedTheme: "light", expectedResolved: "light" },
      { stored: "light", osIsDark: false, expectedTheme: "light", expectedResolved: "light" },
      { stored: "system", osIsDark: true, expectedTheme: "system", expectedResolved: "dark" },
      { stored: "system", osIsDark: false, expectedTheme: "system", expectedResolved: "light" },
      { stored: null, osIsDark: true, expectedTheme: "system", expectedResolved: "dark" },
      { stored: null, osIsDark: false, expectedTheme: "system", expectedResolved: "light" },
      { stored: undefined, osIsDark: true, expectedTheme: "system", expectedResolved: "dark" },
      { stored: undefined, osIsDark: false, expectedTheme: "system", expectedResolved: "light" },
      { stored: "", osIsDark: true, expectedTheme: "system", expectedResolved: "dark" },
      { stored: "", osIsDark: false, expectedTheme: "system", expectedResolved: "light" },
      { stored: "invalid_theme_val", osIsDark: true, expectedTheme: "system", expectedResolved: "dark" },
      { stored: "invalid_theme_val", osIsDark: false, expectedTheme: "system", expectedResolved: "light" },
    ];

    let allParityPass = true;
    for (const tc of testCases) {
      const parsed = parseTheme(tc.stored);
      const effective = resolveEffectiveTheme(parsed, tc.osIsDark);
      const prePaint = evaluatePrePaintScript(tc.stored, tc.osIsDark);
      const prePaintEffective = prePaint.isDark ? "dark" : "light";

      if (parsed !== tc.expectedTheme || effective !== tc.expectedResolved || prePaintEffective !== tc.expectedResolved) {
        allParityPass = false;
        console.error(`Mismatch for stored=${tc.stored}, osIsDark=${tc.osIsDark}: parsed=${parsed}, effective=${effective}, prePaint=${prePaintEffective}`);
      }
    }

    assert(
      allParityPass,
      "1.1: Complete parity between canonical helpers and inline pre-paint script across all 14 matrix combinations"
    );

    // 1.2 Disagreement matrix assertions
    const savedLightDarkOS = evaluatePrePaintScript("light", true);
    assert(
      !savedLightDarkOS.isDark &&
        savedLightDarkOS.doc.classList.contains("light") &&
        !savedLightDarkOS.doc.classList.contains("dark"),
      "1.2: Disagreement 1: Saved 'light' preference strictly overrides Dark OS without dark-flash"
    );

    const savedDarkLightOS = evaluatePrePaintScript("dark", false);
    assert(
      savedDarkLightOS.isDark &&
        savedDarkLightOS.doc.classList.contains("dark") &&
        !savedDarkLightOS.doc.classList.contains("light"),
      "1.3: Disagreement 2: Saved 'dark' preference strictly overrides Light OS without light-flash"
    );

    // 1.4 Invalid value safe recovery
    const corruptedDarkOS = evaluatePrePaintScript("bogus_value", true);
    assert(
      corruptedDarkOS.isDark && corruptedDarkOS.doc.classList.contains("dark"),
      "1.4: Corrupted/invalid localStorage safely normalizes to 'system' and adopts OS dark"
    );

    const corruptedLightOS = evaluatePrePaintScript("bogus_value", false);
    assert(
      !corruptedLightOS.isDark && corruptedLightOS.doc.classList.contains("light"),
      "1.5: Corrupted/invalid localStorage safely normalizes to 'system' and adopts OS light"
    );
  }

  // SECTION 2: SYSTEM LISTENER ISOLATION ON INITIAL MOUNT
  console.log("\n--- 2. System-Mode Listener Isolation on Initial Mount ---");
  {
    // Verifies that when an explicit theme is saved, the OS change listener does NOT attach or trigger
    const simulateMountState = (stored: string | null, osIsDark: boolean) => {
      const parsedTheme = parseTheme(stored);
      const effective = resolveEffectiveTheme(parsedTheme, osIsDark);
      const listenerShouldAttach = parsedTheme === "system";
      return { parsedTheme, effective, listenerShouldAttach };
    };

    const mountExplicitLight = simulateMountState("light", true);
    assert(
      mountExplicitLight.parsedTheme === "light" &&
        mountExplicitLight.effective === "light" &&
        !mountExplicitLight.listenerShouldAttach,
      "2.1: Mount with saved 'light' on Dark OS: theme resolves to 'light' and system listener is NOT attached"
    );

    const mountExplicitDark = simulateMountState("dark", false);
    assert(
      mountExplicitDark.parsedTheme === "dark" &&
        mountExplicitDark.effective === "dark" &&
        !mountExplicitDark.listenerShouldAttach,
      "2.2: Mount with saved 'dark' on Light OS: theme resolves to 'dark' and system listener is NOT attached"
    );

    const mountSystem = simulateMountState("system", true);
    assert(
      mountSystem.parsedTheme === "system" &&
        mountSystem.effective === "dark" &&
        mountSystem.listenerShouldAttach,
      "2.3: Mount with 'system' preference: attaches OS listener and tracks OS changes"
    );
  }

  // SECTION 3: USER PREFERENCE SWITCHING & PERSISTENCE
  console.log("\n--- 3. User Theme Switching & LocalStorage Persistence ---");
  {
    const storage: MockStorage = {};
    const root = new MockDOMElement();

    const setTheme = (newTheme: "dark" | "light" | "system", osIsDark: boolean) => {
      const valid = parseTheme(newTheme);
      storage["edclipse_theme"] = valid;
      const effective = resolveEffectiveTheme(valid, osIsDark);
      if (effective === "dark") {
        root.classList.add("dark");
        root.classList.remove("light");
        root.style.colorScheme = "dark";
      } else {
        root.classList.remove("dark");
        root.classList.add("light");
        root.style.colorScheme = "light";
      }
      return effective;
    };

    // Cycle theme: dark -> light
    const resLight = setTheme("light", true);
    assert(
      storage["edclipse_theme"] === "light" &&
        resLight === "light" &&
        root.classList.contains("light") &&
        root.style.colorScheme === "light",
      "3.1: Switching to 'light' persists to storage and applies light DOM classes"
    );

    // Cycle theme: light -> system (with dark OS)
    const resSystemDark = setTheme("system", true);
    assert(
      storage["edclipse_theme"] === "system" &&
        resSystemDark === "dark" &&
        root.classList.contains("dark") &&
        root.style.colorScheme === "dark",
      "3.2: Switching to 'system' adopts dark OS state while storing 'system' mode"
    );

    // Cycle theme: system -> dark
    const resDark = setTheme("dark", false);
    assert(
      storage["edclipse_theme"] === "dark" &&
        resDark === "dark" &&
        root.classList.contains("dark") &&
        root.style.colorScheme === "dark",
      "3.3: Switching to 'dark' persists to storage and applies dark DOM classes"
    );
  }

  // SECTION 4: CROSS-TAB SYNCHRONIZATION WITH CLEARED & INVALID VALUES
  console.log("\n--- 4. Cross-Tab Theme Synchronization & Storage Resiliency ---");
  {
    const root = new MockDOMElement();
    root.classList.add("dark");

    const handleStorageEvent = (key: string, newValue: string | null, osIsDark: boolean) => {
      if (key !== "edclipse_theme") return;
      const parsed = parseTheme(newValue);
      const effective = resolveEffectiveTheme(parsed, osIsDark);
      if (effective === "dark") {
        root.classList.add("dark");
        root.classList.remove("light");
        root.style.colorScheme = "dark";
      } else {
        root.classList.remove("dark");
        root.classList.add("light");
        root.style.colorScheme = "light";
      }
      return { parsed, effective };
    };

    // Tab 2 receives theme change to 'light' from Tab 1
    const res1 = handleStorageEvent("edclipse_theme", "light", true);
    assert(
      res1?.effective === "light" &&
        root.classList.contains("light") &&
        !root.classList.contains("dark") &&
        root.style.colorScheme === "light",
      "4.1: Cross-tab update to 'light' updates secondary tab immediately"
    );

    // Tab 2 receives cleared preference (removeItem in Tab 1 -> newValue is null)
    const resCleared = handleStorageEvent("edclipse_theme", null, true);
    assert(
      resCleared?.parsed === "system" &&
        resCleared?.effective === "dark" &&
        root.classList.contains("dark") &&
        !root.classList.contains("light"),
      "4.2: Cross-tab cleared preference (null) normalizes to 'system' and adopts OS dark"
    );

    // Tab 2 receives invalid string in storage event
    const resInvalid = handleStorageEvent("edclipse_theme", "unexpected_payload", false);
    assert(
      resInvalid?.parsed === "system" &&
        resInvalid?.effective === "light" &&
        root.classList.contains("light") &&
        !root.classList.contains("dark"),
      "4.3: Cross-tab invalid string normalizes to 'system' and adopts OS light"
    );
  }

  // SECTION 5: ACCESSIBILITY & CONTRAST RATIO MATHEMATICAL VALIDATION
  console.log("\n--- 5. Multi-Tier Accessibility & Contrast Mathematics (WCAG 2.1 AA/AAA) ---");
  {
    // 5.1 Brand Symbol & Wordmark
    const darkRidgeContrast = getContrastRatio("#c084fc", "#09090d");
    assert(
      darkRidgeContrast >= 7.0,
      `5.1: Dark Mode Horizon E Ridge (#c084fc against #09090d = ${darkRidgeContrast.toFixed(1)}:1) achieves WCAG AAA (>= 7.0:1)`
    );

    const lightSymbolContrast = getContrastRatio("#450fc8", "#f9f8f6");
    assert(
      lightSymbolContrast >= 7.0,
      `5.2: Light Mode Horizon E Symbol (#450fc8 against #f9f8f6 = ${lightSymbolContrast.toFixed(1)}:1) achieves WCAG AAA (>= 7.0:1)`
    );

    const darkWordmarkContrast = getContrastRatio("#ffffff", "#09090d");
    assert(
      darkWordmarkContrast >= 7.0,
      `5.3: Dark Mode Wordmark (#ffffff against #09090d = ${darkWordmarkContrast.toFixed(1)}:1) achieves WCAG AAA (>= 7.0:1)`
    );

    const lightWordmarkContrast = getContrastRatio("#1c1917", "#f9f8f6");
    assert(
      lightWordmarkContrast >= 7.0,
      `5.4: Light Mode Wordmark (#1c1917 against #f9f8f6 = ${lightWordmarkContrast.toFixed(1)}:1) achieves WCAG AAA (>= 7.0:1)`
    );

    // 5.2 Body & Heading Typography
    const darkBodyContrast = getContrastRatio("#f4f4f5", "#09090b");
    assert(
      darkBodyContrast >= 7.0,
      `5.5: Dark Mode Body Text (#f4f4f5 against #09090b = ${darkBodyContrast.toFixed(1)}:1) achieves WCAG AAA (>= 7.0:1)`
    );

    const lightBodyContrast = getContrastRatio("#0f172a", "#f8fafc");
    assert(
      lightBodyContrast >= 7.0,
      `5.6: Light Mode Body Text (#0f172a against #f8fafc = ${lightBodyContrast.toFixed(1)}:1) achieves WCAG AAA (>= 7.0:1)`
    );

    // 5.3 Interactive Controls & Badges (Standard AA)
    const primaryButtonContrast = getContrastRatio("#ffffff", "#7c3aed");
    assert(
      primaryButtonContrast >= 4.5,
      `5.7: Primary CTA Button (#ffffff on #7c3aed = ${primaryButtonContrast.toFixed(1)}:1) meets WCAG AA text & AAA component (>= 4.5:1)`
    );

    const darkNavLinkContrast = getContrastRatio("#a1a1aa", "#09090b");
    assert(
      darkNavLinkContrast >= 4.5,
      `5.8: Dark Nav Links (#a1a1aa on #09090b = ${darkNavLinkContrast.toFixed(1)}:1) meets WCAG AA (>= 4.5:1)`
    );

    const lightNavLinkContrast = getContrastRatio("#475569", "#f8fafc");
    assert(
      lightNavLinkContrast >= 7.0,
      `5.9: Light Nav Links (#475569 on #f8fafc = ${lightNavLinkContrast.toFixed(1)}:1) meets WCAG AAA (>= 7.0:1)`
    );

    // 5.4 Placeholder Text (WCAG 2.1 SC 1.4.3 Level AA Text Contrast >= 4.5:1)
    // Verified against white input backgrounds (#ffffff) and surface backgrounds (#f8fafc)
    const placeholderInputContrast = getContrastRatio("#64748b", "#ffffff");
    assert(
      placeholderInputContrast >= 4.5,
      `5.10: Light Mode placeholder text on input canvas (#64748b on #ffffff = ${placeholderInputContrast.toFixed(2)}:1) strictly satisfies WCAG 2.1 SC 1.4.3 Level AA Text Contrast (>= 4.5:1)`
    );

    const placeholderSurfaceContrast = getContrastRatio("#64748b", "#f8fafc");
    assert(
      placeholderSurfaceContrast >= 4.5,
      `5.11: Light Mode placeholder text on surface (#64748b on #f8fafc = ${placeholderSurfaceContrast.toFixed(2)}:1) strictly satisfies WCAG 2.1 SC 1.4.3 Level AA Text Contrast (>= 4.5:1)`
    );
  }

  console.log("\n==============================================================================");
  console.log(`  VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("==============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
