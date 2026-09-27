/**
 * Application Base URL Helper for Edclipse
 *
 * Centralizes environment-aware base URL resolution and link generation
 * for transactional emails, verification links, and authentication redirects.
 *
 * Resolution Priority:
 * 1. process.env.APP_URL (primary server-side environment variable)
 * 2. process.env.NEXT_PUBLIC_APP_URL (backward compatibility fallback)
 * 3. process.env.VERCEL_PROJECT_PRODUCTION_URL (Vercel production system env)
 * 4. process.env.VERCEL_URL (Vercel preview deployment system env)
 * 5. Safe development fallback: "http://localhost:3000"
 */

/**
 * Returns the normalized application base URL without trailing slashes.
 */
export function getAppUrl(): string {
  let url = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim();

  // If deployed on Vercel and APP_URL was omitted, attempt Vercel system variables
  if (!url) {
    if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
      url = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
    } else if (process.env.VERCEL_URL) {
      url = `https://${process.env.VERCEL_URL}`;
    }
  }

  // Safe development fallback
  if (!url) {
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[AppUrl] WARNING: 'APP_URL' environment variable is not defined in production! Falling back to http://localhost:3000. Please add APP_URL to your Vercel Project Settings."
      );
    }
    url = "http://localhost:3000";
  }

  // Ensure protocol is present
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    url = `https://${url}`;
  }

  // Strip trailing slashes to guarantee clean concatenation
  return url.replace(/\/+$/, "");
}

/**
 * Builds a normalized, fully-qualified application URL from a path and optional query parameters.
 * Automatically prevents duplicate slashes and malformed query strings.
 *
 * Example:
 * buildAppUrl("/verify-email", { token: "abc" }) => "https://edclipse.vercel.app/verify-email?token=abc"
 */
export function buildAppUrl(
  path: string,
  queryParams?: Record<string, string | number | boolean | null | undefined>
): string {
  const base = getAppUrl();
  const cleanPath = path.replace(/^\/+/, "");
  const fullPath = cleanPath ? `/${cleanPath}` : "";
  const url = new URL(fullPath, base);

  if (queryParams) {
    for (const [key, val] of Object.entries(queryParams)) {
      if (val !== null && val !== undefined) {
        url.searchParams.set(key, String(val));
      }
    }
  }

  return url.toString();
}

/**
 * Generates the authoritative email verification URL for a given raw token.
 * Output: ${APP_URL}/verify-email?token=${token}
 */
export function getVerificationUrl(rawToken: string): string {
  return buildAppUrl("/verify-email", { token: rawToken });
}

/**
 * Generates the login URL, optionally including a redirect path.
 * Output: ${APP_URL}/login or ${APP_URL}/login?from=${redirectTo}
 */
export function getLoginUrl(redirectTo?: string): string {
  return buildAppUrl("/login", redirectTo ? { from: redirectTo } : undefined);
}

/**
 * Generates the password reset URL for a given reset token.
 * Output: ${APP_URL}/reset-password?token=${token}
 */
export function getPasswordResetUrl(rawToken: string): string {
  return buildAppUrl("/reset-password", { token: rawToken });
}

/**
 * Generates staff invitation acceptance URL for a given token.
 * Output: ${APP_URL}/invite/accept?token=${token}
 */
export function getInvitationUrl(rawToken: string): string {
  return buildAppUrl("/invite/accept", { token: rawToken });
}

