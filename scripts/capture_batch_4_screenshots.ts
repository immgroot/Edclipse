import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, "../prototypes/phase-2-8-batch-4/index.html");
const PROTOTYPE_URL = `file://${PROTOTYPE_HTML_PATH.replace(/\\/g, "/")}`;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, "../prototypes/phase-2-8-batch-4/screenshots");
const ARTIFACT_SCREENSHOTS_DIR = process.env.SCREENSHOT_ARTIFACT_DIR
  ? path.resolve(process.env.SCREENSHOT_ARTIFACT_DIR)
  : "C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/screenshots";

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
  console.log(`Starting Phase 2.8 Batch 4 visual capture (Account, Wallet & Rewards Studio)...`);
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

    // 1.1 Account Profile - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account');
      // @ts-ignore
      setAssignedRegion('PKR');
    });
    await desktopPage.waitForTimeout(300);
    const accDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(accDark, "01-batch-4-account-profile-dark-1440px.png");

    // 1.2 Account Profile - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('account');
    });
    await desktopPage.waitForTimeout(300);
    const accLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(accLight, "02-batch-4-account-profile-light-1440px.png");

    // 1.3 Security & Sessions - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('security');
    });
    await desktopPage.waitForTimeout(300);
    const secDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(secDark, "03-batch-4-security-sessions-dark-1440px.png");

    // 1.4 Security & Sessions - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('security');
    });
    await desktopPage.waitForTimeout(300);
    const secLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(secLight, "04-batch-4-security-sessions-light-1440px.png");

    // 1.5 Digital Wallet - Dark (1440px, PKR)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('wallet');
      // @ts-ignore
      setAssignedRegion('PKR');
    });
    await desktopPage.waitForTimeout(300);
    const walDarkPkr = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(walDarkPkr, "05-batch-4-wallet-ledger-pkr-dark-1440px.png");

    // 1.6 Digital Wallet - Light (1440px, PKR)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('wallet');
      // @ts-ignore
      setAssignedRegion('PKR');
    });
    await desktopPage.waitForTimeout(300);
    const walLightPkr = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(walLightPkr, "06-batch-4-wallet-ledger-pkr-light-1440px.png");

    // 1.7 Digital Wallet - Dark (1440px, INR India residency)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('wallet');
      // @ts-ignore
      setAssignedRegion('INR');
    });
    await desktopPage.waitForTimeout(300);
    const walDarkInr = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(walDarkInr, "07-batch-4-wallet-inr-regional-dark-1440px.png");

    // 1.8 Digital Wallet - Dark (1440px, USD Global residency)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('wallet');
      // @ts-ignore
      setAssignedRegion('USD');
    });
    await desktopPage.waitForTimeout(300);
    const walDarkUsd = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(walDarkUsd, "08-batch-4-wallet-usd-regional-dark-1440px.png");

    // Reset region to PKR for remaining screenshots
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setAssignedRegion('PKR');
    });

    // 1.9 Rewards & Referrals - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('rewards');
    });
    await desktopPage.waitForTimeout(300);
    const rewDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(rewDark, "09-batch-4-rewards-referrals-dark-1440px.png");

    // 1.10 Rewards & Referrals - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('rewards');
    });
    await desktopPage.waitForTimeout(300);
    const rewLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(rewLight, "10-batch-4-rewards-referrals-light-1440px.png");

    // 1.11 Support Desk - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('support');
    });
    await desktopPage.waitForTimeout(300);
    const supDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(supDark, "11-batch-4-support-desk-thread-dark-1440px.png");

    // 1.12 Support Desk - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('support');
    });
    await desktopPage.waitForTimeout(300);
    const supLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(supLight, "12-batch-4-support-desk-thread-light-1440px.png");

    // 1.13 FAQ & Contact - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('faq-contact');
    });
    await desktopPage.waitForTimeout(300);
    const faqDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(faqDark, "13-batch-4-faq-contact-dark-1440px.png");

    // 1.14 FAQ & Contact - Light (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('faq-contact');
    });
    await desktopPage.waitForTimeout(300);
    const faqLight = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(faqLight, "14-batch-4-faq-contact-light-1440px.png");

    // 1.15 Legal Terms of Service - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('legal');
      // @ts-ignore
      switchLegalDoc('terms');
    });
    await desktopPage.waitForTimeout(300);
    const legTermsDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(legTermsDark, "15-batch-4-legal-terms-dark-1440px.png");

    // 1.16 Legal Copyright & Anti-Piracy - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('legal');
      // @ts-ignore
      switchLegalDoc('copyright');
    });
    await desktopPage.waitForTimeout(300);
    const legCopyDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(legCopyDark, "16-batch-4-legal-copyright-dark-1440px.png");

    // 1.17 Design Specs & Matrix - Dark (1440px)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('specs');
    });
    await desktopPage.waitForTimeout(300);
    const specsDark = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(specsDark, "17-batch-4-design-specs-matrix-dark-1440px.png");

    // =========================================================================
    // 2. Interactive Modals (Desktop 1440px)
    // =========================================================================
    console.log("\n--- Capturing Modals (1440px) ---");

    // 2.1 Top-Up Modal (SafePay, Presets, PKR)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('wallet');
      // @ts-ignore
      openModal('modal-topup');
    });
    await desktopPage.waitForTimeout(300);
    const modalTopup = await desktopPage.screenshot({ fullPage: false });
    await saveScreenshot(modalTopup, "18-batch-4-modal-topup-safepay-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('modal-topup');
    });

    // 2.2 Change Password Modal (with Step-Up 2FA)
    await desktopPage.evaluate(() => {
      // @ts-ignore
      switchView('security');
      // @ts-ignore
      openModal('modal-change-password');
    });
    await desktopPage.waitForTimeout(300);
    const modalPw = await desktopPage.screenshot({ fullPage: false });
    await saveScreenshot(modalPw, "19-batch-4-modal-change-password-mfa-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('modal-change-password');
    });

    // 2.3 Proof-of-Payment Receipt Viewer Modal
    await desktopPage.evaluate(() => {
      // @ts-ignore
      switchView('wallet');
      // @ts-ignore
      openModal('modal-view-receipt');
    });
    await desktopPage.waitForTimeout(300);
    const modalReceipt = await desktopPage.screenshot({ fullPage: false });
    await saveScreenshot(modalReceipt, "20-batch-4-modal-view-receipt-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('modal-view-receipt');
    });

    // 2.4 Create Support Ticket Modal
    await desktopPage.evaluate(() => {
      // @ts-ignore
      switchView('support');
      // @ts-ignore
      openModal('modal-create-ticket');
    });
    await desktopPage.waitForTimeout(300);
    const modalTicket = await desktopPage.screenshot({ fullPage: false });
    await saveScreenshot(modalTicket, "21-batch-4-modal-create-ticket-dark-1440px.png");
    await desktopPage.evaluate(() => {
      // @ts-ignore
      closeModal('modal-create-ticket');
    });

    await desktopPage.close();

    // =========================================================================
    // 3. Tablet (768px Viewport)
    // =========================================================================
    console.log("\n--- Capturing Tablet 768px ---");
    const tabletPage = await browser.newPage({
      viewport: { width: 768, height: 1024 },
      deviceScaleFactor: 2,
    });
    await tabletPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await tabletPage.waitForTimeout(300);

    // 3.1 Account Profile Tablet
    await tabletPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account');
    });
    await tabletPage.waitForTimeout(300);
    const tabAcc = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabAcc, "22-batch-4-tablet-768px-account-dark.png");

    // 3.2 Wallet Tablet
    await tabletPage.evaluate(() => {
      // @ts-ignore
      switchView('wallet');
    });
    await tabletPage.waitForTimeout(300);
    const tabWal = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabWal, "23-batch-4-tablet-768px-wallet-dark.png");

    // 3.3 Support Desk Tablet
    await tabletPage.evaluate(() => {
      // @ts-ignore
      switchView('support');
    });
    await tabletPage.waitForTimeout(300);
    const tabSup = await tabletPage.screenshot({ fullPage: true });
    await saveScreenshot(tabSup, "24-batch-4-tablet-768px-support-dark.png");

    await tabletPage.close();

    // =========================================================================
    // 4. Mobile Standard (375px Viewport)
    // =========================================================================
    console.log("\n--- Capturing Mobile Standard 375px ---");
    const mobilePage = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });
    await mobilePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(300);

    // 4.1 Account Profile Mobile
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('account');
    });
    await mobilePage.waitForTimeout(300);
    const mobAcc = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobAcc, "25-batch-4-mobile-375px-account-dark.png");

    // 4.2 Wallet Mobile
    await mobilePage.evaluate(() => {
      // @ts-ignore
      switchView('wallet');
    });
    await mobilePage.waitForTimeout(300);
    const mobWal = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobWal, "26-batch-4-mobile-375px-wallet-dark.png");

    // 4.3 Rewards Mobile (Light)
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('light');
      // @ts-ignore
      switchView('rewards');
    });
    await mobilePage.waitForTimeout(300);
    const mobRew = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobRew, "27-batch-4-mobile-375px-rewards-light.png");

    // 4.4 Support Desk Mobile
    await mobilePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('support');
    });
    await mobilePage.waitForTimeout(300);
    const mobSup = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobSup, "28-batch-4-mobile-375px-support-dark.png");

    await mobilePage.close();

    // =========================================================================
    // 5. Mobile Narrow (320px Viewport)
    // =========================================================================
    console.log("\n--- Capturing Mobile Narrow 320px ---");
    const narrowPage = await browser.newPage({
      viewport: { width: 320, height: 640 },
      deviceScaleFactor: 2,
    });
    await narrowPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await narrowPage.waitForTimeout(300);

    // 5.1 Security 320px
    await narrowPage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('security');
    });
    await narrowPage.waitForTimeout(300);
    const narSec = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narSec, "29-batch-4-mobile-320px-security-dark.png");

    // 5.2 Wallet 320px
    await narrowPage.evaluate(() => {
      // @ts-ignore
      switchView('wallet');
    });
    await narrowPage.waitForTimeout(300);
    const narWal = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narWal, "30-batch-4-mobile-320px-wallet-dark.png");

    await narrowPage.close();

    // =========================================================================
    // 6. Ultra-Wide Desktop (1920px Viewport)
    // =========================================================================
    console.log("\n--- Capturing Ultra-Wide Desktop 1920px ---");
    const widePage = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
    });
    await widePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await widePage.waitForTimeout(300);

    // 6.1 Wallet 1920px
    await widePage.evaluate(() => {
      // @ts-ignore
      setTheme('dark');
      // @ts-ignore
      switchView('wallet');
    });
    await widePage.waitForTimeout(300);
    const wideWal = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(wideWal, "31-batch-4-wide-1920px-wallet-dark.png");

    // 6.2 Account 1920px
    await widePage.evaluate(() => {
      // @ts-ignore
      switchView('account');
    });
    await widePage.waitForTimeout(300);
    const wideAcc = await widePage.screenshot({ fullPage: true });
    await saveScreenshot(wideAcc, "32-batch-4-wide-1920px-account-dark.png");

    await widePage.close();

    console.log("\n[SUCCESS] All 32 Phase 2.8 Batch 4 visual proof screenshots captured successfully!");
  } catch (err) {
    console.error("[ERROR] Failed capturing screenshots:", err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

run();
