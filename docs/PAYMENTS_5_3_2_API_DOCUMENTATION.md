# Edclipse Payments 5.3.2 — API Reference & Integration Guide

This document details the updated endpoints in **Payments 5.3.2**, specifying request/response payloads, validation rules, error codes, and trust boundaries.

---

## 1. Storefront & Catalog Endpoints

### `GET /api/membership/tiers`
Returns active membership tiers with pricing resolved authoritatively for the authenticated student's region.

- **Authentication**: Optional (Session cookie).
- **Region Resolution**:
  1. Authenticated user profile: `pricingRegion` / `detectedRegistrationCountry`.
  2. Unauthenticated: Network-verified GeoIP headers (`cf-ipcountry` with verified Cloudflare origin trust).
  3. Default fallback: `GLOBAL` (USD).
- **Parameters**: Client query params (`?currency=...`) and cookies are ignored.
- **Response `200 OK`**:
  ```json
  {
    "pricingRegion": "PK",
    "defaultCurrency": "PKR",
    "tiers": [
      {
        "id": "tier_core",
        "name": "Core",
        "slug": "core",
        "priceMinor": 40000,
        "currency": "PKR",
        "formattedPrice": "Rs 400",
        "effectivePriceMinor": 40000,
        "effectiveCurrency": "PKR"
      }
    ]
  }
  ```

---

## 2. Checkout Endpoints

### `GET /api/checkout/config`
Retrieves student-specific checkout capabilities, operational payment rails, and available bank accounts without creating orders.

- **Query Parameters**:
  - `purpose`: `COURSE_PURCHASE` | `SUBSCRIPTION_PURCHASE` | `WALLET_TOP_UP`
  - `courseId` / `tierId`: Product identifier
- **Response `200 OK`**:
  ```json
  {
    "pricingRegion": "GLOBAL",
    "defaultCurrency": "USD",
    "resolvedAmountMinor": 749,
    "itemBaseCurrency": "USD",
    "methods": {
      "WALLET": { "available": true, "effectiveStatus": "AVAILABLE" },
      "BANK_TRANSFER": { "available": true, "effectiveStatus": "AVAILABLE" }
    },
    "bankAccounts": [
      {
        "id": "bnk_pkr_1",
        "bankName": "Meezan Bank",
        "currency": "PKR",
        "isCrossCurrency": true,
        "estimatedSettlement": {
          "settlementAmountMinor": 208600,
          "settlementCurrency": "PKR",
          "fxRate": 278.50
        }
      }
    ]
  }
  ```

---

### `POST /api/checkout/create-order`
Creates or retrieves an authoritative pending commercial `Order`.

- **Security Rule**: Rejects client attempts to specify currency or region with `400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN`.
- **Request Body**:
  ```json
  {
    "purpose": "SUBSCRIPTION_PURCHASE",
    "tierId": "tier_elite"
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "success": true,
    "order": {
      "id": "ord_123",
      "orderNumber": "EDC-ORD-20261011-0001",
      "amountMinor": 749,
      "currency": "USD",
      "pricingRegion": "GLOBAL",
      "status": "PENDING"
    }
  }
  ```

---

### `POST /api/checkout/create-attempt`
Allocates a payment attempt for a pending order.

- **Request Body (Manual Bank Transfer)**:
  ```json
  {
    "orderId": "ord_123",
    "method": "BANK_TRANSFER",
    "bankAccountId": "bnk_pkr_1",
    "refreshQuote": false
  }
  ```
- **Response `200 OK`**:
  ```json
  {
    "success": true,
    "status": "AWAITING_PAYMENT",
    "attempt": {
      "id": "att_123",
      "amountMinor": 749,
      "currency": "USD",
      "settlementAmountMinor": 208600,
      "settlementCurrency": "PKR",
      "quoteExpiresAt": "2026-10-11T16:00:00.000Z",
      "settlementQuote": {
        "isCrossCurrency": true,
        "baseAmountMinor": 749,
        "baseCurrency": "USD",
        "settlementAmountMinor": 208600,
        "settlementCurrency": "PKR",
        "fxRate": 278.5,
        "fxRateMicros": 278500000,
        "fxRateSource": "ADMIN_CONFIGURED_RATE",
        "quoteExpiresAt": "2026-10-11T16:00:00.000Z"
      }
    }
  }
  ```
- **Error `409 Conflict` (Quote Expired)**:
  ```json
  {
    "error": "The currency conversion quote for your pending payment attempt has expired. Please confirm a quote refresh (refreshQuote: true)...",
    "code": "FX_QUOTE_EXPIRED",
    "requiresRequote": true
  }
  ```

---

### `POST /api/orders/[id]/receipt`
Uploads payment receipt proof for bank transfer attempts.

- **Content-Type**: `multipart/form-data`
- **Fields**:
  - `file`: PNG, JPG, or PDF binary (validated by magic bytes)
- **Validation**:
  - Checks quote expiration for `AWAITING_PAYMENT` attempts. If `new Date() > attempt.quoteExpiresAt`, returns `409 FX_QUOTE_EXPIRED`.
- **Response `200 OK`**:
  ```json
  {
    "success": true,
    "status": "UNDER_REVIEW",
    "message": "Receipt uploaded successfully. Your payment is under review."
  }
  ```

---

## 3. Admin FX & Availability Endpoints

### `GET /api/admin/payments/config`
Retrieves exchange rate configurations, provider status, and audit history.

- **Permissions**: Requires capability `commerce.payments.view`.
- **Response `200 OK`**:
  ```json
  {
    "pricing": {
      "pricingMode": "MANUAL",
      "fxBaseCurrency": "USD",
      "fxRatePKR": 278.50,
      "fxRateINR": 84.00,
      "fxManualOverridePKR": false,
      "fxManualOverrideINR": false,
      "fxAutoProviderEnabled": false,
      "fxRatesUpdatedAt": "2026-10-11T12:00:00.000Z",
      "fxQuoteDurationMinutes": 60
    },
    "rateHistory": [
      {
        "id": "fxh_1",
        "targetCurrency": "PKR",
        "rate": 285.50,
        "rateMicros": 285500000,
        "source": "MANUAL_OVERRIDE",
        "reason": "Market volatility adjustment",
        "createdAt": "2026-10-11T12:00:00.000Z"
      }
    ]
  }
  ```

### `POST /api/admin/payments/config`
Updates FX exchange rates, manual overrides, and operational policies.

- **Permissions**: Requires capability `commerce.payments.manage`.
- **Request Body**:
  ```json
  {
    "pricingMode": "AUTO_FX",
    "fxRatePKR": 278.50,
    "fxRateINR": 84.00,
    "fxManualOverridePKR": 285.50,
    "fxAutoProviderEnabled": true,
    "fxQuoteDurationMinutes": 30,
    "reason": "Setting 30m quote TTL with manual PKR hedge"
  }
  ```
