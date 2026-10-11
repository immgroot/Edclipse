import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Reader, CityResponse } from "maxmind";
import { PricingRegion } from "@/lib/payments/types";

export interface GeoLocationResult {
  countryCode: string | null; // Normalized 2-letter uppercase ISO code, e.g. "PK", "IN", "US", or null
  countryName: string | null; // Human-readable friendly country name, e.g. "Pakistan", "India", or null
  city: string | null;        // City name, e.g. "Karachi", or null
  isTrusted: boolean;         // True ONLY when resolved by a verified server-side GeoIP provider
}

/**
 * Extracts the real client IP from incoming HTTP request headers.
 * In production on Contabo VPS behind Caddy:
 * Caddy sets:
 *   header_up X-Real-IP {remote_host}
 *   header_up X-Forwarded-For {remote_host}
 *
 * We prioritize X-Real-IP set by Caddy, then fall back to the first IP in X-Forwarded-For.
 */
export function getTrustedClientIp(headersOrReq: Request | Headers | Record<string, string | string[] | undefined>): string | null {
  const getHeader = (name: string): string | null => {
    if (!headersOrReq) return null;
    if ("headers" in headersOrReq && headersOrReq.headers && typeof (headersOrReq.headers as any).get === "function") {
      return (headersOrReq.headers as Headers).get(name);
    }
    if ("get" in headersOrReq && typeof (headersOrReq as any).get === "function") {
      return (headersOrReq as Headers).get(name);
    }
    const val = (headersOrReq as Record<string, string | string[] | undefined>)[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] || null;
    return val || null;
  };

  const rawIp = getHeader("x-real-ip") || getHeader("x-forwarded-for");
  if (!rawIp) return null;

  // Extract first IP in comma-separated chain
  let ip = rawIp.split(",")[0].trim();

  // Strip IPv6-mapped IPv4 prefix (e.g. "::ffff:192.168.1.1" -> "192.168.1.1")
  if (ip.startsWith("::ffff:")) {
    ip = ip.substring(7);
  }

  // Basic sanity check for valid IP structure
  const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip);
  const isIpv6 = ip.includes(":") && /^[a-fA-F0-9:]+$/.test(ip);

  if (isIpv4 || isIpv6) {
    return ip;
  }

  return null;
}

/**
 * Masks an IP address for student privacy.
 * Exact IP is only stored for server security audit logs, never displayed raw in student UI.
 */
export function maskIpAddress(ip?: string | null): string | null {
  if (!ip) return null;
  const trimmed = ip.trim();

  // IPv4: "192.168.1.100" -> "192.168.1.***"
  if (/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(trimmed)) {
    const parts = trimmed.split(".");
    return `${parts[0]}.${parts[1]}.${parts[2]}.***`;
  }

  // IPv6: mask latter segments
  if (trimmed.includes(":")) {
    const segments = trimmed.split(":");
    if (segments.length >= 4) {
      return `${segments.slice(0, 3).join(":")}:****:****`;
    }
  }

  return "***.***.***.***";
}

// Re-export client-safe country formatting and pricing region mapping helpers
export * from "./geoip-format";
import { normalizeCountryCode, formatCountryName, resolvePricingRegionFromCountry } from "./geoip-format";

// In-memory cached MaxMind reader singleton & mtime tracking
let cachedReader: Reader<CityResponse> | null = null;
let lastLoadedMtime = 0;
let lastCheckTime = 0;
let activeDbPath: string | null = null;
let hasLoggedAbsence = false;

/**
 * Resolves candidate file paths for the MaxMind GeoLite2-City.mmdb database.
 * Supports:
 * 1. Explicit environment variable: GEOIP_DB_PATH
 * 2. Dedicated project directories: ./geoip/GeoLite2-City.mmdb or ./data/GeoLite2-City.mmdb
 * 3. Linux Ubuntu standard geoipupdate path: /usr/share/GeoIP/GeoLite2-City.mmdb
 * 4. Docker container volume path: /app/geoip/GeoLite2-City.mmdb
 */
export function getCandidateGeoIpPaths(): string[] {
  return [
    process.env.GEOIP_DB_PATH,
    path.join(process.cwd(), "geoip", "GeoLite2-City.mmdb"),
    path.join(process.cwd(), "data", "GeoLite2-City.mmdb"),
    "/usr/share/GeoIP/GeoLite2-City.mmdb",
    "/app/geoip/GeoLite2-City.mmdb",
  ].filter(Boolean) as string[];
}

/**
 * Synchronously retrieves or instantiates the in-memory MaxMind GeoLite2 City reader.
 * Performs zero disk read if the file has not been modified since last load.
 */
export function getGeoIpReader(): Reader<CityResponse> | null {
  const now = Date.now();
  // Check disk for updates at most once every 60 seconds
  if (cachedReader && now - lastCheckTime < 60000) {
    return cachedReader;
  }
  lastCheckTime = now;

  const candidatePaths = getCandidateGeoIpPaths();
  let foundPath: string | null = null;

  for (const p of candidatePaths) {
    try {
      if (fs.existsSync(p)) {
        foundPath = p;
        break;
      }
    } catch {
      // Ignore filesystem permission errors and check next
    }
  }

  if (!foundPath) {
    if (!hasLoggedAbsence && process.env.NODE_ENV === "production") {
      console.warn(
        "[GeoIP] MaxMind GeoLite2 City database (.mmdb) not found at candidate paths. Falling back to safe unverified defaults (GLOBAL pricing)."
      );
      hasLoggedAbsence = true;
    }
    cachedReader = null;
    return null;
  }

  try {
    const stat = fs.statSync(foundPath);
    if (cachedReader && activeDbPath === foundPath && stat.mtimeMs === lastLoadedMtime) {
      return cachedReader;
    }

    const buffer = fs.readFileSync(foundPath);
    cachedReader = new Reader<CityResponse>(buffer);
    lastLoadedMtime = stat.mtimeMs;
    activeDbPath = foundPath;
    hasLoggedAbsence = false;
    return cachedReader;
  } catch (err) {
    console.error("[GeoIP] Failed to load MaxMind GeoLite2 City database:", err);
    cachedReader = null;
    return null;
  }
}

/**
 * Authoritative Server-Side GeoIP Resolver.
 *
 * Architecture:
 * - Contabo VPS runs Caddy -> Next.js.
 * - Caddy injects X-Real-IP: {remote_host}.
 * - Client headers like "cf-ipcountry", "x-country-code", "x-real-ip-country",
 *   and "x-vercel-ip-country" are NEVER trusted to prevent discount spoofing.
 * - This function queries the local MaxMind GeoLite2 City binary database in memory.
 * - If the database is missing or unmapped: safely returns isTrusted: false.
 *
 * Fallbacks:
 * - Registration country: null / Unknown
 * - Pricing Region: GLOBAL (Safe USD default)
 * - Session location: "Location unavailable"
 */
export function resolveGeoLocation(ip: string | null): GeoLocationResult {
  // Reject null, empty, loopback, and RFC 1918 private subnets
  if (
    !ip ||
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip.startsWith("172.16.") ||
    ip.startsWith("172.17.") ||
    ip.startsWith("172.18.") ||
    ip.startsWith("172.19.") ||
    ip.startsWith("172.2") ||
    ip.startsWith("172.30.") ||
    ip.startsWith("172.31.")
  ) {
    return {
      countryCode: null,
      countryName: null,
      city: null,
      isTrusted: false,
    };
  }

  const reader = getGeoIpReader();
  if (!reader) {
    return {
      countryCode: null,
      countryName: null,
      city: null,
      isTrusted: false,
    };
  }

  try {
    const record = reader.get(ip);
    if (!record) {
      return {
        countryCode: null,
        countryName: null,
        city: null,
        isTrusted: false,
      };
    }

    const rawCountryCode = record.country?.iso_code || record.registered_country?.iso_code || null;
    const countryCode = normalizeCountryCode(rawCountryCode);
    const countryName = record.country?.names?.en || record.registered_country?.names?.en || (countryCode ? formatCountryName(countryCode) : null);
    const city = record.city?.names?.en || null;

    return {
      countryCode,
      countryName,
      city,
      isTrusted: Boolean(countryCode),
    };
  } catch {
    return {
      countryCode: null,
      countryName: null,
      city: null,
      isTrusted: false,
    };
  }
}

/**
 * Constant-time string equality check to protect origin verification secrets
 * against side-channel timing attacks.
 */
export function constantTimeSecretMatch(a?: string | null, b?: string | null): boolean {
  if (!a || !b || typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  try {
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * Cloudflare Official Public IPv4 CIDRs (published at https://www.cloudflare.com/ips-v4).
 * Precomputed into 32-bit unsigned prefix and bitmask pairs for sub-microsecond evaluation.
 */
const CLOUDFLARE_IPV4_BLOCKS: Array<{ prefix: number; bitmask: number }> = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
].map((cidr) => {
  const [ipStr, maskStr] = cidr.split("/");
  const maskBits = Number(maskStr);
  const bitmask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  const parts = ipStr.split(".").map(Number);
  const prefix =
    (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0) &
    bitmask;
  return { prefix, bitmask };
});

export function isCloudflareIpv4(ip: string): boolean {
  if (!ip || typeof ip !== "string") return false;
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return false;
  const oct0 = Number(parts[0]);
  const oct1 = Number(parts[1]);
  const oct2 = Number(parts[2]);
  const oct3 = Number(parts[3]);
  if (
    !Number.isInteger(oct0) || oct0 < 0 || oct0 > 255 ||
    !Number.isInteger(oct1) || oct1 < 0 || oct1 > 255 ||
    !Number.isInteger(oct2) || oct2 < 0 || oct2 > 255 ||
    !Number.isInteger(oct3) || oct3 < 0 || oct3 > 255
  ) {
    return false;
  }
  const ipNum = (((oct0 << 24) | (oct1 << 16) | (oct2 << 8) | oct3) >>> 0);
  for (const block of CLOUDFLARE_IPV4_BLOCKS) {
    if ((ipNum & block.bitmask) === block.prefix) {
      return true;
    }
  }
  return false;
}

/**
 * Cloudflare Official Public IPv6 CIDRs (published at https://www.cloudflare.com/ips-v6).
 * All prefixes have masks <= 32 bits (top two 16-bit segments).
 */
const CLOUDFLARE_IPV6_BLOCKS: Array<{ prefix: number; bitmask: number }> = [
  { prefix: 0x2400cb00, bitmask: 0xffffffff }, // 2400:cb00::/32
  { prefix: 0x26064700, bitmask: 0xffffffff }, // 2606:4700::/32
  { prefix: 0x2803f800, bitmask: 0xffffffff }, // 2803:f800::/32
  { prefix: 0x2405b500, bitmask: 0xffffffff }, // 2405:b500::/32
  { prefix: 0x24058100, bitmask: 0xffffffff }, // 2405:8100::/32
  { prefix: 0x2a0698c0, bitmask: 0xfffffff8 }, // 2a06:98c0::/29
  { prefix: 0x2c0ff248, bitmask: 0xffffffff }, // 2c0f:f248::/32
];

export function isCloudflareIpv6(ip: string): boolean {
  if (!ip || typeof ip !== "string") return false;
  const parts = ip.trim().split(":");
  if (parts.length < 3) return false;
  const g0 = parts[0];
  const g1 = parts[1];
  if (!g0 || !g1) return false;
  const v0 = parseInt(g0, 16);
  const v1 = parseInt(g1, 16);
  if (Number.isNaN(v0) || Number.isNaN(v1) || v0 < 0 || v0 > 0xffff || v1 < 0 || v1 > 0xffff) {
    return false;
  }
  const v32 = (((v0 << 16) | v1) >>> 0);
  for (const block of CLOUDFLARE_IPV6_BLOCKS) {
    if ((v32 & block.bitmask) === block.prefix) {
      return true;
    }
  }
  return false;
}

/**
 * Verifies whether a given IP address belongs to official Cloudflare edge proxy ranges.
 */
export function isCloudflareIp(ip?: string | null): boolean {
  if (!ip) return false;
  const trimmed = ip.trim();
  if (trimmed.includes(":")) {
    return isCloudflareIpv6(trimmed);
  }
  return isCloudflareIpv4(trimmed);
}

/**
 * Checks whether an IP address is a private, loopback, or local link address.
 * Public internet addresses (e.g. 203.0.113.195) return false.
 */
export function isPrivateOrLoopbackIp(ip?: string | null): boolean {
  if (!ip) return true; // in local testing or node fetch where socket IP header is omitted
  const trimmed = ip.trim();
  if (trimmed === "127.0.0.1" || trimmed === "::1" || trimmed === "localhost") return true;
  if (trimmed.startsWith("10.") || trimmed.startsWith("192.168.")) return true;
  if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(trimmed)) return true;
  if (trimmed.startsWith("fc00:") || trimmed.startsWith("fe80:")) return true;
  return false;
}

/**
 * Returns the verified client IP address.
 * If incoming request passed the authenticated proxy trust boundary,
 * trusts CF-Connecting-IP. Otherwise, strictly uses socket remote IP (X-Real-IP).
 */
export function getVerifiedClientIp(
  headersOrReq: Request | Headers | Record<string, string | string[] | undefined>
): string | null {
  const getHeader = (name: string): string | null => {
    if (!headersOrReq) return null;
    if ("headers" in headersOrReq && headersOrReq.headers && typeof (headersOrReq.headers as any).get === "function") {
      return (headersOrReq.headers as Headers).get(name);
    }
    if ("get" in headersOrReq && typeof (headersOrReq as any).get === "function") {
      return (headersOrReq as Headers).get(name);
    }
    const val = (headersOrReq as Record<string, string | string[] | undefined>)[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] || null;
    return val || null;
  };

  const rawClientIp = getTrustedClientIp(headersOrReq);
  const trustCfEnv = process.env.TRUST_CLOUDFLARE_GEO_HEADERS === "true";
  const configuredSecret = (
    process.env.CLOUDFLARE_ORIGIN_SECRET ||
    process.env.GEOIP_TRUSTED_PROXY_SECRET ||
    ""
  ).trim();

  const requestSecret =
    getHeader("x-origin-secret") ||
    getHeader("cf-origin-secret") ||
    getHeader("x-cloudflare-origin-secret") ||
    getHeader("x-trusted-proxy-secret");

  const cfRay = getHeader("cf-ray");
  const isDirectIpCloudflare = rawClientIp ? isCloudflareIp(rawClientIp) : false;
  const isPublicNonCloudflareIp = Boolean(
    rawClientIp && !isPrivateOrLoopbackIp(rawClientIp) && !isDirectIpCloudflare
  );

  let isProxyTrusted = false;
  if (trustCfEnv && !isPublicNonCloudflareIp) {
    if (configuredSecret) {
      if (requestSecret && constantTimeSecretMatch(requestSecret, configuredSecret)) {
        isProxyTrusted = true;
      }
    } else if (process.env.REQUIRE_CLOUDFLARE_ORIGIN_SECRET !== "true") {
      if (isDirectIpCloudflare && cfRay) {
        isProxyTrusted = true;
      }
    }
  }

  if (isProxyTrusted) {
    const connectingIp = getHeader("cf-connecting-ip");
    if (connectingIp) {
      let ip = connectingIp.split(",")[0].trim();
      if (ip.startsWith("::ffff:")) ip = ip.substring(7);
      if (/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip) || (ip.includes(":") && /^[a-fA-F0-9:]+$/.test(ip))) {
        return ip;
      }
    }
  }

  return rawClientIp;
}

/**
 * Server-Authoritative Registration Region Detector.
 *
 * SECURE TRUST BOUNDARY INVARIANTS:
 * 1. On Contabo VPS with Caddy, client-provided headers like `cf-ipcountry`,
 *    `x-country-code`, `x-real-ip-country`, and `x-vercel-ip-country` are UNTRUSTED
 *    and can be arbitrarily forged by downstream students to spoof regional pricing.
 * 2. Country detection must ONLY occur through trusted server-side IP extraction
 *    via local MaxMind GeoLite2 City database, OR through an authenticated proxy
 *    trust boundary where one of the following cryptographic/network proofs is met:
 *    a) Shared Origin Secret: CLOUDFLARE_ORIGIN_SECRET / GEOIP_TRUSTED_PROXY_SECRET
 *       configured in server env and verified in constant time against request headers
 *       (e.g. X-Origin-Secret injected by Cloudflare Transform Rules).
 *    b) Verified Cloudflare IP Range: The connecting socket IP belongs strictly
 *       to Cloudflare's published CIDRs and is accompanied by a valid cf-ray.
 * 3. A client connecting directly to the Contabo VPS without the origin secret or from
 *    a non-Cloudflare IP is NEVER trusted, even if both cf-ipcountry and cf-ray are present.
 * 4. Fails closed to detectedCountry: null, pricingRegion: "GLOBAL" (safe USD default)
 *    whenever the trust boundary cannot be established.
 */
export function detectPricingRegionFromHeaders(
  headersOrReq: Request | Headers | Record<string, string | string[] | undefined>
): {
  detectedCountry: string | null;
  pricingRegion: PricingRegion;
} {
  const getHeader = (name: string): string | null => {
    if (!headersOrReq) return null;
    if ("headers" in headersOrReq && headersOrReq.headers && typeof (headersOrReq.headers as any).get === "function") {
      return (headersOrReq.headers as Headers).get(name);
    }
    if ("get" in headersOrReq && typeof (headersOrReq as any).get === "function") {
      return (headersOrReq as Headers).get(name);
    }
    const val = (headersOrReq as Record<string, string | string[] | undefined>)[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] || null;
    return val || null;
  };

  const rawClientIp = getTrustedClientIp(headersOrReq);
  const isDirectIpCloudflare = rawClientIp ? isCloudflareIp(rawClientIp) : false;
  const isPublicNonCloudflareIp = Boolean(
    rawClientIp && !isPrivateOrLoopbackIp(rawClientIp) && !isDirectIpCloudflare
  );

  // Evaluate proxy trust boundary
  const trustCfEnv = process.env.TRUST_CLOUDFLARE_GEO_HEADERS === "true";
  const configuredSecret = (
    process.env.CLOUDFLARE_ORIGIN_SECRET ||
    process.env.GEOIP_TRUSTED_PROXY_SECRET ||
    ""
  ).trim();

  const requestSecret =
    getHeader("x-origin-secret") ||
    getHeader("cf-origin-secret") ||
    getHeader("x-cloudflare-origin-secret") ||
    getHeader("x-trusted-proxy-secret");

  const cfRay = getHeader("cf-ray");
  const rawProxyCountry =
    getHeader("cf-ipcountry") ||
    getHeader("x-trusted-client-country") ||
    getHeader("x-caddy-client-country");

  let isProxyTrusted = false;

  // Security invariant: If connecting IP is an untrusted public internet IP (not Cloudflare),
  // NEVER trust proxy headers, even if X-Origin-Secret, cf-ray, or cf-ipcountry are forged!
  if (trustCfEnv && rawProxyCountry && !isPublicNonCloudflareIp) {
    if (configuredSecret) {
      // Shared Origin Secret (Cryptographic Trust Boundary)
      if (requestSecret && constantTimeSecretMatch(requestSecret, configuredSecret)) {
        isProxyTrusted = true;
      }
    } else if (process.env.REQUIRE_CLOUDFLARE_ORIGIN_SECRET !== "true") {
      // Verified Cloudflare IP Range (Network Path Trust Boundary)
      if (isDirectIpCloudflare && cfRay) {
        isProxyTrusted = true;
      }
    }
  }

  // 1. Authenticated Proxy Path:
  if (isProxyTrusted && rawProxyCountry) {
    // If authenticated Cloudflare passes cf-connecting-ip, check local MaxMind first
    const connectingIp = getHeader("cf-connecting-ip");
    if (connectingIp) {
      const endUserGeo = resolveGeoLocation(connectingIp);
      if (endUserGeo.isTrusted && endUserGeo.countryCode) {
        return {
          detectedCountry: endUserGeo.countryCode,
          pricingRegion: resolvePricingRegionFromCountry(endUserGeo.countryCode),
        };
      }
    }

    // Fall back to verified proxy country code
    const normalized = normalizeCountryCode(rawProxyCountry);
    if (normalized && normalized !== "XX" && normalized !== "T1") {
      return {
        detectedCountry: normalized,
        pricingRegion: resolvePricingRegionFromCountry(normalized),
      };
    }
  }

  // 2. Direct Origin Path:
  // Check local MaxMind database on raw client socket IP (only if not a Cloudflare proxy IP)
  if (!isDirectIpCloudflare && rawClientIp) {
    const geo = resolveGeoLocation(rawClientIp);
    if (geo.isTrusted && geo.countryCode) {
      return {
        detectedCountry: geo.countryCode,
        pricingRegion: resolvePricingRegionFromCountry(geo.countryCode),
      };
    }
  }

  // 3. Fail-Closed Default:
  // Unverified clients cannot claim regional discounts.
  return {
    detectedCountry: null,
    pricingRegion: "GLOBAL",
  };
}


