import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, "../prototypes/phase-2-8-batch-3/index.html");
const PROTOTYPE_URL = `file://${PROTOTYPE_HTML_PATH.replace(/\\/g, "/")}`;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, "../prototypes/phase-2-8-batch-3/screenshots");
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
  console.log(`Starting Phase 2.8 Batch 3 visual capture (Learner Space & Auth Studio)...`);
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

    // 1.1 My Learning - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('my-learning');
    });
    await desktopPage.waitForTimeout(300);
    const mlDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(mlDark, "01-batch-3-mylearning-dark-1440px.png");

    // 1.2 My Learning - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('my-learning');
    });
    await desktopPage.waitForTimeout(300);
    const mlLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(mlLight, "02-batch-3-mylearning-light-1440px.png");

    // 1.3 Subscribe Matrix - Dark (1440px, PKR)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('subscribe');
      // @ts-ignore
      setAssignedRegion('PKR');
    });
    await desktopPage.waitForTimeout(300);
    const subDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(subDark, "03-batch-3-subscribe-matrix-dark-1440px.png");

    // 1.4 Subscribe Matrix - Light (1440px, PKR)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('subscribe');
      // @ts-ignore
      setAssignedRegion('PKR');
    });
    await desktopPage.waitForTimeout(300);
    const subLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(subLight, "04-batch-3-subscribe-matrix-light-1440px.png");

    // 1.5 Subscribe Matrix - INR Regional (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('subscribe');
      // @ts-ignore
      setAssignedRegion('INR');
    });
    await desktopPage.waitForTimeout(300);
    const subINR = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(subINR, "05-batch-3-subscribe-matrix-inr-dark-1440px.png");

    // 1.6 Subscribe Matrix - USD Regional (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('subscribe');
      // @ts-ignore
      setAssignedRegion('USD');
    });
    await desktopPage.waitForTimeout(300);
    const subUSD = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(subUSD, "06-batch-3-subscribe-matrix-usd-dark-1440px.png");

    // 1.7 Register Page - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('register');
    });
    await desktopPage.waitForTimeout(300);
    const regDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(regDark, "07-batch-3-register-dark-1440px.png");

    // 1.8 Register Page - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('register');
    });
    await desktopPage.waitForTimeout(300);
    const regLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(regLight, "08-batch-3-register-light-1440px.png");

    // 1.9 Account Status - ACTIVE (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account-status');
      // @ts-ignore
      setSimulatedAccountStatus('ACTIVE');
    });
    await desktopPage.waitForTimeout(300);
    const accActive = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(accActive, "09-batch-3-account-status-active-dark-1440px.png");

    // 1.10 Account Status - UNVERIFIED (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account-status');
      // @ts-ignore
      setSimulatedAccountStatus('UNVERIFIED');
    });
    await desktopPage.waitForTimeout(300);
    const accUnverified = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(accUnverified, "10-batch-3-account-status-unverified-dark-1440px.png");

    // 1.11 Account Status - PENDING (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account-status');
      // @ts-ignore
      setSimulatedAccountStatus('PENDING');
    });
    await desktopPage.waitForTimeout(300);
    const accPending = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(accPending, "11-batch-3-account-status-pending-dark-1440px.png");

    // 1.12 Account Status - SUSPENDED (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account-status');
      // @ts-ignore
      setSimulatedAccountStatus('SUSPENDED');
    });
    await desktopPage.waitForTimeout(300);
    const accSuspended = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(accSuspended, "12-batch-3-account-status-suspended-dark-1440px.png");

    // 1.13 Learning Player - Cinema Stage & Drifting Watermark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('player');
      // @ts-ignore
      switchPlayerTab('overview');
    });
    await desktopPage.waitForTimeout(300);
    const playerCinema = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(playerCinema, "13-batch-3-player-cinema-dark-1440px.png");

    // 1.14 Learning Player - Notes Tab (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('player');
      // @ts-ignore
      switchPlayerTab('notes');
      // @ts-ignore
      insertPlayerTimestampNote();
    });
    await desktopPage.waitForTimeout(300);
    const playerNotes = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(playerNotes, "14-batch-3-player-notes-dark-1440px.png");

    // 1.15 Personal Library - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('library');
    });
    await desktopPage.waitForTimeout(300);
    const libDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(libDark, "15-batch-3-library-entitlements-dark-1440px.png");

    // 1.16 Personal Library - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('library');
    });
    await desktopPage.waitForTimeout(300);
    const libLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(libLight, "16-batch-3-library-entitlements-light-1440px.png");

    // 1.17 Bookmarks - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('bookmarks');
    });
    await desktopPage.waitForTimeout(300);
    const bookmarksDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(bookmarksDark, "17-batch-3-bookmarks-dark-1440px.png");

    // 1.18 Notes Notebook - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('notes');
    });
    await desktopPage.waitForTimeout(300);
    const notesDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(notesDark, "18-batch-3-notes-notebook-dark-1440px.png");

    // 1.19 Design Specs - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('specs');
    });
    await desktopPage.waitForTimeout(300);
    const specsDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(specsDark, "19-batch-3-design-specs-dark-1440px.png");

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
    await tabletPage.waitForTimeout(300);

    // 2.1 Tablet My Learning - Dark
    await tabletPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('my-learning');
    });
    await tabletPage.waitForTimeout(300);
    const tabletML = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabletML, "20-batch-3-tablet-768px-mylearning-dark.png");

    // 2.2 Tablet Player - Dark
    await tabletPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('player');
    });
    await tabletPage.waitForTimeout(300);
    const tabletPlayer = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabletPlayer, "21-batch-3-tablet-768px-player-dark.png");

    await tabletPage.close();

    // =========================================================================
    // 3. Mobile 375px Viewports
    // =========================================================================
    console.log("\n--- Capturing Mobile 375px ---");
    const mobilePage = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });

    await mobilePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(300);

    // 3.1 Mobile My Learning - Dark
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('my-learning');
    });
    await mobilePage.waitForTimeout(300);
    const mobileML = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobileML, "22-batch-3-mobile-375px-mylearning-dark.png");

    // 3.2 Mobile Subscribe Matrix - Light
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('subscribe');
      // @ts-ignore
      setAssignedRegion('PKR');
    });
    await mobilePage.waitForTimeout(300);
    const mobileSub = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobileSub, "23-batch-3-mobile-375px-subscribe-light.png");

    // 3.3 Mobile Player - Dark
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('player');
    });
    await mobilePage.waitForTimeout(300);
    const mobilePlayer = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobilePlayer, "24-batch-3-mobile-375px-player-dark.png");

    await mobilePage.close();

    // =========================================================================
    // 4. Mobile 320px Narrow & Wide 1920px
    // =========================================================================
    console.log("\n--- Capturing Extreme Viewports (320px & 1920px) ---");
    
    // 4.1 Mobile 320px Register - Dark
    const narrowPage = await browser.newPage({
      viewport: { width: 320, height: 700 },
      deviceScaleFactor: 2,
    });
    await narrowPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await narrowPage.waitForTimeout(300);
    await narrowPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('register');
    });
    await narrowPage.waitForTimeout(300);
    const narrowReg = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narrowReg, "25-batch-3-mobile-320px-register-dark.png");
    await narrowPage.close();

    // 4.2 Wide 1920px My Learning - Dark
    const widePage = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    await widePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await widePage.waitForTimeout(300);
    await widePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('my-learning');
    });
    await widePage.waitForTimeout(300);
    const wideML = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(wideML, "26-batch-3-wide-1920px-mylearning-dark.png");
    await widePage.close();

    console.log("\n✓ All 26 Phase 2.8 Batch 3 visual proofs captured successfully!");
  } catch (error) {
    console.error("Error capturing screenshots:", error);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

run();
