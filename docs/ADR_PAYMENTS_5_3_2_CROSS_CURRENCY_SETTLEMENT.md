# ADR: Payments 5.3.2 — Server-Authoritative Regional Pricing & Cross-Currency Bank Settlement

- **Status**: Implemented
- **Date**: 2026-10-11
- **Target Release**: Payments 5.3.2
- **Related Issue**: [GitHub Issue #12](https://github.com/immgroot/Edclipse/issues/12)

---

## 1. Context & Problem Statement

Payments 5.3.1 introduced regional detection and currency-specific payment rails, but permitted students to switch catalog currencies explicitly (e.g. a US student selecting `?currency=PKR`). This inadvertently allowed shoppers from higher-purchasing-power regions to access local discounted catalog prices intended exclusively for students residing in developing regions. Furthermore, when paying via international or multi-currency bank accounts, cross-currency settlements were either blocked or substituted with the destination region's discounted price rather than converting the student's authoritative catalog price via validated FX rates.

### Core Objectives for Payments 5.3.2:
1. **Server-Authoritative Pricing Region**:
   - Accounts are irrevocably assigned a pricing region at registration based on trustworthy GeoIP signals:
     - `PK` -> `PKR`
     - `IN` -> `INR`
     - All other countries -> `GLOBAL` (USD).
   - The region persists on the `User` record and is **never** silently reassigned on travel, VPN, or client-supplied headers.
   - All student catalog selectors (USD | PKR | INR) are removed across storefront, membership, wallet, and checkout views.
2. **Fixed Regional Catalog Pricing**:
   - Catalog membership prices are strictly bound to the account region:
     - Core: PKR 400 / USD 2.49
     - Plus: PKR 699 / USD 3.99
     - Elite: PKR 1499 / USD 7.49
     - INR: Admin-defined on tier (`priceINRMinor`); never fabricated.
   - Regional catalog pricing is independent of FX rates.
3. **Cross-Currency Bank Settlement**:
   - Students can select any verified receiving bank account (USD, PKR, INR) irrespective of their account region.
   - The locked regional price is converted to the receiving bank's currency using server-authoritative fixed-point exchange rates.
   - The system **never** substitutes the destination currency's local discounted catalog price (e.g. Global Elite $7.49 -> ~Rs 2,086 via FX, NOT Rs 1,499; Pakistan Plus Rs 699 -> ~$2.51 via inverse quote, NOT $3.99).
4. **Exchange Rates Management & Provenance**:
   - Admin panel supports manual mode (default) and automatic provider mode (free-tier Open Exchange Rates) with per-pair overrides.
   - Full rate freshness validation, configurable TTL, immutable audit history (`FxRateHistory`), and preview calculator.
   - Fails closed for new cross-currency quotes when rates are missing or stale.

---

## 2. Decision & Architectural Specifications

### A. Region Assignment & Anti-Bypass
- **Registration**: [`detectPricingRegionFromHeaders`](file:///e:/AI%20Ideas/Udemy%20AI%20Website/src/lib/geoip.ts) evaluates incoming request headers against the network-verified trust boundary. Direct connections from public non-Cloudflare IPs fail closed to `GLOBAL` (USD).
- **Persistence**: Saved to `User.pricingRegion` and `User.walletCurrency`.
- **Region Corrections**: Only staff with `users.detail.region.manage` capability may correct a user's region via `PATCH /api/admin/users/[id]`. Requires non-empty reason, zero wallet balance, and writes to `AuditLog`.
- **Client Sanitization**: Order creation (`POST /api/checkout/create-order`) rejects any client attempt to specify an alternate catalog currency or pricing region.

### B. Cross-Currency Quote Mathematics (Decimal-Safe)
All exchange rates are represented in integer micro-units (`1 USD = fxRateMicros / 1,000,000` target units):
- **Direct Conversion (USD -> PKR / INR)**:
  $$\text{settlementMinor} = \left\lfloor \frac{\text{baseMinor} \times \text{fxRateMicros} + 500,000}{1,000,000} \right\rfloor$$
- **Inverse Conversion (PKR / INR -> USD)**:
  $$\text{settlementMinor} = \left\lfloor \frac{\text{baseMinor} \times 1,000,000 + \lfloor\text{fxRateMicros}/2\rfloor}{\text{fxRateMicros}} \right\rfloor$$
- **Cross Conversion (PKR <-> INR via USD reference)**:
  $$\text{usdMicros} = \left\lfloor \frac{\text{pkrMinor} \times 1,000,000}{\text{fxRatePKRMicros}} \right\rfloor$$
  $$\text{inrMinor} = \left\lfloor \frac{\text{usdMicros} \times \text{fxRateINRMicros} + 500,000}{1,000,000} \right\rfloor$$
- **Same-Currency (USD -> USD, PKR -> PKR, INR -> INR)**:
  $$\text{settlementMinor} = \text{baseMinor}, \quad \text{rate} = 1.0$$

### C. Bank Account & Settlement Lifecycle
- `PaymentAttempt` persists an immutable snapshot:
  - `amountMinor`, `currency`: original order base amount
  - `settlementAmountMinor`, `settlementCurrency`: quoted payable amount
  - `fxRateMicros`, `fxRateSource`, `quoteExpiresAt`
  - `bankAccountId`, `bankAccountSnapshot`
- Once submitted with receipt (`UNDER_REVIEW`), historical attempts and amounts remain immutable.
- Unconfirmed attempts (`AWAITING_PAYMENT`) expire after `quoteExpiresAt` and must be refreshed before receipt upload.

---

## 3. Database Schema Updates

1. **`SiteSetting` Updates**:
   - `fxAutoProviderEnabled Boolean @default(false)`
   - `fxAutoProviderUrl String? @default("https://open.er-api.com/v6/latest/USD")`
   - `fxManualOverridePKR Boolean @default(false)`
   - `fxManualOverrideINR Boolean @default(false)`
   - `fxQuoteDurationMinutes Int @default(60)`
2. **New Model `FxRateHistory`**:
   - Logs rate updates, admin actor, reason, timestamp, and source.

---

## 4. Security & Compliance
- **IDOR Protection**: Order lookup and payment attempts strictly verify `order.userId === session.userId`.
- **Integrity**: Decimal-safe calculations prevent precision drift or rounding leakage.
- **Fail-Closed**: If FX rates are stale or missing when cross-currency settlement is requested, the system rejects quote creation with `400 FX_RATE_MISSING` or `400 FX_RATE_STALE`.
