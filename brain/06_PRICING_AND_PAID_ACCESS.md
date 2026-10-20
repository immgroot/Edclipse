# Commercial Pricing, Regional Catalog & Paid Access — EDCLIPSE

This document details the commercial pricing architecture, server-authoritative regional catalog tiers, cross-currency bank settlements, wallet operations, and entitlement grants in **EDCLIPSE**.

---

> [!IMPORTANT]
> **AUTHORITATIVE RECONCILIATION NOTICE (October 20, 2026)**:
> Per founder decisions `DEC-001`, `DEC-004`, and `DEC-007` in [`brain/EDCLIPSE_DECISION_REGISTER.md`](EDCLIPSE_DECISION_REGISTER.md) and [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md):
> 1. **30-Day Periods**: All platform memberships (Starter, Core, Plus, Elite) operate on **30-day periods**.
> 2. **Admin-Editable Tier Allowances**: First-purchase and renewal credit allowances are separately configurable by administrators in the Admin Pricing Manager. Proposed catalog defaults are Core (2 first / 1 renewal), Plus (5 first / 3 renewal), and Elite (8 first / 5 renewal). Elite has a defined allowance and broader eligibility; it is not hardcoded unlimited courses.
> 3. **Starter Free Tier**: Free permanent tier with 1 credit upon email verification and 1 credit per rolling 30-day cycle (strictly non-stacking; max balance 1). Display + lecture video ads (pre-roll + 50% mid-roll). **Ads NEVER award credits**.
> 4. **Fixed 1-Credit Invariant**: Every credit-eligible course costs **EXACTLY 1 CREDIT** to unlock.

---

## 1. Server-Authoritative Regional Catalog Pricing (Payments 5.3.2)

### 1.1 Pricing Region Binding
- Every student account is authoritatively assigned a `pricingRegion` upon registration:
  - **Pakistan (`PK`)** &rarr; **PKR**
  - **India (`IN`)** &rarr; **INR**
  - **Global / All Others (`GLOBAL`)** &rarr; **USD**
- Region detection uses a network-verified trust boundary (`src/lib/geoip.ts`) backed by Cloudflare origin secrets and verified CIDRs.
- Client requests connecting directly from public IPs without verified proxy trust fail closed to `GLOBAL` (USD).
- Region assignment persists to `User.pricingRegion` and `User.walletCurrency` and cannot be modified by client headers or travel.

### 1.2 Membership Tiers & Editable Allowances
| Tier | Global (USD) | Pakistan (PKR) | India (INR) | Duration | First-Purchase Allowance | Renewal Allowance | Ads |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Starter** | Free ($0) | Free (Rs 0) | Free (₹0) | 30 Days (Rolling) | 1 Credit | 1 Credit (Non-stacking) | Yes (Pre/Mid-roll) |
| **Core** | $2.49 | Rs 400.00 | Admin-configured | 30 Days | Admin-Editable *(Prop: 2)* | Admin-Editable *(Prop: 1)* | None (100% Ad-Free) |
| **Plus** | $3.99 | Rs 699.00 | Admin-configured | 30 Days | Admin-Editable *(Prop: 5)* | Admin-Editable *(Prop: 3)* | None (100% Ad-Free) |
| **Elite** | $7.49 | Rs 1,499.00 | Admin-configured | 30 Days | Admin-Editable *(Prop: 8)* | Admin-Editable *(Prop: 5)* | None (100% Ad-Free) |

- **Catalog Precedence**: Manual regional prices (`pricePKRMinor`, `priceINRMinor`) take absolute priority over automatic conversion.
- **Undefined Regional Prices**: If an INR price is not explicitly configured on a tier or course in manual mode, the system does not fabricate or guess prices; it fails closed to the base USD price.
- **Buyer Surface Hardening**: Currency selectors are removed from all buyer surfaces (`/subscribe`, `/wallet`, `/courses/[slug]`, `CheckoutModal`). Client overrides in `create-order` are blocked with `400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`.

---

## 2. Cross-Currency Bank Settlement Engine

### 2.1 Decoupled Settlement Rails
- A student may settle their locked regional order using any enabled institutional bank account (USD, PKR, INR).
- The engine converts the locked catalog price into the receiving bank's currency using server-authoritative fixed-point exchange rates.

### 2.2 Discount Bug Prevention
The engine **never** substitutes the destination currency's local discounted catalog price:
- **Global Elite ($7.49 USD) &rarr; Pakistani Bank Account**:
  Converts $7.49 via USD/PKR rate (e.g. 278.50) to **Rs 2,086.00**, NOT the local Pakistan catalog tier price of Rs 1,499.00.
- **Pakistan Plus (Rs 699.00 PKR) &rarr; USD Bank Account**:
  Converts Rs 699.00 via inverse rate to **$2.51 USD**, NOT the global tier price of $3.99.
- **PKR &harr; INR Cross Quotes**:
  Calculated via USD reference rates using single-stage 64-bit integer micro math:
  $$\text{settlementMinor} = \left\lfloor \frac{\text{baseMinor} \times \text{inrMicros} + \lfloor\text{pkrMicros}/2\rfloor}{\text{pkrMicros}} \right\rfloor$$

### 2.3 Decimal-Safe Fixed-Point Arithmetic
- Exchange rates are scaled to integer micro-units: `1 USD = fxRateMicros / 1,000,000`.
- All operations apply half-up integer rounding, eliminating floating-point rounding leakage.

---

## 3. Payment Quote Lifecycle & Immutability

1. **Quote Generation**: Includes `baseAmountMinor`, `baseCurrency`, `settlementAmountMinor`, `settlementCurrency`, `fxRateMicros`, `fxRateSource`, and `quoteExpiresAt`.
2. **TTL Enforcement**: Default quote duration is 60 minutes (`SiteSetting.fxQuoteDurationMinutes`).
3. **Receipt Expiration Check**: Unconfirmed bank attempts past `quoteExpiresAt` are rejected upon receipt upload with `409 FX_QUOTE_EXPIRED`, requiring explicit quote refresh (`refreshQuote: true`).
4. **Under-Review Immutability**: Once receipt proof is submitted (`UNDER_REVIEW`), the attempt's payable amount, exchange rate snapshot, and bank snapshot cannot be modified or superseded.

---

## 4. Wallet Operations & Exact-Currency Matching

- User wallets are denominated in a single currency (`User.walletCurrency`).
- **Exact Match Required**: Purchasing with wallet balance requires an exact currency match (`order.currency === user.walletCurrency`). Mismatched purchases are blocked with `400 WALLET_CURRENCY_MISMATCH`.
- **Cross-Currency Top-Ups**: Top-up orders credit the exact target currency units to the wallet, converting payable bank amounts via FX quote without double conversion.
- **Concurrency Safety**: Wallet debits acquire `SELECT ... FOR UPDATE` locks inside database transactions.

---

## 5. Entitlement Granting & Idempotency

When payment verification completes (`/api/admin/payments/[id]/verify` or webhook):
1. **Idempotency Check**: Already fulfilled orders return `alreadyFulfilled: true` with zero duplicate mutations.
2. **Branching Execution**:
   - `WALLET_TOP_UP`: Credits wallet balance and records `WalletTransaction` ledger rows.
   - `COURSE_PURCHASE`: Creates `Enrollment` (`enrollmentType: "PAID"`, `consumesFreeSlot: false`).
   - `SUBSCRIPTION_PURCHASE`: Provisions `SubscriptionPeriod`, updates `User.membershipType`, and credits course allowance.
