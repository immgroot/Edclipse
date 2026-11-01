interface RateLimitOptions {
  windowMs: number; // Duration of window in milliseconds
  max: number;      // Maximum requests allowed in window
}

interface RateLimitStore {
  [key: string]: number[];
}

const memoryStore: RateLimitStore = {};

// Periodic cleanup of stale memory entries (every 5 minutes)
if (typeof setInterval !== "undefined") {
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const key of Object.keys(memoryStore)) {
      memoryStore[key] = memoryStore[key].filter((timestamp) => now - timestamp < 300000);
      if (memoryStore[key].length === 0) {
        delete memoryStore[key];
      }
    }
  }, 300000);
  if (cleanupTimer.unref) {
    cleanupTimer.unref();
  }
}

/**
 * Extracts client IP safely from request headers
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }
  return "127.0.0.1";
}

/**
 * Checks rate limit for a given key (e.g. `login:${ip}`).
 * Increments the request counter and returns `{ success: boolean, remaining: number, resetMs: number }`.
 */
export async function rateLimit(
  key: string,
  options: RateLimitOptions = { windowMs: 60000, max: 20 }
): Promise<{ success: boolean; remaining: number; resetMs: number }> {
  const now = Date.now();
  const windowStart = now - options.windowMs;

  if (!memoryStore[key]) {
    memoryStore[key] = [];
  }

  // Filter timestamps within current window
  memoryStore[key] = memoryStore[key].filter((timestamp) => timestamp > windowStart);

  if (memoryStore[key].length >= options.max) {
    const oldest = memoryStore[key][0] || now;
    const resetMs = Math.max(0, oldest + options.windowMs - now);
    return {
      success: false,
      remaining: 0,
      resetMs,
    };
  }

  memoryStore[key].push(now);
  const remaining = Math.max(0, options.max - memoryStore[key].length);

  return {
    success: true,
    remaining,
    resetMs: options.windowMs,
  };
}

/**
 * Checks rate limit for a given key without incrementing the counter.
 * Returns `{ success: boolean, remaining: number, resetMs: number }`.
 */
export async function checkRateLimit(
  key: string,
  options: RateLimitOptions = { windowMs: 60000, max: 20 }
): Promise<{ success: boolean; remaining: number; resetMs: number }> {
  const now = Date.now();
  const windowStart = now - options.windowMs;

  if (!memoryStore[key]) {
    return {
      success: true,
      remaining: options.max,
      resetMs: options.windowMs,
    };
  }

  const activeTimestamps = memoryStore[key].filter((timestamp) => timestamp > windowStart);
  memoryStore[key] = activeTimestamps;

  if (activeTimestamps.length >= options.max) {
    const oldest = activeTimestamps[0] || now;
    const resetMs = Math.max(0, oldest + options.windowMs - now);
    return {
      success: false,
      remaining: 0,
      resetMs,
    };
  }

  return {
    success: true,
    remaining: Math.max(0, options.max - activeTimestamps.length),
    resetMs: options.windowMs,
  };
}

/**
 * Resets rate limit for a given key or all keys matching a prefix.
 * Primarily used for isolated test suites and administrative quota resets.
 */
export async function resetRateLimit(keyOrPrefix?: string): Promise<void> {
  if (!keyOrPrefix) {
    for (const k of Object.keys(memoryStore)) {
      delete memoryStore[k];
    }
    return;
  }
  for (const k of Object.keys(memoryStore)) {
    if (k === keyOrPrefix || k.startsWith(keyOrPrefix)) {
      delete memoryStore[k];
    }
  }
}

// Preconfigured rate limit tiers
export const RATE_LIMIT_CONFIGS = {
  login: { windowMs: 60 * 1000, max: 10 },           // 10 attempts per minute
  register: { windowMs: 10 * 60 * 1000, max: 6 },     // 6 registrations per 10 mins
  resendVerification: { windowMs: 15 * 60 * 1000, max: 4 }, // 4 resends per 15 mins
  passwordReset: { windowMs: 15 * 60 * 1000, max: 5 }, // 5 resets per 15 mins
  adminMutation: { windowMs: 60 * 1000, max: 60 },    // 60 admin actions per minute
  mediaStream: { windowMs: 60 * 1000, max: 300 },     // 300 chunks per minute (generous for range streaming)
  mfa: { windowMs: 60 * 1000, max: 5 },               // 5 MFA verification attempts per minute
  general: { windowMs: 60 * 1000, max: 60 },           // 60 requests per minute
};
