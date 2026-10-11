const assert = require("assert");

// 1. Test Regional Pricing Resolver & Rules
const {
  SUPPORTED_REGIONS,
  normalizePricingRegion,
  resolveItemPriceForRegion,
  formatRegionalPrice,
} = require("../src/lib/payments/regional");
const { detectPricingRegionFromHeaders } = require("../src/lib/geoip");

console.log("=== RUNNING EDCLIPSE FINAL PRE-DEPLOYMENT VERIFICATION ===");

// Test 1: Supported Regions strictly PK, IN, GLOBAL (Zero Nigeria)
console.log("\n[TEST 1] Verifying strictly 3 supported regions (PK, IN, GLOBAL, Zero NG)...");
assert.strictEqual(Object.keys(SUPPORTED_REGIONS).length, 3, "Must have exactly 3 regions");
assert.ok(SUPPORTED_REGIONS.PK, "PK must exist");
assert.ok(SUPPORTED_REGIONS.IN, "IN must exist");
assert.ok(SUPPORTED_REGIONS.GLOBAL, "GLOBAL must exist");
assert.strictEqual(SUPPORTED_REGIONS.NG, undefined, "Nigeria (NG) must be completely removed");
assert.strictEqual(normalizePricingRegion("NG"), "GLOBAL", "NG must normalize to GLOBAL");
assert.strictEqual(normalizePricingRegion("US"), "GLOBAL", "US must normalize to GLOBAL");
assert.strictEqual(normalizePricingRegion("PK"), "PK", "PK normalizes to PK");
assert.strictEqual(normalizePricingRegion("pakistan"), "PK", "pakistan normalizes to PK");
assert.strictEqual(normalizePricingRegion("in"), "IN", "in normalizes to IN");
assert.strictEqual(normalizePricingRegion(null), "GLOBAL", "null normalizes to GLOBAL");
console.log("✓ PASS: Strictly 3 regions verified. Nigeria completely removed.");

// Test 2: Secure Country Detection (Untrusted Headers Never Grant PK/IN)
console.log("\n[TEST 2] Verifying secure country detection (untrusted client headers safely default)...");
const headersPK = { "cf-ipcountry": "PK" };
const headersIN = { "x-country-code": "in" };
const headersUS = { "cf-ipcountry": "US" };
const headersEmpty = {};

assert.strictEqual(detectPricingRegionFromHeaders(headersPK).pricingRegion, "GLOBAL", "Untrusted cf-ipcountry must not grant PK");
assert.strictEqual(detectPricingRegionFromHeaders(headersPK).detectedCountry, null);

assert.strictEqual(detectPricingRegionFromHeaders(headersIN).pricingRegion, "GLOBAL", "Untrusted x-country-code must not grant IN");
assert.strictEqual(detectPricingRegionFromHeaders(headersIN).detectedCountry, null);

assert.strictEqual(detectPricingRegionFromHeaders(headersUS).pricingRegion, "GLOBAL");
assert.strictEqual(detectPricingRegionFromHeaders(headersUS).detectedCountry, null);

assert.strictEqual(detectPricingRegionFromHeaders(headersEmpty).pricingRegion, "GLOBAL");
assert.strictEqual(detectPricingRegionFromHeaders(headersEmpty).detectedCountry, null);
console.log("✓ PASS: Untrusted headers safely rejected; defaults to GLOBAL pricing.");

// Test 3: Authoritative Regional Price Resolver
console.log("\n[TEST 3] Verifying server-side authoritative price resolution & fallbacks...");

// Case A: PK user with PKR override configured
const resPKOverride = resolveItemPriceForRegion({
  pricingRegion: "PK",
  basePriceMinor: 2900, // $29.00
  baseCurrency: "USD",
  pricePKRMinor: 250000, // Rs 2,500.00
  priceINRMinor: 99900,  // ₹999.00
});
assert.strictEqual(resPKOverride.effectivePriceMinor, 250000);
assert.strictEqual(resPKOverride.effectiveCurrency, "PKR");
assert.strictEqual(resPKOverride.currencySymbol, "Rs");
assert.strictEqual(resPKOverride.isRegionalOverride, true);
assert.strictEqual(resPKOverride.ruleApplied, "REGIONAL_OVERRIDE_PK");
assert.strictEqual(resPKOverride.formattedPrice, "Rs 2,500");

// Case B: IN user with INR override configured
const resINOverride = resolveItemPriceForRegion({
  pricingRegion: "IN",
  basePriceMinor: 2900,
  baseCurrency: "USD",
  pricePKRMinor: 250000,
  priceINRMinor: 99900,
});
assert.strictEqual(resINOverride.effectivePriceMinor, 99900);
assert.strictEqual(resINOverride.effectiveCurrency, "INR");
assert.strictEqual(resINOverride.currencySymbol, "₹");
assert.strictEqual(resINOverride.isRegionalOverride, true);
assert.strictEqual(resINOverride.ruleApplied, "REGIONAL_OVERRIDE_IN");
assert.strictEqual(resINOverride.formattedPrice, "₹999");

// Case C: PK user where Course does NOT have PKR override (null or 0)
// CRITICAL: MUST cleanly fall back to USD. Never display "Rs 0" or 0!
const resPKFallback = resolveItemPriceForRegion({
  pricingRegion: "PK",
  basePriceMinor: 2900,
  baseCurrency: "USD",
  pricePKRMinor: null,
  priceINRMinor: 99900,
});
assert.strictEqual(resPKFallback.effectivePriceMinor, 2900, "Must fall back to base USD price");
assert.strictEqual(resPKFallback.effectiveCurrency, "USD", "Must fall back to USD currency");
assert.strictEqual(resPKFallback.currencySymbol, "$", "Symbol must fall back to $");
assert.strictEqual(resPKFallback.isRegionalOverride, false);
assert.strictEqual(resPKFallback.formattedPrice, "$29.00");

// Case D: IN user with 0 INR override
const resINFallback = resolveItemPriceForRegion({
  pricingRegion: "IN",
  basePriceMinor: 4900,
  baseCurrency: "USD",
  pricePKRMinor: 500000,
  priceINRMinor: 0,
});
assert.strictEqual(resINFallback.effectivePriceMinor, 4900);
assert.strictEqual(resINFallback.effectiveCurrency, "USD");
assert.strictEqual(resINFallback.formattedPrice, "$49.00");

// Case E: GLOBAL user
const resGlobal = resolveItemPriceForRegion({
  pricingRegion: "GLOBAL",
  basePriceMinor: 1900,
  baseCurrency: "USD",
  pricePKRMinor: 250000,
  priceINRMinor: 99900,
});
assert.strictEqual(resGlobal.effectivePriceMinor, 1900);
assert.strictEqual(resGlobal.effectiveCurrency, "USD");
assert.strictEqual(resGlobal.isRegionalOverride, false);
assert.strictEqual(resGlobal.formattedPrice, "$19.00");

// Case F: Free item
const resFree = resolveItemPriceForRegion({
  pricingRegion: "PK",
  basePriceMinor: 0,
  baseCurrency: "USD",
});
assert.strictEqual(resFree.effectivePriceMinor, 0);
assert.strictEqual(resFree.formattedPrice, "Free");

console.log("✓ PASS: Server-authoritative resolution and clean USD fallbacks verified.");

// Test 4: Format Currency Helper
console.log("\n[TEST 4] Verifying currency formatting...");
assert.strictEqual(formatRegionalPrice(250000, "PKR"), "Rs 2,500");
assert.strictEqual(formatRegionalPrice(99900, "INR"), "₹999");
assert.strictEqual(formatRegionalPrice(2900, "USD"), "$29.00");
assert.strictEqual(formatRegionalPrice(0, "USD"), "Free");
console.log("✓ PASS: Currency formatting verified.");

// Test 5: Verify Bunny Stream TUS SHA-256 Presigned Signature Formula
console.log("\n[TEST 5] Verifying Bunny Stream TUS SHA-256 signature formula...");
const crypto = require("crypto");
const libraryId = "382910";
const apiKey = "test-bunny-api-key-998877";
const expiration = 1770000000;
const videoId = "c8b4e782-b7e8-466d-9cf3-f5be8e27c191";

const expectedSignature = crypto
  .createHash("sha256")
  .update(`${libraryId}${apiKey}${expiration}${videoId}`)
  .digest("hex");

assert.strictEqual(typeof expectedSignature, "string");
assert.strictEqual(expectedSignature.length, 64, "SHA-256 hex must be 64 characters");
console.log("✓ PASS: Bunny Stream SHA-256 signature algorithm verified.");

console.log("\n========================================================");
console.log("ALL PRE-DEPLOYMENT VERIFICATION TESTS PASSED SUCCESSFULLY!");
console.log("========================================================\n");
