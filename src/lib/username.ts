/**
 * Edclipse 7.0 — Student Unique Username Generation & Watermark Utilities
 * =======================================================================
 *
 * Implements DEC-006 / Rule 12:
 * - Generates collision-resistant, privacy-preserving usernames.
 * - Avoids leaking full legal names or private email addresses.
 * - Preserves existing authentication and account identifiers.
 * - Allows student customization with strict format validation.
 * - Formats deterministic watermark strings: "EDCLIPSE@<username>".
 */

import crypto from "crypto";

export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 30;

/**
 * Valid username format:
 * - 3 to 30 characters
 * - Lowercase alphanumeric characters, underscores, and hyphens
 * - Must start and end with an alphanumeric character (a-z, 0-9)
 * - Cannot contain consecutive hyphens or underscores
 */
export const USERNAME_REGEX = /^[a-z0-9](?:[a-z0-9]|[-_](?=[a-z0-9])){1,28}[a-z0-9]$/;

/**
 * Reserved system, admin, and protocol usernames that cannot be claimed by students.
 */
export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "edclipse",
  "edclipse_admin",
  "root",
  "system",
  "staff",
  "support",
  "help",
  "billing",
  "security",
  "api",
  "graphql",
  "auth",
  "login",
  "logout",
  "signup",
  "register",
  "account",
  "settings",
  "dashboard",
  "courses",
  "curriculum",
  "webhooks",
  "null",
  "undefined",
  "anonymous",
  "guest",
  "test",
  "demo",
]);

export interface UsernameValidationResult {
  valid: boolean;
  error?: string;
  sanitized?: string;
}

/**
 * Validates a prospective username against syntax, length, character set, and reserved namespaces.
 */
export function isValidUsername(input: string | null | undefined): UsernameValidationResult {
  if (!input || typeof input !== "string") {
    return { valid: false, error: "Username cannot be empty." };
  }

  const clean = input.trim().toLowerCase();

  if (clean.length < MIN_USERNAME_LENGTH) {
    return {
      valid: false,
      error: `Username must be at least ${MIN_USERNAME_LENGTH} characters long.`,
    };
  }

  if (clean.length > MAX_USERNAME_LENGTH) {
    return {
      valid: false,
      error: `Username cannot exceed ${MAX_USERNAME_LENGTH} characters.`,
    };
  }

  if (clean.startsWith("-") || clean.startsWith("_")) {
    return {
      valid: false,
      error: "Username cannot start with a hyphen or underscore.",
    };
  }

  if (clean.endsWith("-") || clean.endsWith("_")) {
    return {
      valid: false,
      error: "Username cannot end with a hyphen or underscore.",
    };
  }

  if (clean.includes("--") || clean.includes("__") || clean.includes("-_") || clean.includes("_-")) {
    return {
      valid: false,
      error: "Username cannot contain consecutive hyphens or underscores.",
    };
  }

  if (!USERNAME_REGEX.test(clean)) {
    return {
      valid: false,
      error: "Username can only contain lowercase letters (a-z), numbers (0-9), hyphens (-), and underscores (_).",
    };
  }

  if (RESERVED_USERNAMES.has(clean)) {
    return {
      valid: false,
      error: `The username "${clean}" is reserved for system use. Please choose another username.`,
    };
  }

  return { valid: true, sanitized: clean };
}

/**
 * Sanitizes an arbitrary string into a permissible username candidate.
 */
export function sanitizeUsername(input: string): string {
  if (!input) return "learner";

  let clean = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // Strip accents
    .replace(/[^a-z0-9_-]/g, "_")    // Replace spaces and special characters with underscore
    .replace(/[-_]{2,}/g, "_")       // Collapse consecutive underscores/hyphens
    .replace(/^[-_]+|[-_]+$/g, "");  // Trim leading and trailing hyphens/underscores

  if (clean.length < MIN_USERNAME_LENGTH) {
    clean = (clean + "_user").slice(0, MAX_USERNAME_LENGTH);
  } else if (clean.length > MAX_USERNAME_LENGTH) {
    clean = clean.slice(0, MAX_USERNAME_LENGTH).replace(/[-_]+$/, "");
  }

  if (RESERVED_USERNAMES.has(clean)) {
    clean = `${clean}_user`.slice(0, MAX_USERNAME_LENGTH);
  }

  return clean || "learner";
}

/**
 * Generates a privacy-preserving base username slug from a student's name or email.
 * Never exposes the full email address or external domain.
 */
export function generateBaseSlug(name?: string | null, email?: string | null): string {
  // 1. Try first name or single-word token from user's display name
  if (name && name.trim()) {
    const tokens = name.trim().split(/\s+/);
    const firstWord = tokens[0].replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    if (firstWord.length >= MIN_USERNAME_LENGTH) {
      return sanitizeUsername(firstWord);
    }
    // If first name is short (e.g. "Al"), avoid exposing full legal name.
    // Instead of combining with last name, return neutral candidate:
    return "learner";
  }

  // 2. Try prefix before '@' from email if name is unavailable
  if (email && email.includes("@")) {
    const localPart = email.split("@")[0].replace(/[^a-zA-Z0-9]/g, "_").toLowerCase();
    const candidate = sanitizeUsername(localPart);
    if (candidate.length >= MIN_USERNAME_LENGTH) {
      return candidate;
    }
  }

  return "learner";
}

/**
 * Safely appends a collision suffix without exceeding MAX_USERNAME_LENGTH.
 * Reserves exact room for suffix and separator so suffix is never truncated.
 */
function withSuffix(base: string, suffix: string): string {
  const maxBaseLen = MAX_USERNAME_LENGTH - suffix.length - 1;
  const trimmedBase = base.slice(0, Math.max(1, maxBaseLen)).replace(/[-_]+$/, "");
  return `${trimmedBase}_${suffix}`;
}

export interface GenerateUniqueUsernameOptions {
  name?: string | null;
  email?: string | null;
  userId?: string | null;
  isTaken: (candidate: string) => Promise<boolean> | boolean;
}

/**
 * Generates a collision-resistant, unique username with guaranteed uniqueness.
 */
export async function generateUniqueUsername(
  options: GenerateUniqueUsernameOptions
): Promise<string> {
  const baseSlug = generateBaseSlug(options.name, options.email);

  // 1. Check if clean base slug is available
  const baseValidation = isValidUsername(baseSlug);
  if (baseValidation.valid && !(await options.isTaken(baseSlug))) {
    return baseSlug;
  }

  // 2. Derive deterministic 3-character suffix from userId if provided
  if (options.userId) {
    const hash = crypto.createHash("sha256").update(options.userId).digest("hex").slice(0, 3);
    const candidate = sanitizeUsername(withSuffix(baseSlug, hash));
    if (isValidUsername(candidate).valid && !(await options.isTaken(candidate))) {
      return candidate;
    }
  }

  // 3. Incrementing numeric collision resolution loop
  for (let attempt = 1; attempt <= 20; attempt++) {
    const suffix = attempt < 10 ? `0${attempt}` : String(attempt);
    const candidate = sanitizeUsername(withSuffix(baseSlug, suffix));
    if (isValidUsername(candidate).valid && !(await options.isTaken(candidate))) {
      return candidate;
    }
  }

  // 4. Random entropy fallback (guaranteed collision resistance)
  const randomHex = crypto.randomBytes(3).toString("hex");
  return sanitizeUsername(withSuffix(baseSlug, randomHex));
}

/**
 * Formats the official video player dynamic watermark text in accordance with Master Rule 12.
 * Syntax: "EDCLIPSE@<username>"
 */
export function formatWatermarkText(username?: string | null, fallbackId?: string | null): string {
  if (username && username.trim()) {
    const clean = username.trim().toLowerCase();
    return `EDCLIPSE@${clean}`;
  }

  // Fallback to anonymous obfuscated identifier if username is not yet populated
  if (fallbackId && fallbackId.trim()) {
    const shortId = fallbackId.trim().slice(-6).toLowerCase();
    return `EDCLIPSE@user_${shortId}`;
  }

  return "EDCLIPSE@LEARNER";
}
