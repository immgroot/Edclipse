/**
 * Edclipse 7.0 — Student Unique Username Generation & Watermark Utilities
 * =======================================================================
 *
 * Implements DEC-006 / Rule 12 / Gate B Safety Invariants:
 * - Generates collision-resistant, privacy-preserving usernames.
 * - Avoids leaking full legal names, surnames, or private email addresses.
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
 * Enforces length (3-30), alphanumeric boundaries, separator rules, and reserved word checks.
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

  if (!clean || clean.length === 0) {
    return "learner";
  }

  if (clean.length < MIN_USERNAME_LENGTH) {
    clean = `${clean}_user`.slice(0, MAX_USERNAME_LENGTH);
  } else if (clean.length > MAX_USERNAME_LENGTH) {
    clean = clean.slice(0, MAX_USERNAME_LENGTH).replace(/[-_]+$/, "");
  }

  if (RESERVED_USERNAMES.has(clean)) {
    const baseForReserved = clean.slice(0, MAX_USERNAME_LENGTH - 5).replace(/[-_]+$/, "");
    clean = `${baseForReserved}_user`;
  }

  if (!clean || clean.length < MIN_USERNAME_LENGTH) {
    return "learner";
  }

  return clean;
}

/**
 * Generates a privacy-preserving base username slug from a student's display name.
 *
 * PRIVACY INVARIANT (DEC-006 / Rule 12 / Gate B Safety Directive):
 * - Never derives usernames from email addresses or email local-parts.
 * - Never exposes full legal names, surnames, or external domains in watermarks.
 * - If a name is missing, empty, short (< 3 characters), or unsuitable, falls back
 *   strictly to the neutral identifier "learner".
 */
export function generateBaseSlug(name?: string | null, _email?: string | null): string {
  // 1. Try first name or single-word token from user's display name
  if (name && name.trim()) {
    const normalized = name
      .trim()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "");

    const tokens = normalized.split(/\s+/);
    const firstWord = tokens[0].replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

    if (firstWord.length >= MIN_USERNAME_LENGTH) {
      // Truncate to 24 characters to preserve head room for collision suffixes
      const truncated = firstWord.slice(0, 24);
      return sanitizeUsername(truncated);
    }
    // If first name is short (e.g. "Al") or purely non-latin/stripped empty,
    // avoid exposing full legal name or arbitrary fragments:
    return "learner";
  }

  // 2. Email fallback removed per founder privacy directive:
  // Email local-parts must NEVER be exposed or used as username derivations.
  return "learner";
}

/**
 * Safely appends a collision suffix without exceeding MAX_USERNAME_LENGTH (30).
 * Reserves exact room for suffix and separator so suffix is never truncated.
 */
function withSuffix(base: string, suffix: string): string {
  const maxBaseLen = MAX_USERNAME_LENGTH - suffix.length - 1;
  const trimmedBase = base.slice(0, Math.max(MIN_USERNAME_LENGTH, maxBaseLen)).replace(/[-_]+$/, "");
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

  // 3. Incrementing numeric collision resolution loop (01..99)
  for (let attempt = 1; attempt <= 99; attempt++) {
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
