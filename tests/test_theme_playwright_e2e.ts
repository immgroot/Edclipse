/**
 * EDCLIPSE REAL PLAYWRIGHT E2E BROWSER TEST SUITE
 * Validates theme initialization, anti-FOUC first-frame behavior, hydration fidelity,
 * reload persistence, real cross-tab storage propagation, dynamic OS theme switching,
 * and actual rendered placeholder contrast against a real running Next.js instance using Chromium.
 */

import { chromium, Browser } from "playwright";
import { spawn, ChildProcess } from "child_process";
import http from "http";

const TEST_PORT = 3011;
const BASE_URL = `http://localhost:${TEST_PORT}`;

// Contrast calculation
function parseCssRgb(rgbStr: string | null | undefined): [number, number, number] | null {
  if (!rgbStr) return null;
  const match = rgbStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;
  return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
}

function getRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function getContrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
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

function waitForServer(url: string, timeoutMs: number = 30000): Promise<void> {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
          resolve();
        } else {
          retry();
        }
      });
      req.on("error", () => retry());
      req.end();
    };

    const retry = () => {
      if (Date.now() - startTime > timeoutMs) {
        reject(new Error(`Server at ${url} failed to start within ${timeoutMs}ms`));
      } else {
        setTimeout(check, 500);
      }
    };

    check();
  });
}

async function runBrowserTests() {
  console.log("==============================================================================");
  console.log("       EDCLIPSE PLAYWRIGHT REAL BROWSER E2E THEME VERIFICATION SUITE          ");
  console.log("==============================================================================\n");

  const isWin = process.platform === "win32";
  let serverProcess: any = null;
  let browser: Browser | null = null;

  try {
    console.log(`[1/4] Spawning Next.js production server on port ${TEST_PORT} (${process.platform})...`);
    serverProcess = spawn(
      isWin ? "cmd.exe" : "npx",
      isWin ? ["/c", `npx next start -p ${TEST_PORT}`] : ["next", "start", "-p", `${TEST_PORT}`],
      {
        stdio: "pipe",
        shell: isWin,
      }
    );

    serverProcess.stderr?.on("data", (d: any) => {
      const msg = d.toString();
      if (!msg.includes("ExperimentalWarning")) {
        // console.error(`[Server stderr]:`, msg);
      }
    });

    await waitForServer(BASE_URL, 30000);
    console.log(`[2/4] Next.js server is online at ${BASE_URL}.\n`);

    console.log(`[3/4] Launching Playwright Chromium headless instance...`);
    browser = await chromium.launch({ headless: true });
    console.log(`[4/4] Executing Real Browser Test Matrix...\n`);

    // -------------------------------------------------------------------------
    // TEST 1: Fresh Visit with Dark OS (no saved theme)
    // -------------------------------------------------------------------------
    console.log("--- 1. First Paint & Hydration: Fresh Visit with Dark OS ---");
    {
      const context = await browser.newContext({
        colorScheme: "dark",
      });
      const page = await context.newPage();
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      const isLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      const colorScheme = await page.evaluate(() => document.documentElement.style.colorScheme);

      assert(isDark && !isLight, "1.1: Fresh visit with Dark OS immediately resolves html.dark class");
      assert(colorScheme === "dark", "1.2: documentElement style.colorScheme is set to 'dark'");

      const hydrationErrors = consoleErrors.filter((e) =>
        e.toLowerCase().includes("hydration") || e.toLowerCase().includes("did not match")
      );
      assert(hydrationErrors.length === 0, "1.3: Zero React hydration mismatch errors on first paint", hydrationErrors.join("; "));

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 2: Fresh Visit with Light OS (no saved theme)
    // -------------------------------------------------------------------------
    console.log("\n--- 2. First Paint & Hydration: Fresh Visit with Light OS ---");
    {
      const context = await browser.newContext({
        colorScheme: "light",
      });
      const page = await context.newPage();
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const isLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      const colorScheme = await page.evaluate(() => document.documentElement.style.colorScheme);

      assert(isLight && !isDark, "2.1: Fresh visit with Light OS immediately resolves html.light class");
      assert(colorScheme === "light", "2.2: documentElement style.colorScheme is set to 'light'");

      const hydrationErrors = consoleErrors.filter((e) =>
        e.toLowerCase().includes("hydration") || e.toLowerCase().includes("did not match")
      );
      assert(hydrationErrors.length === 0, "2.3: Zero React hydration mismatch errors on light visit", hydrationErrors.join("; "));

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 3: Disagreement Matrix 1: Saved 'light' preference with Dark OS
    // -------------------------------------------------------------------------
    console.log("\n--- 3. Disagreement Matrix 1: Saved Light Preference on Dark OS ---");
    {
      const context = await browser.newContext({
        colorScheme: "dark",
      });

      // Pre-seed localStorage before page scripts execute and install mutation observer to track first-frame classes
      await context.addInitScript(() => {
        window.localStorage.setItem("edclipse_theme", "light");
        (window as any).__classMutations = [];
        const observer = new MutationObserver((mutations) => {
          for (const m of mutations) {
            if (m.type === "attributes" && m.attributeName === "class") {
              (window as any).__classMutations.push(document.documentElement.className);
            }
          }
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      });

      const page = await context.newPage();
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const isLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      const colorScheme = await page.evaluate(() => document.documentElement.style.colorScheme);

      assert(isLight && !isDark, "3.1: Saved 'light' preference strictly overrides Dark OS on initial paint (no dark-flash)");
      assert(colorScheme === "light", "3.2: documentElement style.colorScheme matches saved 'light'");

      // Verify first-frame zero flash: MutationObserver confirms documentElement never had 'dark'
      const classMutations: string[] = await page.evaluate(() => (window as any).__classMutations || []);
      const hadDarkFlash = classMutations.some((c) => c.split(/\s+/).includes("dark"));
      assert(!hadDarkFlash, "3.3: First-frame zero-flash: MutationObserver confirms documentElement class never contained 'dark'");

      const hydrationErrors = consoleErrors.filter((e) =>
        e.toLowerCase().includes("hydration") || e.toLowerCase().includes("did not match")
      );
      assert(hydrationErrors.length === 0, "3.4: Zero React hydration mismatch errors in disagreement state", hydrationErrors.join("; "));

      const storedVal = await page.evaluate(() => localStorage.getItem("edclipse_theme"));
      assert(storedVal === "light", "3.5: LocalStorage persists 'light' preference intact");

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 4: Disagreement Matrix 2: Saved 'dark' preference with Light OS
    // -------------------------------------------------------------------------
    console.log("\n--- 4. Disagreement Matrix 2: Saved Dark Preference on Light OS ---");
    {
      const context = await browser.newContext({
        colorScheme: "light",
      });

      // Pre-seed localStorage with 'dark' and install mutation observer to track first-frame classes
      await context.addInitScript(() => {
        window.localStorage.setItem("edclipse_theme", "dark");
        (window as any).__classMutations = [];
        const observer = new MutationObserver((mutations) => {
          for (const m of mutations) {
            if (m.type === "attributes" && m.attributeName === "class") {
              (window as any).__classMutations.push(document.documentElement.className);
            }
          }
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      });

      const page = await context.newPage();
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      const isLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      const colorScheme = await page.evaluate(() => document.documentElement.style.colorScheme);

      assert(isDark && !isLight, "4.1: Saved 'dark' preference strictly overrides Light OS on initial paint (no light-flash)");
      assert(colorScheme === "dark", "4.2: documentElement style.colorScheme matches saved 'dark'");

      // Verify first-frame zero flash: MutationObserver confirms documentElement never had 'light'
      const classMutations: string[] = await page.evaluate(() => (window as any).__classMutations || []);
      const hadLightFlash = classMutations.some((c) => c.split(/\s+/).includes("light"));
      assert(!hadLightFlash, "4.3: First-frame zero-flash: MutationObserver confirms documentElement class never contained 'light'");

      const hydrationErrors = consoleErrors.filter((e) =>
        e.toLowerCase().includes("hydration") || e.toLowerCase().includes("did not match")
      );
      assert(hydrationErrors.length === 0, "4.4: Zero React hydration mismatch errors in disagreement state", hydrationErrors.join("; "));

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 5: Reload Persistence
    // -------------------------------------------------------------------------
    console.log("\n--- 5. Reload Persistence & Continuity ---");
    {
      const context = await browser.newContext({ colorScheme: "dark" });
      await context.addInitScript(() => {
        window.localStorage.setItem("edclipse_theme", "light");
      });

      const page = await context.newPage();
      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      // Trigger full page reload
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const isLightAfterReload = await page.evaluate(() => document.documentElement.classList.contains("light"));
      const isDarkAfterReload = await page.evaluate(() => document.documentElement.classList.contains("dark"));

      assert(isLightAfterReload && !isDarkAfterReload, "5.1: Saved 'light' preference persists across full page reload");

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 6: Real Native Browser Cross-Tab Theme Synchronization
    // -------------------------------------------------------------------------
    console.log("\n--- 6. Real Native Browser Cross-Tab Theme Synchronization ---");
    {
      const context = await browser.newContext({ colorScheme: "dark" });
      const tab1 = await context.newPage();
      const tab2 = await context.newPage();

      await tab1.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await tab2.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await tab1.waitForTimeout(300);
      await tab2.waitForTimeout(300);

      // Tab 1 writes to localStorage alone; Tab 2 verifies propagation purely via real browser storage event
      await tab1.evaluate(() => {
        localStorage.setItem("edclipse_theme", "light");
      });

      // Wait for Tab 2 to receive native browser storage event and update DOM
      await tab2.waitForFunction(() => document.documentElement.classList.contains("light"), { timeout: 3000 });
      const tab2IsLight = await tab2.evaluate(() => document.documentElement.classList.contains("light"));
      assert(tab2IsLight, "6.1: Tab 1 writes to storage; Tab 2 natively updates to 'light' via real browser storage event");

      // Cleared storage: Tab 1 calls removeItem
      await tab1.evaluate(() => {
        localStorage.removeItem("edclipse_theme");
      });
      await tab2.waitForFunction(() => document.documentElement.classList.contains("dark"), { timeout: 3000 });
      const tab2RecoveredDark = await tab2.evaluate(() => document.documentElement.classList.contains("dark"));
      assert(tab2RecoveredDark, "6.2: Tab 1 removes storage; Tab 2 natively normalizes to 'system' (dark OS) via browser storage event");

      // Corrupted storage: Tab 1 writes invalid string
      await tab1.evaluate(() => {
        localStorage.setItem("edclipse_theme", "corrupted_garbage_state");
      });
      await tab2.waitForTimeout(300);
      const tab2HandledCorrupt = await tab2.evaluate(() => document.documentElement.classList.contains("dark"));
      assert(tab2HandledCorrupt, "6.3: Tab 1 writes invalid string; Tab 2 safely normalizes to 'system' (dark OS)");

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 7: Dynamic OS Theme Switching in System Mode
    // -------------------------------------------------------------------------
    console.log("\n--- 7. Dynamic OS Theme Switching in System Mode ---");
    {
      const context = await browser.newContext({ colorScheme: "dark" });
      await context.addInitScript(() => {
        window.localStorage.setItem("edclipse_theme", "system");
      });

      const page = await context.newPage();
      await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const initiallyDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      assert(initiallyDark, "7.1: In system mode on dark OS, resolves to dark");

      // Emulate live OS switch to light mode
      await page.emulateMedia({ colorScheme: "light" });
      await page.waitForTimeout(150);

      const switchedLight = await page.evaluate(() => document.documentElement.classList.contains("light"));
      assert(switchedLight, "7.2: Emulated OS change to light automatically transitions page to light mode");

      // Emulate live OS switch back to dark mode
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForTimeout(150);

      const switchedBackDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
      assert(switchedBackDark, "7.3: Emulated OS change back to dark automatically transitions page to dark mode");

      await context.close();
    }

    // -------------------------------------------------------------------------
    // TEST 8: Real Rendered Placeholder Contrast Compliance
    // -------------------------------------------------------------------------
    console.log("\n--- 8. Real Rendered Placeholder Contrast Compliance (WCAG 2.1 AA) ---");
    {
      const context = await browser.newContext({ colorScheme: "light" });
      await context.addInitScript(() => {
        window.localStorage.setItem("edclipse_theme", "light");
      });

      const page = await context.newPage();
      await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(300);

      const placeholderInput = page.locator("input[placeholder]").first();
      const inputExists = await placeholderInput.isVisible().catch(() => false);
      assert(inputExists, "8.1: Placeholder input element exists and is visible on /login");

      if (inputExists) {
        const computedStyles = await page.evaluate(() => {
          const input = document.querySelector("input[placeholder]") as HTMLInputElement;
          if (!input) return null;
          const inputBg = window.getComputedStyle(input).backgroundColor;
          const placeholderColor = window.getComputedStyle(input, "::placeholder").color;
          return { inputBg, placeholderColor };
        });

        const fgRgb = parseCssRgb(computedStyles?.placeholderColor);
        const bgRgb = parseCssRgb(computedStyles?.inputBg);

        assert(fgRgb !== null, `8.2: Successfully computed and parsed rendered placeholder color (${computedStyles?.placeholderColor})`);
        assert(bgRgb !== null, `8.3: Successfully computed and parsed rendered input background color (${computedStyles?.inputBg})`);

        if (fgRgb && bgRgb) {
          const contrast = getContrastRatio(fgRgb, bgRgb);
          assert(
            contrast >= 4.5,
            `8.4: Actual rendered placeholder text contrast (${computedStyles?.placeholderColor} on ${computedStyles?.inputBg} = ${contrast.toFixed(2)}:1) satisfies WCAG 2.1 SC 1.4.3 Level AA Text Contrast (>= 4.5:1)`
          );
        }
      }

      await context.close();
    }

  } finally {
    if (browser) {
      console.log("\nClosing Playwright browser...");
      await browser.close();
    }
    if (serverProcess) {
      console.log(`Terminating Next.js test server process (PID: ${serverProcess.pid})...`);
      if (isWin) {
        spawn("cmd.exe", ["/c", `taskkill /F /T /PID ${serverProcess.pid}`]);
      } else {
        serverProcess.kill("SIGTERM");
      }
    }
  }

  console.log("\n==============================================================================");
  console.log(`  PLAYWRIGHT TEST RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("==============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runBrowserTests().catch((err) => {
  console.error("Playwright E2E execution failed:", err);
  process.exit(1);
});
