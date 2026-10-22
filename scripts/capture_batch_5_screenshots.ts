import { chromium } from "playwright";
import path from "path";
import fs from "fs";
import { pathToFileURL } from "url";

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, "../prototypes/phase-2-8-batch-5/index.html");
const PROTOTYPE_URL = pathToFileURL(PROTOTYPE_HTML_PATH).href;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, "../prototypes/phase-2-8-batch-5/screenshots");
const ARTIFACT_SCREENSHOTS_DIR = path.resolve("C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/screenshots");

fs.mkdirSync(LOCAL_SCREENSHOTS_DIR, { recursive: true });
try {
  fs.mkdirSync(ARTIFACT_SCREENSHOTS_DIR, { recursive: true });
} catch (e) {
  // ignore
}

async function saveScreenshot(buffer: Buffer, filename: string) {
  const p1 = path.join(LOCAL_SCREENSHOTS_DIR, filename);
  fs.writeFileSync(p1, buffer);
  try {
    const p2 = path.join(ARTIFACT_SCREENSHOTS_DIR, filename);
    fs.writeFileSync(p2, buffer);
  } catch (e) {
    // ignore
  }
  console.log(`[CAPTURE] Saved: ${filename} (${buffer.length} bytes)`);
}

async function run() {
  console.log(`Starting Phase 2.8 Batch 5 Visual Proof Battery (Web Admin & Staff Console)...`);
  console.log(`Prototype URL: ${PROTOTYPE_URL}`);

  const browser = await chromium.launch({ headless: true });

  try {
    // =========================================================================
    // 1. Desktop Standard 1440x900 Viewport
    // =========================================================================
    console.log("\n--- Capturing Desktop 1440px ---");
    const desktopPage = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });

    await desktopPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await desktopPage.waitForTimeout(500);

    // 01: Executive Dashboard - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('OWNER');
      // @ts-ignore
      switchView('dashboard');
    });
    await desktopPage.waitForTimeout(300);
    let buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "01-batch-5-executive-dashboard-dark-1440px.png");

    // 02: Executive Dashboard - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('dashboard');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "02-batch-5-executive-dashboard-light-1440px.png");

    // 03: Student & Account Directory - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('users');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "03-batch-5-users-directory-dark-1440px.png");

    // 04: Student & Account Directory - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('users');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "04-batch-5-users-directory-light-1440px.png");

    // 05: 360 User Detail Full View - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('user-detail');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "05-batch-5-user-360-detail-dark-1440px.png");

    // 06: 360 User Inspector Slide-Over Drawer - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      switchView('users');
      // @ts-ignore
      openDrawer('user-360');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "06-batch-5-drawer-user-360-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeDrawer('user-360');
    });

    // 07: Multi-Rail Payments Ledger - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('payments');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "07-batch-5-payments-ledger-dark-1440px.png");

    // 08: Multi-Rail Payments Ledger - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('payments');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "08-batch-5-payments-ledger-light-1440px.png");

    // 09: Wire Transfer Review & Receipt Modal - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('payments');
      // @ts-ignore
      openModal('wire-review');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "09-batch-5-modal-wire-review-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('wire-review');
    });

    // 10: Course Catalog Management - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('courses');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "10-batch-5-courses-catalog-dark-1440px.png");

    // 11: Course Catalog Management - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('courses');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "11-batch-5-courses-catalog-light-1440px.png");

    // 12: Course Edit Modal - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      openModal('course-edit');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "12-batch-5-modal-course-edit-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('course-edit');
    });

    // 13: Curriculum Asset Studio - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('content');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "13-batch-5-curriculum-studio-dark-1440px.png");

    // 14: 30-Day Membership Tiers & Quotas - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('membership-tiers');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "14-batch-5-membership-tiers-dark-1440px.png");

    // 15: Course Access Matrix - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('access-matrix');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "15-batch-5-access-matrix-dark-1440px.png");

    // 16: Staff Support Console & SLA - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('support');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "16-batch-5-support-console-dark-1440px.png");

    // 17: Staff Support Console - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('support');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "17-batch-5-support-console-light-1440px.png");

    // 18: Central Audit Log Explorer - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('audit');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "18-batch-5-audit-log-dark-1440px.png");

    // 19: RBAC 4.0 Capability Locked View - Content Lead on Payments (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('CONTENT_LEAD');
      // @ts-ignore
      switchView('payments');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "19-batch-5-rbac-locked-content-lead-payments-dark-1440px.png");

    // 20: RBAC 4.0 Capability Locked View - Support Agent on Courses (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('SUPPORT_AGENT');
      // @ts-ignore
      switchView('courses');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "20-batch-5-rbac-locked-support-agent-courses-dark-1440px.png");

    // 21: Break-Glass Escalation Modal - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('OWNER');
      // @ts-ignore
      switchView('platform-team');
      // @ts-ignore
      openModal('break-glass');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "21-batch-5-modal-break-glass-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('break-glass');
    });

    // 22: Platform Team Roster - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('platform-team');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "22-batch-5-platform-team-dark-1440px.png");

    // 23: Platform Health Center - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('health');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "23-batch-5-health-diagnostics-dark-1440px.png");

    // 24: Regional Pricing & Settings - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('settings');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "24-batch-5-settings-regional-dark-1440px.png");

    // 25: Feature Flags & Maintenance - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('features');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "25-batch-5-feature-flags-dark-1440px.png");

    // 26: One-Time Free Trial Review Queue - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('trial-reviews');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "26-batch-5-trial-reviews-queue-dark-1440px.png");

    // 27: Rewards & Loyalty Program - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('rewards');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "27-batch-5-rewards-loyalty-dark-1440px.png");

    // 28: Promotional Offers & Coupons - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('offers');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "28-batch-5-offers-coupons-dark-1440px.png");

    // 29: Dynamic Homepage Shelves - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "29-batch-5-homepage-shelves-dark-1440px.png");

    // 30: Knowledgebase FAQ Administration - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('faq');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "30-batch-5-faq-administration-dark-1440px.png");

    // 31: Decommissioned Tracks View - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('tracks');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "31-batch-5-tracks-decommissioned-dark-1440px.png");

    // 32: Emergency Owner Claim Wizard - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('claim-owner');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "32-batch-5-claim-owner-wizard-dark-1440px.png");

    // 33: Command Palette (Ctrl+K) - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('dashboard');
      // @ts-ignore
      openModal('command-palette');
    });
    await desktopPage.waitForTimeout(300);
    buf = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "33-batch-5-modal-command-palette-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('command-palette');
    });

    await desktopPage.close();

    // =========================================================================
    // 2. Desktop Widescreen 1920x1080 Viewport
    // =========================================================================
    console.log("\n--- Capturing Widescreen 1920px ---");
    const widePage = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });

    await widePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await widePage.waitForTimeout(500);

    // 34: Executive Dashboard - Dark (1920px)
    await widePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('OWNER');
      // @ts-ignore
      switchView('dashboard');
    });
    await widePage.waitForTimeout(300);
    buf = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "34-batch-5-wide-1920px-dashboard-dark.png");

    // 35: Multi-Rail Payments - Dark (1920px)
    await widePage.evaluate(() => {
      // @ts-ignore
      switchView('payments');
    });
    await widePage.waitForTimeout(300);
    buf = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "35-batch-5-wide-1920px-payments-dark.png");

    // 36: Student Directory - Dark (1920px)
    await widePage.evaluate(() => {
      // @ts-ignore
      switchView('users');
    });
    await widePage.waitForTimeout(300);
    buf = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "36-batch-5-wide-1920px-users-dark.png");

    await widePage.close();

    // =========================================================================
    // 3. Tablet 768x1024 Viewport
    // =========================================================================
    console.log("\n--- Capturing Tablet 768px ---");
    const tabletPage = await browser.newPage({
      viewport: { width: 768, height: 1024 },
      deviceScaleFactor: 2,
    });

    await tabletPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await tabletPage.waitForTimeout(500);

    // 37: Dashboard - Dark (768px)
    await tabletPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('OWNER');
      // @ts-ignore
      switchView('dashboard');
    });
    await tabletPage.waitForTimeout(300);
    buf = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "37-batch-5-tablet-768px-dashboard-dark.png");

    // 38: Users Directory - Dark (768px)
    await tabletPage.evaluate(() => {
      // @ts-ignore
      switchView('users');
    });
    await tabletPage.waitForTimeout(300);
    buf = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "38-batch-5-tablet-768px-users-dark.png");

    // 39: Payments Ledger - Dark (768px)
    await tabletPage.evaluate(() => {
      // @ts-ignore
      switchView('payments');
    });
    await tabletPage.waitForTimeout(300);
    buf = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "39-batch-5-tablet-768px-payments-dark.png");

    await tabletPage.close();

    // =========================================================================
    // 4. Mobile 375x812 Viewport
    // =========================================================================
    console.log("\n--- Capturing Mobile 375px ---");
    const mobilePage = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });

    await mobilePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(500);

    // 40: Dashboard - Dark (375px)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      setPersona('OWNER');
      // @ts-ignore
      switchView('dashboard');
    });
    await mobilePage.waitForTimeout(300);
    buf = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "40-batch-5-mobile-375px-dashboard-dark.png");

    // 41: Payments Ledger - Dark (375px)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      switchView('payments');
    });
    await mobilePage.waitForTimeout(300);
    buf = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "41-batch-5-mobile-375px-payments-dark.png");

    // 42: Support Console - Dark (375px)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      switchView('support');
    });
    await mobilePage.waitForTimeout(300);
    buf = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "42-batch-5-mobile-375px-support-dark.png");

    // 43: Users Directory - Light (375px)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('users');
    });
    await mobilePage.waitForTimeout(300);
    buf = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(buf, "43-batch-5-mobile-375px-users-light.png");

    await mobilePage.close();

    console.log(`\n[SUCCESS] Completed capture battery! Total 43 screenshots saved.`);
  } catch (err) {
    console.error("Error during capture battery:", err);
    throw err;
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Fatal capture script error:", err);
  process.exit(1);
});
