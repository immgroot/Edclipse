import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, "../prototypes/phase-2-8-batch-1/index.html");
const PROTOTYPE_URL = `file://${PROTOTYPE_HTML_PATH.replace(/\\/g, "/")}`;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, "../prototypes/phase-2-8-batch-1/screenshots");
const ARTIFACT_SCREENSHOTS_DIR = "C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/screenshots";

// Ensure dirs exist
fs.mkdirSync(LOCAL_SCREENSHOTS_DIR, { recursive: true });
fs.mkdirSync(ARTIFACT_SCREENSHOTS_DIR, { recursive: true });

async function saveScreenshot(buffer: Buffer, filename: string) {
  const p1 = path.join(LOCAL_SCREENSHOTS_DIR, filename);
  const p2 = path.join(ARTIFACT_SCREENSHOTS_DIR, filename);
  fs.writeFileSync(p1, buffer);
  fs.writeFileSync(p2, buffer);
  console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
}

async function run() {
  console.log(`Starting Phase 2.8 Batch 1 visual capture...`);
  console.log(`Prototype URL: ${PROTOTYPE_URL}`);

  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Desktop 1440px Viewport
    const desktopPage = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });

    await desktopPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await desktopPage.waitForTimeout(500);

    // Desktop Dark Mode (Full Page)
    const darkFullBuffer = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(darkFullBuffer, "01-batch-1-primitives-studio-dark.png");

    // Close-up: Buttons Dark
    const buttonsDark = await desktopPage.locator("#buttons").screenshot();
    await saveScreenshot(buttonsDark, "05-buttons-matrix-dark.png");

    // Close-up: Course Cards Dark
    const cardsDark = await desktopPage.locator("#coursecards").screenshot();
    await saveScreenshot(cardsDark, "06-coursecards-matrix-dark.png");

    // Switch to Light Mode
    await desktopPage.click("#themeToggleBtn");
    await desktopPage.waitForTimeout(400);

    // Desktop Light Mode (Full Page)
    const lightFullBuffer = await desktopPage.screenshot({ fullPage: true });
    await saveScreenshot(lightFullBuffer, "02-batch-1-primitives-studio-light.png");

    // Close-up: Buttons Light
    const buttonsLight = await desktopPage.locator("#buttons").screenshot();
    await saveScreenshot(buttonsLight, "07-buttons-matrix-light.png");

    // Close-up: Course Cards Light
    const cardsLight = await desktopPage.locator("#coursecards").screenshot();
    await saveScreenshot(cardsLight, "08-coursecards-matrix-light.png");

    await desktopPage.close();

    // 2. Mobile 375px Viewport
    const mobilePage = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });

    await mobilePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(500);

    // Mobile Dark Mode
    const mobileDarkBuffer = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobileDarkBuffer, "03-batch-1-mobile-dark.png");

    // Switch to Light Mode
    await mobilePage.click("#themeToggleBtn");
    await mobilePage.waitForTimeout(400);

    // Mobile Light Mode
    const mobileLightBuffer = await mobilePage.screenshot({ fullPage: true });
    await saveScreenshot(mobileLightBuffer, "04-batch-1-mobile-light.png");

    await mobilePage.close();

    console.log("Visual verification screenshots captured successfully!");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Screenshot capture failed:", err);
  process.exit(1);
});
