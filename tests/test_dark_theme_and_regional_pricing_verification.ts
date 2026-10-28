/**
 * EDCLIPSE CLASSIC: DARK-ONLY THEME & REGIONAL MEMBERSHIP PRICING VERIFICATION
 *
 * Comprehensive end-to-end unit & invariant test suite covering:
 * 1. Permanent Dark-Only Theme Architecture
 *    - HTML root attributes & pre-paint anti-FOUC script
 *    - ThemeProvider, ThemeToggle inertness, and localStorage purging
 *    - Removal of all theme controls from Navbar, Footer, and AdminNav
 *    - Globals CSS dark token purity & dark safety harnesses
 * 2. Authoritative Regional Pricing Hierarchy
 *    - Founder / Global account (pricingRegion: "GLOBAL") receives USD, NOT PKR
 *    - Pakistan account (pricingRegion: "PK") receives PKR
 *    - India account (pricingRegion: "IN") receives INR
 *    - Tier API payload structure (basePriceMinor, priceUSDMinor, pricePKRMinor, priceINRMinor)
 *    - Checkout config & create-order authoritative region enforcement
 * 3. Admin Console 3-Currency Regional Pricing Matrix
 *    - USD, PKR, INR matrix rendering with symbols ($, Rs, ₹)
 *    - Fallback handling for unconfigured regional pricing
 *    - Edit modal population safety: USD base price never overwritten by regional paisas
 */

import fs from "fs";
import path from "path";
import { parseTheme, resolveEffectiveTheme, ThemeProvider } from "../src/components/theme/ThemeProvider";
import {
  normalizePricingRegion,
  regionToDefaultCurrency,
  resolveAllCurrencyPricesForItem,
  resolveItemPriceForRegion,
  PricingRegion,
} from "../src/lib/payments/regional";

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

async function runVerification() {
  console.log("==============================================================================");
  console.log("  EDCLIPSE CLASSIC: DARK-ONLY THEME & REGIONAL PRICING VERIFICATION SUITE       ");
  console.log("==============================================================================\n");

  // SECTION 1: PERMANENT DARK-ONLY THEME ARCHITECTURE
  console.log("--- 1. Permanent Dark-Only Theme Architecture ---");
  {
    // 1.1 Root Layout Invariants
    const layoutPath = path.resolve("src/app/layout.tsx");
    const layoutSource = fs.readFileSync(layoutPath, "utf8");

    assert(
      layoutSource.includes('className="dark"') && layoutSource.includes('style={{ colorScheme: "dark" }}'),
      "1.1: HTML root is permanently locked to className='dark' and colorScheme='dark'"
    );

    assert(
      layoutSource.includes("doc.classList.add('dark')") &&
      layoutSource.includes("doc.classList.remove('light')") &&
      layoutSource.includes("doc.style.colorScheme = 'dark'") &&
      layoutSource.includes("localStorage.removeItem('edclipse_theme')"),
      "1.2: Inline pre-paint script guarantees dark class, dark color scheme, and purges legacy localStorage"
    );

    assert(
      layoutSource.includes("bg-[#09090d] text-zinc-100"),
      "1.3: Body element permanently uses dark canvas (#09090d) and light text (zinc-100)"
    );

    // 1.2 ThemeProvider & ThemeToggle Invariants
    const themeProviderPath = path.resolve("src/components/theme/ThemeProvider.tsx");
    const themeProviderSource = fs.readFileSync(themeProviderPath, "utf8");

    assert(
      parseTheme("light") === "dark" &&
      parseTheme("system") === "dark" &&
      parseTheme(null) === "dark" &&
      parseTheme(undefined) === "dark",
      "1.4: parseTheme always returns 'dark' for all inputs (light, system, null, undefined)"
    );

    assert(
      resolveEffectiveTheme("light", false) === "dark" &&
      resolveEffectiveTheme("system", false) === "dark" &&
      resolveEffectiveTheme("dark", true) === "dark",
      "1.5: resolveEffectiveTheme unconditionally returns 'dark' regardless of OS preference"
    );

    assert(
      themeProviderSource.includes('localStorage.removeItem("edclipse_theme")'),
      "1.6: ThemeProvider cleans up legacy 'edclipse_theme' on mount"
    );

    const themeTogglePath = path.resolve("src/components/theme/ThemeToggle.tsx");
    const themeToggleSource = fs.readFileSync(themeTogglePath, "utf8");

    assert(
      themeToggleSource.includes("return null"),
      "1.7: ThemeToggle component is deprecated and rendered as inert (return null)"
    );

    // 1.3 Navigation Controls Removal
    const navbarPath = path.resolve("src/components/Navbar.tsx");
    const navbarSource = fs.readFileSync(navbarPath, "utf8");

    assert(
      !navbarSource.includes("ThemeToggle") && !navbarSource.includes("<ThemeToggle"),
      "1.8: Navbar contains zero ThemeToggle imports or instances"
    );
    assert(
      !navbarSource.includes('Appearance'),
      "1.9: Navbar mobile drawer contains zero Appearance / theme controls"
    );

    const footerPath = path.resolve("src/components/Footer.tsx");
    const footerSource = fs.readFileSync(footerPath, "utf8");

    assert(
      !footerSource.includes("ThemeToggle") && !footerSource.includes("<ThemeToggle"),
      "1.10: Footer contains zero ThemeToggle imports or instances"
    );

    const adminNavPath = path.resolve("src/components/admin/AdminNav.tsx");
    const adminNavSource = fs.readFileSync(adminNavPath, "utf8");

    assert(
      !adminNavSource.includes("ThemeToggle") && !adminNavSource.includes("<ThemeToggle"),
      "1.11: AdminNav contains zero ThemeToggle imports or instances"
    );
    assert(
      !adminNavSource.includes("Appearance"),
      "1.12: AdminNav sidebar contains zero Appearance / theme toggle sections"
    );

    // 1.4 Globals CSS Dark Purity
    const cssPath = path.resolve("src/app/globals.css");
    const cssSource = fs.readFileSync(cssPath, "utf8");

    assert(
      !cssSource.includes("html.light {") && !cssSource.includes("html.light body"),
      "1.13: Globals.css contains zero html.light utility maps or light body overrides"
    );
    assert(
      cssSource.includes(":root {") && cssSource.includes("--background: #09090d;"),
      "1.14: Globals.css :root tokens are pure dark tokens by default"
    );
  }

  // SECTION 2: AUTHORITATIVE REGIONAL PRICING HIERARCHY
  console.log("\n--- 2. Authoritative Regional Pricing Hierarchy ---");
  {
    // Test regional currency mapping
    assert(regionToDefaultCurrency("GLOBAL") === "USD", "2.1: GLOBAL region maps to USD currency");
    assert(regionToDefaultCurrency("US") === "USD", "2.2: US region maps to USD currency");
    assert(regionToDefaultCurrency("PK") === "PKR", "2.3: PK region maps to PKR currency");
    assert(regionToDefaultCurrency("IN") === "INR", "2.4: IN region maps to INR currency");

    // Test normalizer
    assert(normalizePricingRegion("GLOBAL") === "GLOBAL", "2.5: normalizePricingRegion correctly handles GLOBAL");
    assert(normalizePricingRegion("PK") === "PK", "2.6: normalizePricingRegion correctly handles PK");
    assert(normalizePricingRegion("IN") === "IN", "2.7: normalizePricingRegion correctly handles IN");
    assert(normalizePricingRegion("unknown") === "GLOBAL", "2.8: normalizePricingRegion falls back safely to GLOBAL");

    // Mock pricing tier from DB (e.g. Core tier)
    const mockTierParams = {
      basePriceMinor: 249, // $2.49 USD
      pricePKRMinor: 40000, // Rs 400 PKR (40,000 paisas)
      priceINRMinor: 13900, // ₹139 INR (13,900 paise)
    };

    // Simulate Founder / Global user pricing resolution
    const founderResolved = resolveItemPriceForRegion({
      ...mockTierParams,
      pricingRegion: "GLOBAL",
    });
    assert(
      founderResolved.currency === "USD" && founderResolved.effectivePriceMinor === 249,
      "2.9: Founder/Global account resolves to USD ($2.49) with 249 minor units"
    );

    // Simulate Pakistan user pricing resolution
    const pkResolved = resolveItemPriceForRegion({
      ...mockTierParams,
      pricingRegion: "PK",
    });
    assert(
      pkResolved.currency === "PKR" && pkResolved.effectivePriceMinor === 40000,
      "2.10: Pakistan account resolves to PKR (Rs 400) with 40,000 paisas"
    );

    // Simulate India user pricing resolution
    const inResolved = resolveItemPriceForRegion({
      ...mockTierParams,
      pricingRegion: "IN",
    });
    assert(
      inResolved.currency === "INR" && inResolved.effectivePriceMinor === 13900,
      "2.11: India account resolves to INR (₹139) with 13,900 paise"
    );

    // Test resolveAllCurrencyPricesForItem matrix
    const matrix = resolveAllCurrencyPricesForItem(mockTierParams);
    assert(
      matrix.USD.amountMinor === 249 &&
      matrix.PKR.amountMinor === 40000 &&
      matrix.INR.amountMinor === 13900,
      "2.12: Currency matrix resolves all 3 currencies correctly from multi-currency tier columns"
    );

    // 2.2 Verify API routes enforce authoritative user region hierarchy
    const tiersRoutePath = path.resolve("src/app/api/membership/tiers/route.ts");
    const tiersRouteSource = fs.readFileSync(tiersRoutePath, "utf8");

    assert(
      tiersRouteSource.includes("const detectedRegion: PricingRegion = userPricingRegion || headerGeo.pricingRegion;"),
      "2.13: /api/membership/tiers strictly prioritizes userPricingRegion over headerGeo"
    );
    assert(
      tiersRouteSource.includes("basePriceMinor: tier.priceMinor") &&
      tiersRouteSource.includes("priceUSDMinor: tier.priceMinor") &&
      tiersRouteSource.includes("pricePKRMinor: tier.pricePKRMinor") &&
      tiersRouteSource.includes("priceINRMinor: tier.priceINRMinor"),
      "2.14: /api/membership/tiers exposes basePriceMinor, priceUSDMinor, pricePKRMinor, and priceINRMinor"
    );

    const checkoutConfigPath = path.resolve("src/app/api/checkout/config/route.ts");
    const checkoutConfigSource = fs.readFileSync(checkoutConfigPath, "utf8");

    assert(
      checkoutConfigSource.includes("userProfile?.pricingRegion") &&
      checkoutConfigSource.includes("? normalizePricingRegion(userProfile.pricingRegion)") &&
      checkoutConfigSource.includes(": headerGeo.pricingRegion;"),
      "2.15: /api/checkout/config enforces authoritative user pricing region over GeoIP headers"
    );

    const createOrderPath = path.resolve("src/app/api/checkout/create-order/route.ts");
    const createOrderSource = fs.readFileSync(createOrderPath, "utf8");

    assert(
      createOrderSource.includes("userProfile?.pricingRegion") &&
      createOrderSource.includes("? normalizePricingRegion(userProfile.pricingRegion)") &&
      createOrderSource.includes(": headerGeo.pricingRegion;"),
      "2.16: /api/checkout/create-order enforces authoritative user pricing region over GeoIP headers"
    );

    const coursesSlugPath = path.resolve("src/app/api/courses/[slug]/route.ts");
    const coursesSlugSource = fs.readFileSync(coursesSlugPath, "utf8");

    assert(
      coursesSlugSource.includes("const detectedRegion = userPricingRegion || headerGeo.pricingRegion;"),
      "2.17: /api/courses/[slug] prioritizes userPricingRegion over headerGeo"
    );

    const subscribePagePath = path.resolve("src/app/subscribe/page.tsx");
    const subscribePageSource = fs.readFileSync(subscribePagePath, "utf8");

    assert(
      subscribePageSource.includes("user?.pricingRegion") &&
      subscribePageSource.includes("? user.pricingRegion"),
      "2.18: /subscribe client page enforces account pricingRegion over GeoIP"
    );
  }

  // SECTION 3: ADMIN CONSOLE REGIONAL PRICING MATRIX & EDIT OVERWRITE PROTECTION
  console.log("\n--- 3. Admin Console Regional Pricing Matrix & Edit Safety ---");
  {
    const adminTiersPagePath = path.resolve("src/app/admin/membership-tiers/page.tsx");
    const adminTiersPageSource = fs.readFileSync(adminTiersPagePath, "utf8");

    // 3.1 Verify 3-currency Matrix Display
    assert(
      adminTiersPageSource.includes("Regional Pricing Matrix"),
      "3.1: Admin Console membership tier cards render explicit 'Regional Pricing Matrix' section"
    );

    assert(
      adminTiersPageSource.includes("USD (Global):") &&
      adminTiersPageSource.includes("PKR (Pakistan):") &&
      adminTiersPageSource.includes("INR (India):"),
      "3.2: Admin Console displays rows for USD (Global), PKR (Pakistan), and INR (India)"
    );

    assert(
      adminTiersPageSource.includes("Unconfigured"),
      "3.3: Admin Console renders explicit 'Unconfigured' indicator when regional price is not set"
    );

    // 3.2 Verify Edit Modal Overwrite Protection
    assert(
      adminTiersPageSource.includes("const usdCents = tier.basePriceMinor ?? tier.priceUSDMinor ?? tier.priceMinor;"),
      "3.4: handleOpenEdit reads true USD base price (basePriceMinor / priceUSDMinor) rather than effective dynamic price"
    );

    assert(
      adminTiersPageSource.includes("setPriceDollars((usdCents / 100).toFixed(2));"),
      "3.5: Edit modal populates USD price input exclusively from USD base price, preventing cross-currency overwrite"
    );

    assert(
      adminTiersPageSource.includes("setPricePKR(tier.pricePKRMinor && tier.pricePKRMinor > 0 ? (tier.pricePKRMinor / 100).toFixed(0) : \"\");") &&
      adminTiersPageSource.includes("setPriceINR(tier.priceINRMinor && tier.priceINRMinor > 0 ? (tier.priceINRMinor / 100).toFixed(0) : \"\");"),
      "3.6: Edit modal preserves and displays distinct PKR and INR amounts safely"
    );
  }

  console.log("\n==============================================================================");
  console.log(`  VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("==============================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runVerification().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
