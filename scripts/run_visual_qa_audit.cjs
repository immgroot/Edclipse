const { chromium } = require('playwright');
const { SignJWT } = require('jose');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3015';
const SCREENSHOT_DIR = 'C:\\Users\\omarm\\.gemini\\antigravity\\brain\\0c638420-58e7-4f04-a1a2-e85394836adb\\screenshots';

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

// 1. Resolve JWT Secret & create session token
let secretStr = process.env.SESSION_SECRET;
if (!secretStr && fs.existsSync('.env.local')) {
  const envLocal = fs.readFileSync('.env.local', 'utf8');
  const match = envLocal.match(/SESSION_SECRET="?([^"\r\n]+)"?/);
  if (match) secretStr = match[1];
}
if (!secretStr && fs.existsSync('.env')) {
  const env = fs.readFileSync('.env', 'utf8');
  const match = env.match(/SESSION_SECRET="?([^"\r\n]+)"?/);
  if (match) secretStr = match[1];
}

function parseRgb(str) {
  if (!str) return [0, 0, 0];
  const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [parseInt(m[1]), parseInt(m[2]), parseInt(m[3])];
  return [0, 0, 0];
}

function getLuminance([r, g, b]) {
  const a = [r, g, b].map(v => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}

function getContrast(rgb1, rgb2) {
  const lum1 = getLuminance(rgb1);
  const lum2 = getLuminance(rgb2);
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  return (brightest + 0.05) / (darkest + 0.05);
}

async function runVisualQA() {
  console.log('==============================================================================');
  console.log('  EDCLIPSE PLAYWRIGHT REAL-RENDERED VISUAL QA & CONTRAST AUDIT                ');
  console.log('==============================================================================\n');

  const secret = new TextEncoder().encode(secretStr);
  const founderToken = await new SignJWT({
    userId: 'founder-qa-user',
    email: 'founder@edclipse.com',
    role: 'FOUNDER',
    status: 'ACTIVE',
    sessionVersion: 1
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('24h')
    .sign(secret);

  const studentToken = await new SignJWT({
    userId: 'student-qa-user',
    email: 'student@edclipse.com',
    role: 'STUDENT',
    status: 'ACTIVE',
    sessionVersion: 1
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('24h')
    .sign(secret);

  const browser = await chromium.launch({ headless: true });

  const testMatrix = [
    {
      name: 'homepage',
      path: '/',
      role: 'GUEST',
      title: 'Storefront Homepage & Membership Banner',
      selectorToCheck: 'section.relative.rounded-3xl, main'
    },
    {
      name: 'courses',
      path: '/courses',
      role: 'GUEST',
      title: 'Course Catalog & Course Cards',
      selectorToCheck: 'article, main'
    },
    {
      name: 'account_overview',
      path: '/account',
      role: 'STUDENT',
      token: studentToken,
      title: 'Student Account Overview (5-tab Navigation)',
      selectorToCheck: 'nav[aria-label="Account Subpages"]'
    },
    {
      name: 'account_security',
      path: '/account/security',
      role: 'STUDENT',
      token: studentToken,
      title: 'Student Account Security (5-tab Navigation Restored)',
      selectorToCheck: 'nav[aria-label="Account Subpages"]'
    },
    {
      name: 'wallet',
      path: '/wallet',
      role: 'STUDENT',
      token: studentToken,
      title: 'Digital Wallet Hub (5-tab Navigation)',
      selectorToCheck: 'nav[aria-label="Account Subpages"]'
    },
    {
      name: 'rewards',
      path: '/rewards',
      role: 'STUDENT',
      token: studentToken,
      title: 'Rewards Hub (5-tab Navigation)',
      selectorToCheck: 'nav[aria-label="Account Subpages"]'
    },
    {
      name: 'subscribe',
      path: '/subscribe',
      role: 'STUDENT',
      token: studentToken,
      title: 'Memberships Tier Matrix & Subscriptions',
      selectorToCheck: 'nav[aria-label="Account Subpages"], main'
    },
    {
      name: 'admin_payments',
      path: '/admin/payments',
      role: 'FOUNDER',
      token: founderToken,
      title: 'Admin Payments Ledger & Transaction Tables',
      selectorToCheck: 'table'
    },
    {
      name: 'admin_access_matrix',
      path: '/admin/access-matrix',
      role: 'FOUNDER',
      token: founderToken,
      title: 'Admin Staff Permissions & Capability Matrix',
      selectorToCheck: 'main'
    },
    {
      name: 'admin_faq',
      path: '/admin/faq',
      role: 'FOUNDER',
      token: founderToken,
      title: 'Admin FAQ Manager Accordion & Syntax',
      selectorToCheck: 'main'
    },
    {
      name: 'admin_support',
      path: '/admin/support',
      role: 'FOUNDER',
      token: founderToken,
      title: 'Admin Support Queue & Internal Note Bubbles',
      selectorToCheck: 'main'
    },
    {
      name: 'admin_audit',
      path: '/admin/audit',
      role: 'FOUNDER',
      token: founderToken,
      title: 'Central Security Audit Log Explorer',
      selectorToCheck: 'main'
    }
  ];

  const results = [];

  for (const item of testMatrix) {
    console.log(`\n------------------------------------------------------------------------------`);
    console.log(`Testing: ${item.title} (${item.path})`);
    console.log(`------------------------------------------------------------------------------`);

    for (const theme of ['dark', 'light']) {
      for (const vp of [
        { name: 'desktop', width: 1440, height: 900 },
        { name: 'mobile', width: 390, height: 844 }
      ]) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          colorScheme: theme,
          extraHTTPHeaders: {
            'Accept-Language': 'en-US,en;q=0.9'
          }
        });

        if (item.token) {
          await context.addCookies([
            {
              name: 'private_lms_session',
              value: item.token,
              domain: 'localhost',
              path: '/'
            }
          ]);
        }

        const page = await context.newPage();

        // Inject pre-paint theme preference in localStorage before any script runs
        await page.addInitScript((themeVal) => {
          localStorage.setItem('edclipse_theme', themeVal);
          if (themeVal === 'dark') {
            document.documentElement.classList.add('dark');
            document.documentElement.classList.remove('light');
          } else {
            document.documentElement.classList.remove('dark');
            document.documentElement.classList.add('light');
          }
        }, theme);

        const url = `${BASE_URL}${item.path}`;
        try {
          const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
          const status = resp ? resp.status() : 'unknown';

          // Wait for React hydration and layout to settle
          await page.waitForTimeout(800);

          // Measure DOM properties
          const domMetrics = await page.evaluate((isDark) => {
            const doc = document.documentElement;
            const body = document.body;

            // Check horizontal overflow
            const hasHorizontalScroll = doc.scrollWidth > window.innerWidth + 2;

            // Check AccountNav tabs if present
            const accountNav = document.querySelector('nav[aria-label="Account Subpages"]');
            let tabsCount = 0;
            let tabNames = [];
            if (accountNav) {
              const links = Array.from(accountNav.querySelectorAll('a'));
              tabsCount = links.length;
              tabNames = links.map(l => l.innerText.trim());
            }

            // Check table rows in dark mode for rogue white backgrounds
            let rogueWhiteRows = 0;
            if (isDark) {
              const rows = Array.from(document.querySelectorAll('table tbody tr'));
              rows.forEach(r => {
                const bg = window.getComputedStyle(r).backgroundColor;
                if (bg === 'rgb(255, 255, 255)') {
                  rogueWhiteRows++;
                }
              });
            }

            // Measure primary text and background color
            const h1 = document.querySelector('h1') || document.querySelector('h2') || body;
            const h1Style = window.getComputedStyle(h1);
            const bodyStyle = window.getComputedStyle(body);

            // Measure membership banner text color if on homepage
            let bannerTextSample = null;
            const banner = document.querySelector('section[data-theme-container="dark"]');
            if (banner) {
              const bannerH2 = banner.querySelector('h2');
              if (bannerH2) {
                const bStyle = window.getComputedStyle(bannerH2);
                bannerTextSample = {
                  color: bStyle.color,
                  text: bannerH2.innerText.trim()
                };
              }
            }

            return {
              hasHorizontalScroll,
              scrollWidth: doc.scrollWidth,
              windowWidth: window.innerWidth,
              tabsCount,
              tabNames,
              rogueWhiteRows,
              primaryHeading: {
                text: (h1 ? h1.innerText : '').slice(0, 40),
                color: h1Style.color,
                bgColor: h1Style.backgroundColor || bodyStyle.backgroundColor
              },
              bodyBg: bodyStyle.backgroundColor,
              bannerTextSample
            };
          }, theme === 'dark');

          // Compute contrast ratio
          const fgRgb = parseRgb(domMetrics.primaryHeading.color);
          const bgRgb = parseRgb(domMetrics.bodyBg !== 'rgba(0, 0, 0, 0)' ? domMetrics.bodyBg : (theme === 'dark' ? 'rgb(9, 9, 13)' : 'rgb(249, 248, 246)'));
          const contrast = getContrast(fgRgb, bgRgb);

          // Save screenshot
          const screenshotFileName = `${item.name}_${theme}_${vp.name}.png`;
          const screenshotFilePath = path.join(SCREENSHOT_DIR, screenshotFileName);
          await page.screenshot({ path: screenshotFilePath, fullPage: false });

          const testResult = {
            route: item.path,
            name: item.name,
            theme,
            viewport: vp.name,
            status,
            contrast: contrast.toFixed(2),
            horizontalScroll: domMetrics.hasHorizontalScroll,
            tabsCount: domMetrics.tabsCount,
            tabNames: domMetrics.tabNames,
            rogueWhiteRows: domMetrics.rogueWhiteRows,
            bannerTextSample: domMetrics.bannerTextSample,
            screenshot: screenshotFileName,
            passed: !domMetrics.hasHorizontalScroll && domMetrics.rogueWhiteRows === 0 && contrast >= 4.5
          };

          results.push(testResult);

          const statusIcon = testResult.passed ? '✔' : '✖';
          console.log(`  ${statusIcon} [${theme.toUpperCase()} / ${vp.name.toUpperCase()}] HTTP ${status} | Contrast: ${testResult.contrast}:1 | Overflow: ${testResult.horizontalScroll ? 'FAIL' : 'OK'} | WhiteRows: ${testResult.rogueWhiteRows} | Saved: ${screenshotFileName}`);
          if (domMetrics.tabsCount > 0) {
            console.log(`     AccountNav: ${domMetrics.tabsCount} tabs rendered [${domMetrics.tabNames.join(', ')}]`);
          }
          if (domMetrics.bannerTextSample) {
            console.log(`     Banner Text: "${domMetrics.bannerTextSample.text}" | Rendered Color: ${domMetrics.bannerTextSample.color}`);
          }
        } catch (err) {
          console.error(`  ✖ [${theme.toUpperCase()} / ${vp.name.toUpperCase()}] ERROR:`, err.message);
          results.push({
            route: item.path,
            name: item.name,
            theme,
            viewport: vp.name,
            error: err.message,
            passed: false
          });
        } finally {
          await context.close();
        }
      }
    }
  }

  await browser.close();

  const total = results.length;
  const passed = results.filter(r => r.passed).length;
  const failed = total - passed;

  console.log('\n==============================================================================');
  console.log(`  VISUAL QA EXECUTION COMPLETED: ${passed} PASSED, ${failed} FAILED (TOTAL: ${total})`);
  console.log('==============================================================================\n');

  fs.writeFileSync('visual_qa_results.json', JSON.stringify(results, null, 2), 'utf8');
}

runVisualQA().catch(err => {
  console.error('Fatal visual QA runner error:', err);
  process.exit(1);
});
