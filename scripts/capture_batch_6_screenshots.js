const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const PROTOTYPE_HTML_PATH = path.resolve(__dirname, '../prototypes/phase-2-8-batch-6/index.html');
const PROTOTYPE_URL = pathToFileURL(PROTOTYPE_HTML_PATH).href;

const LOCAL_SCREENSHOTS_DIR = path.resolve(__dirname, '../prototypes/phase-2-8-batch-6/screenshots');
const ARTIFACT_SCREENSHOTS_DIR = path.resolve('C:/Users/omarm/.gemini/antigravity/brain/0c638420-58e7-4f04-a1a2-e85394836adb/screenshots');

fs.mkdirSync(LOCAL_SCREENSHOTS_DIR, { recursive: true });
try {
  fs.mkdirSync(ARTIFACT_SCREENSHOTS_DIR, { recursive: true });
} catch (e) {
  // ignore
}

async function saveScreenshot(buffer, filename) {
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
  console.log('Starting Phase 2.8 Batch 6 Visual Proof Battery (Windows Desktop Control Center)...');
  console.log(`Prototype URL: ${PROTOTYPE_URL}`);

  const browser = await chromium.launch({ headless: true });

  try {
    // =========================================================================
    // 1. Desktop Standard 1440x900 Dark Mode Viewport (All 21 Views)
    // =========================================================================
    console.log('\n--- Capturing Standard Desktop 1440px Dark Mode (21 Views) ---');
    const page1440 = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2
    });

    await page1440.goto(PROTOTYPE_URL, { waitUntil: 'networkidle' });
    await page1440.waitForTimeout(500);

    const views = [
      { id: 'overview', file: '01-batch-6-desktop-1440px-overview-dark.png' },
      { id: 'activity', file: '02-batch-6-desktop-1440px-activity-dark.png' },
      { id: 'curriculum', file: '03-batch-6-desktop-1440px-curriculum-dark.png' },
      { id: 'videos', file: '04-batch-6-desktop-1440px-videos-dark.png' },
      { id: 'workspace', file: '05-batch-6-desktop-1440px-workspace-dark.png' },
      { id: 'importer', file: '06-batch-6-desktop-1440px-importer-dark.png' },
      { id: 'studio', file: '07-batch-6-desktop-1440px-studio-dark.png' },
      { id: 'queue', file: '08-batch-6-desktop-1440px-queue-dark.png' },
      { id: 'models', file: '09-batch-6-desktop-1440px-models-dark.png' },
      { id: 'history', file: '10-batch-6-desktop-1440px-history-dark.png' },
      { id: 'support', file: '11-batch-6-desktop-1440px-support-dark.png' },
      { id: 'payments', file: '12-batch-6-desktop-1440px-payments-dark.png' },
      { id: 'bank-accounts', file: '13-batch-6-desktop-1440px-bank-accounts-dark.png' },
      { id: 'access-matrix', file: '14-batch-6-desktop-1440px-access-matrix-dark.png' },
      { id: 'audit', file: '15-batch-6-desktop-1440px-audit-dark.png' },
      { id: 'students', file: '16-batch-6-desktop-1440px-students-proposed-dark.png' },
      { id: 'health', file: '17-batch-6-desktop-1440px-health-dark.png' },
      { id: 'auth', file: '18-batch-6-desktop-1440px-auth-dark.png' },
      { id: 'hardware', file: '19-batch-6-desktop-1440px-hardware-dark.png' },
      { id: 'settings', file: '20-batch-6-desktop-1440px-settings-dark.png' },
      { id: 'about', file: '21-batch-6-desktop-1440px-about-dark.png' }
    ];

    for (const v of views) {
      await page1440.evaluate((viewId) => {
        window.switchView(viewId);
      }, v.id);
      await page1440.waitForTimeout(250);
      const buf = await page1440.screenshot();
      await saveScreenshot(buf, v.file);
    }

    // =========================================================================
    // 2. Standard Desktop 1440x900 Light Mode Viewport (5 Key Views)
    // =========================================================================
    console.log('\n--- Capturing Standard Desktop 1440px Light Mode (5 Key Views) ---');
    await page1440.evaluate(() => {
      if (window.state.theme !== 'light') {
        window.toggleTheme();
      }
    });
    await page1440.waitForTimeout(250);

    const lightViews = [
      { id: 'overview', file: '22-batch-6-desktop-1440px-overview-light.png' },
      { id: 'studio', file: '23-batch-6-desktop-1440px-studio-light.png' },
      { id: 'videos', file: '24-batch-6-desktop-1440px-videos-light.png' },
      { id: 'payments', file: '25-batch-6-desktop-1440px-payments-light.png' },
      { id: 'students', file: '26-batch-6-desktop-1440px-students-proposed-light.png' }
    ];

    for (const v of lightViews) {
      await page1440.evaluate((viewId) => {
        window.switchView(viewId);
      }, v.id);
      await page1440.waitForTimeout(250);
      const buf = await page1440.screenshot();
      await saveScreenshot(buf, v.file);
    }

    // Switch back to dark mode
    await page1440.evaluate(() => {
      if (window.state.theme !== 'dark') {
        window.toggleTheme();
      }
    });

    // =========================================================================
    // 3. Widescreen Desktop 1920x1080 Dark Mode (4 High-Density Views)
    // =========================================================================
    console.log('\n--- Capturing Widescreen Desktop 1920px Dark Mode (4 Views) ---');
    const page1920 = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2
    });
    await page1920.goto(PROTOTYPE_URL, { waitUntil: 'networkidle' });
    await page1920.waitForTimeout(400);

    const wideViews = [
      { id: 'overview', file: '27-batch-6-widescreen-1920px-overview-dark.png' },
      { id: 'studio', file: '28-batch-6-widescreen-1920px-studio-dark.png' },
      { id: 'hardware', file: '29-batch-6-widescreen-1920px-hardware-dark.png' },
      { id: 'videos', file: '30-batch-6-widescreen-1920px-videos-dark.png' }
    ];

    for (const v of wideViews) {
      await page1920.evaluate((viewId) => {
        window.switchView(viewId);
      }, v.id);
      await page1920.waitForTimeout(250);
      const buf = await page1920.screenshot();
      await saveScreenshot(buf, v.file);
    }
    await page1920.close();

    // =========================================================================
    // 4. Compact Desktop 1024x768 Dark Mode (4 Compact Views)
    // =========================================================================
    console.log('\n--- Capturing Compact Desktop 1024px Dark Mode (4 Views) ---');
    const page1024 = await browser.newPage({
      viewport: { width: 1024, height: 768 },
      deviceScaleFactor: 2
    });
    await page1024.goto(PROTOTYPE_URL, { waitUntil: 'networkidle' });
    await page1024.waitForTimeout(400);

    const compactViews = [
      { id: 'overview', file: '31-batch-6-compact-1024px-overview-dark.png' },
      { id: 'studio', file: '32-batch-6-compact-1024px-studio-dark.png' },
      { id: 'queue', file: '33-batch-6-compact-1024px-queue-dark.png' },
      { id: 'access-matrix', file: '34-batch-6-compact-1024px-access-matrix-dark.png' }
    ];

    for (const v of compactViews) {
      await page1024.evaluate((viewId) => {
        window.switchView(viewId);
      }, v.id);
      await page1024.waitForTimeout(250);
      const buf = await page1024.screenshot();
      await saveScreenshot(buf, v.file);
    }
    await page1024.close();

    // =========================================================================
    // 5. Modals & Security Boundary Workstation States (6 Views)
    // =========================================================================
    console.log('\n--- Capturing Modals and Security States ---');

    // 35: Quick Nav / Command Palette (Ctrl+K)
    await page1440.evaluate(() => {
      window.switchView('overview');
      window.openModal('quickNavModal');
    });
    await page1440.waitForTimeout(300);
    let buf = await page1440.screenshot();
    await saveScreenshot(buf, '35-batch-6-modal-command-palette-dark-1440px.png');
    await page1440.evaluate(() => window.closeModal('quickNavModal'));

    // 36: Video Metadata Inspector Modal
    await page1440.evaluate(() => {
      window.switchView('videos');
      window.openVideoDetails('bunny-vid-001');
    });
    await page1440.waitForTimeout(300);
    buf = await page1440.screenshot();
    await saveScreenshot(buf, '36-batch-6-modal-video-details-dark-1440px.png');
    await page1440.evaluate(() => window.closeModal('videoDetailsModal'));

    // 37: Video Upload Dialog Modal
    await page1440.evaluate(() => {
      window.openModal('uploadModal');
    });
    await page1440.waitForTimeout(300);
    buf = await page1440.screenshot();
    await saveScreenshot(buf, '37-batch-6-modal-video-upload-dark-1440px.png');
    await page1440.evaluate(() => window.closeModal('uploadModal'));

    // 38: Permission-Denied State
    await page1440.evaluate(() => {
      window.simulatePermissionDenied();
    });
    await page1440.waitForTimeout(300);
    buf = await page1440.screenshot();
    await saveScreenshot(buf, '38-batch-6-state-permission-denied-dark-1440px.png');

    // 39: Offline Mode State (with notification badge)
    await page1440.evaluate(() => {
      window.switchView('overview');
      window.simulateOffline();
    });
    await page1440.waitForTimeout(300);
    buf = await page1440.screenshot();
    await saveScreenshot(buf, '39-batch-6-state-offline-mode-dark-1440px.png');
    // Restore online
    await page1440.evaluate(() => window.simulateOffline());

    // 40: Session Revoked / Locked Welcome Screen
    await page1440.evaluate(() => {
      window.simulateRevocation();
    });
    await page1440.waitForTimeout(300);
    buf = await page1440.screenshot();
    await saveScreenshot(buf, '40-batch-6-state-session-revoked-locked-screen-dark-1440px.png');

    await page1440.close();
    console.log('\n[COMPLETE] All 40 Batch 6 Visual Proofs captured successfully!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('[ERROR] Screenshot battery failed:', err);
  process.exit(1);
});
