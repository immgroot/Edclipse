# Edclipse Payments 5.3.1 — GeoIP Trust Boundary & Deployment Guide

## 1. Executive Summary & Threat Model

In Edclipse Payments 5.3.1, regional checkout automatically adapts pricing and payment methods based on the student's geographic origin (e.g., PKR domestic pricing and Pakistani bank rails for Pakistani students; USD pricing and international cards/wallet for global students).

### The Vulnerability Addressed in PR #11 Review
Previously, `detectPricingRegionFromHeaders` in `src/lib/geoip.ts` trusted `cf-ipcountry` whenever `TRUST_CLOUDFLARE_GEO_HEADERS=true` and `cf-ray` was present. Because our infrastructure runs on a Contabo VPS fronted by Caddy (with Cloudflare as an optional CDN/WAF layer), an adversary could connect directly to the Contabo VPS IP address and forge both `cf-ipcountry: PK` and `cf-ray: dummy-ray-id` to illicitly unlock subsidized Pakistani regional pricing.

### The Hardened Trust Boundary
The trust boundary has been redesigned to **fail closed**:
1. Client-supplied headers (`cf-ipcountry`, `cf-ray`, `x-origin-secret`, `cf-connecting-ip`) are **strictly untrusted** by default.
2. Proxy headers are accepted **only** if one of two authoritative proofs is established:
   - **Cryptographic Origin Secret Proof (Strongest, Recommended)**: The request presents an `X-Origin-Secret` header matching `CLOUDFLARE_ORIGIN_SECRET` (or `GEOIP_TRUSTED_PROXY_SECRET`), verified in constant time with `crypto.timingSafeEqual`.
   - **Network Path Proof (Cloudflare Published CIDRs)**: The connecting socket IP (`X-Real-IP` set by Caddy) belongs strictly to Cloudflare's published IP ranges (15 IPv4 CIDRs, 7 IPv6 CIDRs) and carries a valid `cf-ray`.
3. If neither proof is met, the system **fails closed**:
   - `detectedCountry: null`
   - `pricingRegion: "GLOBAL"`
   - `activeCurrency: "USD"`
   - Pakistani/Indian domestic payment methods are **not offered**.
4. Furthermore, international students who explicitly switch their checkout currency to PKR cannot bypass currency boundaries using USD wallet balance—cross-currency wallet transactions are strictly rejected with `WALLET_CURRENCY_MISMATCH`.

---

## 2. Infrastructure Architecture

```mermaid
flowchart TD
    subgraph Internet
        Student["Student Browser"]
        Attacker["Adversary (Forged Headers)"]
    end

    subgraph Cloudflare["Cloudflare Edge (Optional / Production)"]
        CF_WAF["Cloudflare Edge WAF"]
        CF_TRANSFORM["Transform Rule: Injects X-Origin-Secret & cf-ipcountry"]
    end

    subgraph ContaboVPS["Contabo VPS (Host)"]
        Caddy["Caddy Reverse Proxy (:443)"]
        subgraph App["Next.js Node Process (:3000)"]
            GeoIP["detectPricingRegionFromHeaders()"]
            MaxMind["Local MaxMind GeoLite2 DB"]
            CheckoutAPI["/api/checkout/config & create-order"]
        end
    end

    Student -->|Legitimate Traffic| CF_WAF
    CF_WAF --> CF_TRANSFORM
    CF_TRANSFORM -->|From Cloudflare CIDR + Secret| Caddy

    Attacker -.->|Direct VPS Connection (Forged cf-ipcountry)| Caddy

    Caddy -->|Injects X-Real-IP: {remote_host}| App

    GeoIP -->|Proof A: Constant-Time Secret Match| CheckoutAPI
    GeoIP -->|Proof B: Socket IP in Cloudflare CIDRs| CheckoutAPI
    GeoIP -->|No Proof: Local MaxMind on X-Real-IP or Fail Closed| CheckoutAPI
```

---

## 3. Caddy Reverse Proxy Configuration

On the Contabo VPS, Caddy terminates incoming HTTPS traffic and forwards requests to Next.js (`localhost:3000`).

### Caddyfile Directive
To ensure that direct connections cannot bypass header sanitization, configure Caddy to set `X-Real-IP` to `{remote_host}` and strip incoming untrusted headers from direct clients if Cloudflare is strictly required:

```caddyfile
edclipse.com, www.edclipse.com {
    # 1. Reverse Proxy to Next.js Application Container
    reverse_proxy localhost:3000 {
        # Strict Header Sanitization & Upstream Preservation
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}

        # WebSocket support
        header_up Connection {>Connection}
        header_up Upgrade {>Upgrade}
    }

    # 2. Modern Compression
    encode zstd gzip

    # 3. Production Security Headers
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
}
```

> [!TIP]
> If Cloudflare is enabled in front of Caddy, Caddy sees `{remote_host}` as Cloudflare's edge IP (e.g. `172.64.x.x` or `104.16.x.x`). The backend code verifies this IP against Cloudflare's published CIDRs. If an attacker connects directly to the VPS IP, `{remote_host}` is the attacker's public IP, which fails the CIDR check and is rejected.

---

## 4. Cloudflare Configuration (Recommended Setup)

For complete defense-in-depth, configure Cloudflare Transform Rules to inject a shared secret known only to Cloudflare and the VPS:

### Step 1: Create Transform Rule in Cloudflare Dashboard
1. Navigate to **Rules** > **Transform Rules** > **Modify Request Header**.
2. Click **Create rule**.
3. **Rule Name**: `Inject Origin Secret for Edclipse`
4. **Expression**: `(http.host eq "edclipse.com" or http.host eq "www.edclipse.com")`
5. **Action**:
   - Set dynamic or static header:
   - Header Name: `X-Origin-Secret`
   - Value: `<YOUR_STRONG_RANDOM_SECRET_HEX>` (e.g. 64-character random hex token)
6. Save and Deploy.

### Step 2: Configure Environment Variables in Next.js (`.env`)
```bash
# Enable evaluation of Cloudflare headers (required)
TRUST_CLOUDFLARE_GEO_HEADERS=true

# Cryptographic Shared Origin Secret (matches Cloudflare Transform Rule)
CLOUDFLARE_ORIGIN_SECRET=your_strong_random_secret_hex_here

# Enforce that the origin secret MUST be present (disallows IP-only fallback)
REQUIRE_CLOUDFLARE_ORIGIN_SECRET=true
```

---

## 5. Security Invariants & Fail-Closed Scenarios

| Scenario | Request Headers | Client Socket IP | Verified By | Result |
| :--- | :--- | :--- | :--- | :--- |
| **Direct VPS Connection (Spoofed)** | `cf-ipcountry: PK`, `cf-ray: dummy` | `203.0.113.195` (Attacker IP) | Untrusted (No secret, non-CF IP) | **FAILS CLOSED** (`GLOBAL` -> USD) |
| **Direct VPS Connection (Forged Secret)** | `cf-ipcountry: PK`, `x-origin-secret: wrong` | `203.0.113.195` | Untrusted (Secret mismatch via `timingSafeEqual`) | **FAILS CLOSED** (`GLOBAL` -> USD) |
| **Direct VPS Connection (No Headers)** | (None) | `103.255.x.x` (Authentic PK ISP) | Direct Local MaxMind DB | **RESOLVES PK** (`PKR`) |
| **Direct VPS Connection (No Headers)** | (None) | `198.51.100.1` (Unknown / Private) | Direct Local MaxMind DB | **FAILS CLOSED** (`GLOBAL` -> USD) |
| **Cloudflare Edge (Network Proof Only)** | `cf-ipcountry: PK`, `cf-ray: valid` | `172.64.1.100` (In `172.64.0.0/13`) | Network Path (CIDR match) | **RESOLVES PK** (`PKR`) |
| **Cloudflare Edge (Secret Proof)** | `cf-ipcountry: PK`, `cf-ray: valid`, `x-origin-secret: <secret>` | Any | Shared Origin Secret | **RESOLVES PK** (`PKR`) |

---

## 6. Currency Switching & Policy Safeguards

1. **Explicit Currency Switching**:
   - A student anywhere in the world may explicitly select USD, PKR, or INR on checkout.
   - When a student chooses PKR, the price is anchored to the regional manual price or official FX rate.
2. **Strict Currency Rails Isolation**:
   - `WALLET_USD` is strictly filtered out from checkout options when paying in PKR or INR.
   - Any attempt to bypass the UI and call `/api/checkout/create-attempt` with `method: "WALLET"` against a PKR order is rejected with `HTTP 400` (`WALLET_CURRENCY_MISMATCH`).
   - Domestic Pakistani payment rails (Meezan Bank, Raast, JazzCash, Easypaisa, Safepay) require domestic settlement verification.
   - Stale or missing FX rates fail closed with `FX_RATE_MISSING` / `FX_RATE_STALE`.
