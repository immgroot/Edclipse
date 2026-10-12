/**
 * ============================================================================
 * EDCLIPSE 7.0 — AUTHORITATIVE JWT & SESSION SECRET RESOLUTION
 * ============================================================================
 *
 * Rules:
 * 1. Single source of truth for HMAC-SHA256 JWT secrets across Node.js and Edge runtimes.
 * 2. In production (NODE_ENV === "production"), strictly throws a fatal configuration error
 *    if SESSION_SECRET is missing, empty, or shorter than 32 characters, preventing silent
 *    security degradation or fallback to insecure hardcoded secrets.
 * 3. In development and test environments, requires SESSION_SECRET (minimum 32 characters).
 * 4. Secrets are returned as raw Uint8Array bytes for jose (HS256) and are NEVER logged.
 * 5. Fails closed: if secret resolution fails, authentication cannot silently succeed.
 */

export const MIN_SECRET_LENGTH = 32;

/**
 * Resolves the cryptographically verified JWT secret key.
 * Throws an explicit error if missing or insufficiently long.
 */
export function getJwtSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;

  if (!secret || typeof secret !== "string" || secret.trim().length < MIN_SECRET_LENGTH) {
    const trimmedLen = typeof secret === "string" ? secret.trim().length : 0;
    
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        `FATAL_SECURITY_MISCONFIGURATION: SESSION_SECRET is missing or insufficiently secure (${trimmedLen} < ${MIN_SECRET_LENGTH} characters). Server cannot initialize in production without a valid secret.`
      );
    }

    if (trimmedLen === 0) {
      throw new Error(
        `SECURITY_MISCONFIGURATION: SESSION_SECRET environment variable is missing. Define a secure SESSION_SECRET of at least ${MIN_SECRET_LENGTH} characters in .env or test environment.`
      );
    }

    throw new Error(
      `SECURITY_MISCONFIGURATION: SESSION_SECRET is too short (${trimmedLen} characters). Minimum ${MIN_SECRET_LENGTH} characters required for secure HMAC-SHA256 signing.`
    );
  }

  return new TextEncoder().encode(secret.trim());
}
