import { chromium } from "playwright";
import path from "path";
import fs from "fs";

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, "../prototypes/phase-2-8-batch-1/index.html");
const PROTOTYPE_URL = `file://${PROTOTYPE_HTML_PATH.replace(/\\/g, "/")}`;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, "../prototypes/phase-2-8-batch-1/screenshots");
const ARTIFACT_SCREENSHOTS_DIR = process.env.SCREENSHOT_ARTIFACT_DIR
  ? path.resolve(process.env.SCREENSHOT_ARTIFACT_DIR)
  : null;

// Ensure dirs exist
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
  console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
}

async function run() {
  console.log(`Starting Phase 2.8 Batch 1 visual capture...`);
  console.log(`Prototype URL: ${PROTOTYPE_URL}`);

  const browser = await chromium.launch({ headless: true });

  try {
    // -------------------------------------------------------------------------
    // 1. Desktop 1440px Viewport (Prototype Studio)
    // -------------------------------------------------------------------------
    console.log("\n--- Capturing Studio Desktop 1440px ---");
    const desktopPage = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });

    await desktopPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await desktopPage.waitForTimeout(400);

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

    // -------------------------------------------------------------------------
    // 2. Mobile 375px Viewport (Prototype Studio)
    // -------------------------------------------------------------------------
    console.log("\n--- Capturing Studio Mobile 375px ---");
    const mobilePage = await browser.newPage({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });

    await mobilePage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(400);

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

    // -------------------------------------------------------------------------
    // 3. Mobile 320px Ultra-Narrow Viewport (Prototype Studio)
    // -------------------------------------------------------------------------
    console.log("\n--- Capturing Studio Mobile 320px Ultra-Narrow ---");
    const narrowPage = await browser.newPage({
      viewport: { width: 320, height: 640 },
      deviceScaleFactor: 2,
    });

    await narrowPage.goto(PROTOTYPE_URL, { waitUntil: "networkidle" });
    await narrowPage.waitForTimeout(400);

    // 320px Dark Mode
    const narrowDarkBuffer = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narrowDarkBuffer, "09-batch-1-mobile-320px-dark.png");

    // Switch to Light Mode
    await narrowPage.click("#themeToggleBtn");
    await narrowPage.waitForTimeout(400);

    // 320px Light Mode
    const narrowLightBuffer = await narrowPage.screenshot({ fullPage: true });
    await saveScreenshot(narrowLightBuffer, "10-batch-1-mobile-320px-light.png");

    await narrowPage.close();

    // -------------------------------------------------------------------------
    // 4. Real Web Application: Login & Notes (/login & /notes on Next.js 3012)
    // -------------------------------------------------------------------------
    console.log("\n--- Capturing Real Web Application Surfaces ---");
    // Web Login Dark
    const webDarkPage = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    await webDarkPage.goto("http://localhost:3012/login", { waitUntil: "domcontentloaded" });
    await webDarkPage.evaluate(() => {
      localStorage.setItem("edclipse_theme", "dark");
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
      document.documentElement.style.colorScheme = "dark";
    });
    await webDarkPage.reload({ waitUntil: "domcontentloaded" });
    await webDarkPage.waitForTimeout(600);
    const loginDark = await webDarkPage.screenshot({ fullPage: false });
    await saveScreenshot(loginDark, "11-real-web-login-dark.png");

    // Notes Dark
    await webDarkPage.goto("http://localhost:3012/notes", { waitUntil: "domcontentloaded" });
    await webDarkPage.waitForTimeout(600);
    const notesDark = await webDarkPage.screenshot({ fullPage: false });
    await saveScreenshot(notesDark, "13-real-web-notes-dark.png");
    await webDarkPage.close();

    // Web Login Light
    const webLightPage = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    await webLightPage.goto("http://localhost:3012/login", { waitUntil: "domcontentloaded" });
    await webLightPage.evaluate(() => {
      localStorage.setItem("edclipse_theme", "light");
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
      document.documentElement.style.colorScheme = "light";
    });
    await webLightPage.reload({ waitUntil: "domcontentloaded" });
    await webLightPage.waitForTimeout(600);
    const loginLight = await webLightPage.screenshot({ fullPage: false });
    await saveScreenshot(loginLight, "12-real-web-login-light.png");

    // Notes Light
    await webLightPage.goto("http://localhost:3012/notes", { waitUntil: "domcontentloaded" });
    await webLightPage.waitForTimeout(600);
    const notesLight = await webLightPage.screenshot({ fullPage: false });
    await saveScreenshot(notesLight, "14-real-web-notes-light.png");
    await webLightPage.close();

    // -------------------------------------------------------------------------
    // 5. Real Desktop Application: AboutView (Vite Preview on 4173)
    // -------------------------------------------------------------------------
    console.log("\n--- Capturing Real Desktop Application Surfaces ---");
    // Desktop Dark
    const desktopDarkPage = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
    });
    await desktopDarkPage.goto("http://localhost:4173/#about?auto_auth&theme=dark", { waitUntil: "domcontentloaded" });
    await desktopDarkPage.waitForTimeout(800);
    const desktopAboutDark = await desktopDarkPage.screenshot({ fullPage: false });
    await saveScreenshot(desktopAboutDark, "15-real-desktop-about-dark.png");
    await desktopDarkPage.close();

    // Desktop Light
    const desktopLightPage = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
    });
    await desktopLightPage.goto("http://localhost:4173/#about?auto_auth&theme=light", { waitUntil: "domcontentloaded" });
    await desktopLightPage.waitForTimeout(800);
    const desktopAboutLight = await desktopLightPage.screenshot({ fullPage: false });
    await saveScreenshot(desktopAboutLight, "16-real-desktop-about-light.png");
    await desktopLightPage.close();

    console.log("\nAll 16 visual verification screenshots captured successfully!");
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("Screenshot capture failed:", err);
  process.exit(1);
});
