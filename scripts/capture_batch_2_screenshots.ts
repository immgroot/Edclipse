import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, "../prototypes/phase-2-8-batch-2/index.html");
const PROTOTYPE_URL = `file://${PROTOTYPE_HTML_PATH.replace(/\\/g, "/")}`;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, "../prototypes/phase-2-8-batch-2/screenshots");
const ARTIFACT_SCREENSHOTS_DIR = process.env.SCREENSHOT_ARTIFACT_DIR
  ? path.resolve(process.env.SCREENSHOT_ARTIFACT_DIR)
  : path.resolve("C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/screenshots");

fs.mkdirSync(LOCAL_SCREENSHOTS_DIR, { recursive: true });
if (ARTIFACT_SCREENSHOTS_DIR) {
  fs.mkdirSync(ARTIFACT_SCREENSHOTS_DIR, { recursive: true });
}

async function saveScreenshot(buffer: Buffer, filename: string) {
  const p1 = path.join(LOCAL_SCREENSHOTS_DIR, filename);
  fs.writeFileSync(p1, buffer);
  if (ARTIFACT_SCREENSHOTS_DIR) {
    const p2 = path.join(ARTIFACT_SCREENSHOTS_DIR, filename);
    fs.writeFileSync(p2, buffer);
  }
  console.log(`[CAPTURE] Saved: ${filename} (${buffer.length} bytes)`);
}

async function run() {
  console.log(`Starting Phase 2.8 Batch 2 visual capture (Refined)...`);
  console.log(`Prototype URL: ${PROTOTYPE_URL}`);

  const browser = await chromium.launch({ headless: true });

  try {
    // =========================================================================
    // 1. Desktop 1440px Viewports
    // =========================================================================
    console.log("\n--- Capturing Desktop 1440px ---");
    const desktopPage = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });

    await desktopPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await desktopPage.waitForTimeout(500);

    // 1.1 Homepage - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
      // @ts-ignore
      setPricingRegion('GLOBAL');
    });
    await desktopPage.waitForTimeout(300);
    const hpDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(hpDark, "01-batch-2-homepage-dark-1440px.png");

    // 1.2 Homepage - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('homepage');
      // @ts-ignore
      setPricingRegion('GLOBAL');
    });
    await desktopPage.waitForTimeout(300);
    const hpLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(hpLight, "02-batch-2-homepage-light-1440px.png");

    // 1.3 Course Catalog - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('catalog');
    });
    await desktopPage.waitForTimeout(300);
    const catDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(catDark, "03-batch-2-catalog-dark-1440px.png");

    // 1.4 Course Catalog - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('catalog');
    });
    await desktopPage.waitForTimeout(300);
    const catLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(catLight, "04-batch-2-catalog-light-1440px.png");

    // 1.5 Course Details - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('details');
    });
    await desktopPage.waitForTimeout(300);
    const detailsDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(detailsDark, "05-batch-2-details-dark-1440px.png");

    // 1.6 Course Details - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('details');
    });
    await desktopPage.waitForTimeout(300);
    const detailsLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(detailsLight, "06-batch-2-details-light-1440px.png");

    // 1.7 Component Matrix & Economics Audit - Dark
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('docs');
    });
    await desktopPage.waitForTimeout(300);
    const docsDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(docsDark, "07-batch-2-component-specs-dark.png");

    // 1.8 Regional Pricing Simulation in Catalog (PKR - Pakistan)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('catalog');
      // @ts-ignore
      setPricingRegion('PK');
    });
    await desktopPage.waitForTimeout(300);
    const regPkr = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(regPkr, "19-batch-2-catalog-regional-pkr.png");

    // 1.9 Skeleton Loading State Simulation (Homepage)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      switchView('homepage');
      // @ts-ignore
      toggleSkeletonLoading();
    });
    await desktopPage.waitForTimeout(300);
    const skeletonLoading = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(skeletonLoading, "20-batch-2-homepage-skeleton-loading.png");

    // Reset skeleton and region
    await desktopPage.evaluate(() => {
      // @ts-ignore
      toggleSkeletonLoading();
      // @ts-ignore
      setPricingRegion('GLOBAL');
    });

    await desktopPage.close();

    // =========================================================================
    // 2. Tablet 768px Viewports
    // =========================================================================
    console.log("\n--- Capturing Tablet 768px ---");
    const tabletPage = await browser.newPage({
      viewport: { width: 768, height: 1024 },
      deviceScaleFactor: 2,
    });
    await tabletPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });

    // Tablet Homepage Dark
    await tabletPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
    });
    await tabletPage.waitForTimeout(300);
    const tabHpDark = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabHpDark, "08-batch-2-tablet-768px-homepage-dark.png");

    // Tablet Catalog Light
    await tabletPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('catalog');
    });
    await tabletPage.waitForTimeout(300);
    const tabCatLight = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabCatLight, "09-batch-2-tablet-768px-catalog-light.png");

    await tabletPage.close();

    // =========================================================================
    // 3. Mobile 375px Viewports (iPhone Standard)
    // =========================================================================
    console.log("\n--- Capturing Mobile 375px ---");
    const mobilePage = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });
    await mobilePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });

    // 3.1 Mobile Homepage Dark
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
    });
    await mobilePage.waitForTimeout(300);
    const mobHpDark = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobHpDark, "10-batch-2-mobile-375px-homepage-dark.png");

    // 3.2 Mobile Homepage Light
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('homepage');
    });
    await mobilePage.waitForTimeout(300);
    const mobHpLight = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobHpLight, "11-batch-2-mobile-375px-homepage-light.png");

    // 3.3 Mobile Catalog Dark
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('catalog');
    });
    await mobilePage.waitForTimeout(300);
    const mobCatDark = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobCatDark, "12-batch-2-mobile-375px-catalog-dark.png");

    // 3.4 Mobile Course Details Light
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('details');
    });
    await mobilePage.waitForTimeout(300);
    const mobDetLight = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobDetLight, "13-batch-2-mobile-375px-details-light.png");

    // 3.5 Mobile Navigation Drawer Open (Dark)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
      // @ts-ignore
      toggleMobileMenu();
    });
    await mobilePage.waitForTimeout(300);
    const mobDrawerDark = await mobilePage.screenshot({ fullPage: false });
    await saveScreenshot(mobDrawerDark, "14-batch-2-mobile-drawer-open-dark.png");

    // 3.6 Mobile Catalog Filter Drawer Open (Dark)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      toggleMobileMenu(); // close nav drawer
      // @ts-ignore
      switchView('catalog');
      // @ts-ignore
      toggleMobileFilterDrawer(); // open filter drawer
    });
    await mobilePage.waitForTimeout(300);
    const mobFilterDrawer = await mobilePage.screenshot({ fullPage: false });
    await saveScreenshot(mobFilterDrawer, "18-batch-2-mobile-catalog-filter-drawer.png");

    await mobilePage.close();

    // =========================================================================
    // 4. Ultra-Narrow 320px Viewport (Stress Test)
    // =========================================================================
    console.log("\n--- Capturing Ultra-Narrow 320px ---");
    const narrowPage = await browser.newPage({
      viewport: { width: 320, height: 640 },
      deviceScaleFactor: 2,
    });
    await narrowPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });

    // 4.1 320px Homepage Dark
    await narrowPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
    });
    await narrowPage.waitForTimeout(300);
    const narrowHpDark = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narrowHpDark, "15-batch-2-mobile-320px-homepage-dark.png");

    // 4.2 320px Catalog Light
    await narrowPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('catalog');
    });
    await narrowPage.waitForTimeout(300);
    const narrowCatLight = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narrowCatLight, "16-batch-2-mobile-320px-catalog-light.png");

    await narrowPage.close();

    // =========================================================================
    // 5. Wide Desktop 1920px (Ultra-Wide Test)
    // =========================================================================
    console.log("\n--- Capturing Wide Desktop 1920px ---");
    const widePage = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    await widePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });

    await widePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('homepage');
    });
    await widePage.waitForTimeout(300);
    const wideHpDark = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(wideHpDark, "17-batch-2-wide-1920px-homepage-dark.png");

    await widePage.close();

    console.log("\n>>> ALL 20 BATCH 2 VISUAL PROOFS SUCCESSFULLY CAPTURED <<<");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Visual capture error:", err);
  process.exit(1);
});
