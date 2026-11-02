import fs from "fs";
import path from "path";
import crypto from "crypto";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — SECURE RECEIPT STORAGE SERVICE
 * ============================================================================
 *
 * Security Requirements:
 * 1. File size limit: 5 MB max.
 * 2. Magic bytes content verification (never trust client Content-Type).
 * 3. Supported types: JPEG, PNG, WEBP, PDF.
 * 4. Stored in private volume (storage/receipts), NEVER in public web-root.
 * 5. Randomized non-guessable storage identifiers (UUIDv4).
 * 6. Path traversal protection.
 * 7. Safe headers preventing executable/script execution.
 */

export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_RECEIPT_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export type AllowedReceiptMime = typeof ALLOWED_RECEIPT_MIMES[number];

/**
 * Resolves the absolute directory path for private receipt storage.
 * Prioritizes persistent Docker volume mount (/app/storage/receipts) if present.
 */
export function getReceiptStorageDir(): string {
  const envStorage = process.env.STORAGE_PATH;
  if (envStorage) {
    const dir = path.join(envStorage, "receipts");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  // Check for Docker mounted storage
  if (fs.existsSync("/app/storage")) {
    const dir = "/app/storage/receipts";
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  // Local development fallback
  const localDir = path.join(process.cwd(), "storage", "receipts");
  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(localDir, { recursive: true });
  }
  return localDir;
}

/**
 * Validates file buffer magic bytes for JPEG, PNG, WEBP, and PDF.
 */
export function validateReceiptMagicBytes(buffer: Buffer): {
  isValid: boolean;
  detectedMime: AllowedReceiptMime | null;
  detectedExt: string;
} {
  if (!buffer || buffer.length < 12) {
    return { isValid: false, detectedMime: null, detectedExt: "" };
  }

  // 1. JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { isValid: true, detectedMime: "image/jpeg", detectedExt: ".jpg" };
  }

  // 2. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { isValid: true, detectedMime: "image/png", detectedExt: ".png" };
  }

  // 3. WEBP: RIFF (bytes 0-3) and WEBP (bytes 8-11)
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { isValid: true, detectedMime: "image/webp", detectedExt: ".webp" };
  }

  // 4. PDF: %PDF- (bytes 0-4: 0x25, 0x50, 0x44, 0x46, 0x2D)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { isValid: true, detectedMime: "application/pdf", detectedExt: ".pdf" };
  }

  return { isValid: false, detectedMime: null, detectedExt: "" };
}

export interface SaveReceiptResult {
  receiptKey: string;
  originalFilename: string;
  mimeType: AllowedReceiptMime;
  sizeBytes: number;
  fileHashSha256: string;
}

/**
 * Saves a validated receipt buffer to private storage with a random UUID.
 */
export async function saveReceiptBuffer(params: {
  buffer: Buffer;
  originalFilename?: string;
  orderNumber: string;
}): Promise<SaveReceiptResult> {
  const { buffer, originalFilename = "receipt", orderNumber } = params;

  if (buffer.length > MAX_RECEIPT_SIZE_BYTES) {
    throw new Error(`FILE_TOO_LARGE: Receipt size exceeds maximum limit of 5 MB.`);
  }

  const magic = validateReceiptMagicBytes(buffer);
  if (!magic.isValid || !magic.detectedMime) {
    throw new Error(
      `INVALID_FILE_TYPE: File content does not match allowed types (JPEG, PNG, WEBP, PDF).`
    );
  }

  const fileId = crypto.randomUUID();
  const receiptKey = `${fileId}${magic.detectedExt}`;
  const storageDir = getReceiptStorageDir();
  const absolutePath = path.join(storageDir, path.basename(receiptKey)); // nosemgrep

  // Compute SHA-256 for duplicate receipt detection
  const fileHashSha256 = crypto.createHash("sha256").update(buffer).digest("hex");

  await fs.promises.writeFile(absolutePath, buffer);

  return {
    receiptKey,
    originalFilename: path.basename(originalFilename),
    mimeType: magic.detectedMime,
    sizeBytes: buffer.length,
    fileHashSha256,
  };
}

/**
 * Safely reads a receipt file from private storage with path traversal defense.
 */
export async function readReceiptBuffer(receiptKey: string): Promise<{
  buffer: Buffer;
  mimeType: AllowedReceiptMime;
  sizeBytes: number;
}> {
  if (!receiptKey || receiptKey.includes("..") || path.isAbsolute(receiptKey) || !/^[a-zA-Z0-9_\-\.]+$/.test(receiptKey)) {
    throw new Error(`PATH_TRAVERSAL_DETECTED: Invalid receipt storage key.`);
  }

  const storageDir = getReceiptStorageDir();
  const resolvedPath = path.resolve(storageDir, path.basename(receiptKey)); // nosemgrep

  // Assert resolved path is within storage directory
  if (!resolvedPath.startsWith(path.resolve(storageDir))) {
    throw new Error(`PATH_TRAVERSAL_DETECTED: Access outside storage directory denied.`);
  }

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`RECEIPT_NOT_FOUND: Receipt file does not exist.`);
  }

  const buffer = await fs.promises.readFile(resolvedPath);
  const magic = validateReceiptMagicBytes(buffer);

  return {
    buffer,
    mimeType: (magic.detectedMime || "application/octet-stream") as AllowedReceiptMime,
    sizeBytes: buffer.length,
  };
}

/**
 * Generates safe HTTP response headers for serving receipts.
 */
export function getReceiptResponseHeaders(params: {
  mimeType: string;
  sizeBytes: number;
  orderNumber: string;
  ext: string;
}): HeadersInit {
  return {
    "Content-Type": params.mimeType,
    "Content-Length": params.sizeBytes.toString(),
    "Content-Disposition": `inline; filename="receipt-${params.orderNumber}${params.ext}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-cache, no-store, must-revalidate",
    "Pragma": "no-cache",
    "Expires": "0",
  };
}

/**
 * Safely unlinks an old or replaced receipt file from private storage.
 */
export async function deleteReceiptFile(receiptKey?: string | null): Promise<boolean> {
  if (!receiptKey || receiptKey.includes("..") || path.isAbsolute(receiptKey) || !/^[a-zA-Z0-9_\-\.]+$/.test(receiptKey)) {
    return false;
  }
  try {
    const storageDir = getReceiptStorageDir();
    const resolvedPath = path.resolve(storageDir, path.basename(receiptKey)); // nosemgrep
    if (!resolvedPath.startsWith(path.resolve(storageDir))) {
      return false;
    }
    if (fs.existsSync(resolvedPath)) {
      await fs.promises.unlink(resolvedPath);
      return true;
    }
  } catch {
    // Non-fatal if file already deleted
  }
  return false;
}
