import fs from "fs";
import path from "path";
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
 * Server-Authoritative Registration Region Detector.
 *
 * SECURITY INVARIANT:
 * On Contabo VPS with Caddy, client-provided headers like `cf-ipcountry`,
 * `x-country-code`, `x-real-ip-country`, and `x-vercel-ip-country` are UNTRUSTED
 * and can be arbitrarily crafted by students to spoof regional pricing.
 *
 * Country detection MUST ONLY occur through trusted server-side IP extraction
 * and verified GeoIP resolution.
 * If no trusted GeoIP source is available, it authoritatively returns:
 * - detectedCountry: null
 * - pricingRegion: "GLOBAL"
 */
export function detectPricingRegionFromHeaders(headersOrReq: Request | Headers | Record<string, string | string[] | undefined>): {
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

  const clientIp = getTrustedClientIp(headersOrReq);
  const geo = resolveGeoLocation(clientIp);

  if (geo.isTrusted && geo.countryCode) {
    return {
      detectedCountry: geo.countryCode,
      pricingRegion: resolvePricingRegionFromCountry(geo.countryCode),
    };
  }

  // Optional Cloudflare proxy fallback ONLY when explicitly enabled in server env AND accompanied by cf-ray
  if (process.env.TRUST_CLOUDFLARE_GEO_HEADERS === "true") {
    const cfRay = getHeader("cf-ray");
    const cfCountry = getHeader("cf-ipcountry");
    if (cfRay && cfCountry) {
      const normalized = normalizeCountryCode(cfCountry);
      if (normalized && normalized !== "XX" && normalized !== "T1") {
        return {
          detectedCountry: normalized,
          pricingRegion: resolvePricingRegionFromCountry(normalized),
        };
      }
    }
  }

  // Safe authoritative default: unverified client cannot claim PK/IN regional discount
  return {
    detectedCountry: null,
    pricingRegion: "GLOBAL",
  };
}


