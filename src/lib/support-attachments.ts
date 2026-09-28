import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { prisma } from "@/lib/db";

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

// Safe local fallback directory using os.tmpdir() - avoids read-only filesystem ENOENT on Vercel
export const LOCAL_FALLBACK_STORAGE_DIR = path.join(os.tmpdir(), "edclipse-support-attachments");

/**
 * Resolves Bunny Storage configuration from canonical environment variables.
 * Bunny Storage (file/image CDN) is strictly distinct from Bunny Stream (video library).
 * Canonical env keys:
 * - BUNNY_STORAGE_ZONE_NAME
 * - BUNNY_STORAGE_API_KEY
 * - BUNNY_STORAGE_REGION_HOSTNAME (optional, defaults to storage.bunnycdn.com)
 */
export function getBunnyStorageConfig() {
  const zoneName = (
    process.env.BUNNY_STORAGE_ZONE_NAME ||
    process.env.BUNNY_STORAGE_ZONE ||
    ""
  ).trim();

  const apiKey = (
    process.env.BUNNY_STORAGE_API_KEY ||
    process.env.BUNNY_STORAGE_ACCESS_KEY ||
    process.env.BUNNY_STORAGE_PASSWORD ||
    ""
  ).trim();

  // Canonical region hostname (e.g. "ny.storage.bunnycdn.com" or "storage.bunnycdn.com")
  let host = (process.env.BUNNY_STORAGE_REGION_HOSTNAME || "").trim();

  if (!host) {
    const region = (process.env.BUNNY_STORAGE_REGION || "").toLowerCase().trim();
    // Falkenstein is default; regional endpoints use {region}.storage.bunnycdn.com
    host =
      region && region !== "de" && region !== "falkenstein"
        ? `${region}.storage.bunnycdn.com`
        : "storage.bunnycdn.com";
  } else {
    // Sanitize any leading protocol or trailing slashes
    host = host.replace(/^https?:\/\//i, "").replace(/\/+$/, "").trim();
  }

  const isConfigured = Boolean(zoneName && apiKey);

  return {
    isConfigured,
    zoneName,
    apiKey,
    host,
  };
}

/**
 * Validates file buffer magic bytes for JPEG, PNG, and WEBP.
 */
export function validateImageMagicBytes(buffer: Buffer): {
  isValid: boolean;
  detectedMime: string;
} {
  if (!buffer || buffer.length < 12) {
    return { isValid: false, detectedMime: "" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { isValid: true, detectedMime: "image/jpeg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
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
    return { isValid: true, detectedMime: "image/png" };
  }

  // WEBP: RIFF (bytes 0-3) and WEBP (bytes 8-11)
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
    return { isValid: true, detectedMime: "image/webp" };
  }

  return { isValid: false, detectedMime: "" };
}

/**
 * Uploads a buffer directly to Bunny Storage zone.
 */
async function uploadBufferToBunnyStorage(
  buffer: Buffer,
  filename: string
): Promise<string> {
  const { zoneName, apiKey, host } = getBunnyStorageConfig();
  const url = `https://${host}/${zoneName}/support/${filename}`;

  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        AccessKey: apiKey,
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(buffer),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(
        `[Bunny Storage Upload Failure] HTTP ${res.status} for host: ${host}, zone: ${zoneName}, file: ${filename}, response: ${errText}`
      );
      const error = new Error(`Bunny Storage upload failed with status ${res.status}: ${errText}`);
      (error as any).status = res.status;
      (error as any).code = "BUNNY_STORAGE_ERROR";
      throw error;
    }

    return `bunny://support/${filename}`;
  } catch (err: any) {
    if (!err.code) {
      console.error(`[Bunny Storage Network Error] Endpoint https://${host}/${zoneName}/support/${filename}:`, err?.message);
      err.code = "BUNNY_NETWORK_ERROR";
    }
    throw err;
  }
}

/**
 * Downloads an attachment buffer from Bunny Storage or local disk fallback.
 */
export async function downloadSupportAttachmentBuffer(
  storagePath: string
): Promise<Buffer | null> {
  if (!storagePath) return null;

  if (storagePath.startsWith("bunny://")) {
    const { isConfigured, zoneName, apiKey, host } = getBunnyStorageConfig();
    if (!isConfigured) {
      console.error("[Bunny Storage] Credentials missing while attempting to retrieve attachment");
      return null;
    }

    const relativePath = storagePath.replace("bunny://", "");
    const url = `https://${host}/${zoneName}/${relativePath}`;

    const res = await fetch(url, {
      method: "GET",
      headers: {
        AccessKey: apiKey,
      },
    });

    if (!res.ok) {
      console.error(`[Bunny Storage Download Error] HTTP ${res.status} for ${url}`);
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  // Local disk fallback
  if (fs.existsSync(storagePath)) {
    return fs.promises.readFile(storagePath);
  }

  // Check if file exists in the safe fallback directory by filename
  const filename = path.basename(storagePath);
  const fallbackPath = path.join(LOCAL_FALLBACK_STORAGE_DIR, filename);
  if (fs.existsSync(fallbackPath)) {
    return fs.promises.readFile(fallbackPath);
  }

  return null;
}

/**
 * Deletes an attachment from Bunny Storage or local disk.
 */
export async function deleteSupportAttachmentFile(storagePath: string): Promise<boolean> {
  if (!storagePath) return true;

  if (storagePath.startsWith("bunny://")) {
    const { isConfigured, zoneName, apiKey, host } = getBunnyStorageConfig();
    if (!isConfigured) return false;

    const relativePath = storagePath.replace("bunny://", "");
    const url = `https://${host}/${zoneName}/${relativePath}`;

    try {
      const res = await fetch(url, {
        method: "DELETE",
        headers: {
          AccessKey: apiKey,
        },
      });
      return res.ok || res.status === 404;
    } catch (err) {
      console.warn(`[Bunny Storage Delete Warning] Failed for ${url}:`, err);
      return false;
    }
  }

  // Local disk delete
  try {
    if (fs.existsSync(storagePath)) {
      await fs.promises.unlink(storagePath);
      return true;
    }
    const filename = path.basename(storagePath);
    const fallbackPath = path.join(LOCAL_FALLBACK_STORAGE_DIR, filename);
    if (fs.existsSync(fallbackPath)) {
      await fs.promises.unlink(fallbackPath);
      return true;
    }
  } catch (unlinkErr) {
    console.warn(`[Local Storage Delete Warning] Failed for ${storagePath}:`, unlinkErr);
  }

  return false;
}

/**
 * Saves a validated image buffer to Bunny Storage if configured, or local os.tmpdir() fallback.
 */
export async function saveSupportAttachmentFile(
  buffer: Buffer,
  originalFilename: string,
  detectedMime: string
): Promise<{ filename: string; storagePath: string; isBunny: boolean }> {
  const ext =
    detectedMime === "image/jpeg"
      ? ".jpg"
      : detectedMime === "image/png"
      ? ".png"
      : ".webp";

  const randomHash = crypto.randomBytes(16).toString("hex");
  const filename = `supp_${Date.now()}_${randomHash}${ext}`;

  const bunnyConfig = getBunnyStorageConfig();
  if (bunnyConfig.isConfigured) {
    const storagePath = await uploadBufferToBunnyStorage(buffer, filename);
    return { filename, storagePath, isBunny: true };
  }

  // In production, reject silently falling back to ephemeral serverless container storage
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
    const error = new Error("Bunny Storage is not configured. BUNNY_STORAGE_ZONE_NAME and BUNNY_STORAGE_API_KEY are required in production.");
    (error as any).code = "STORAGE_CONFIG_MISSING";
    throw error;
  }

  // Local development fallback to safe writable os.tmpdir() directory
  if (!fs.existsSync(LOCAL_FALLBACK_STORAGE_DIR)) {
    fs.mkdirSync(LOCAL_FALLBACK_STORAGE_DIR, { recursive: true });
  }
  const storagePath = path.join(LOCAL_FALLBACK_STORAGE_DIR, filename);
  await fs.promises.writeFile(storagePath, buffer);

  return { filename, storagePath, isBunny: false };
}

/**
 * Schedules or cancels 5-hour attachment purge on ticket status change.
 * - When resolved or closed: purgeAfter = resolvedAt + 5 hours.
 * - When reopened: purgeAfter = null.
 */
export async function syncTicketAttachmentsPurgeSchedule(
  conversationId: string,
  newStatus: string,
  resolvedAt?: Date | null
): Promise<void> {
  const isResolvedOrClosed = newStatus === "RESOLVED" || newStatus === "CLOSED";

  if (isResolvedOrClosed) {
    const baseTime = resolvedAt || new Date();
    const purgeAfter = new Date(baseTime.getTime() + 5 * 60 * 60 * 1000); // 5 hours later

    await prisma.supportAttachment.updateMany({
      where: {
        conversationId,
        isPurged: false,
      },
      data: {
        purgeAfter,
      },
    });
  } else {
    // Ticket reopened: cancel scheduled purge
    await prisma.supportAttachment.updateMany({
      where: {
        conversationId,
        isPurged: false,
      },
      data: {
        purgeAfter: null,
      },
    });
  }
}

/**
 * Idempotently executes attachment purge for any tickets whose purgeAfter is in the past.
 * Deletes binary from Bunny Storage / local disk and marks attachment as purged.
 */
export async function executeExpiredAttachmentsPurge(): Promise<{
  purgedCount: number;
  errors: string[];
}> {
  const now = new Date();
  const errors: string[] = [];

  const expiredAttachments = await prisma.supportAttachment.findMany({
    where: {
      isPurged: false,
      purgeAfter: {
        lte: now,
      },
    },
    take: 100, // Batch limit
  });

  let purgedCount = 0;

  for (const att of expiredAttachments) {
    try {
      if (att.storagePath) {
        await deleteSupportAttachmentFile(att.storagePath);
      }

      // Mark database record as purged (audit tombstone)
      await prisma.supportAttachment.update({
        where: { id: att.id },
        data: {
          isPurged: true,
          purgedAt: new Date(),
          storagePath: "", // Clear absolute path
        },
      });

      purgedCount++;
    } catch (err: any) {
      console.error(`[Purge Error] Failed to purge attachment ${att.id}:`, err);
      errors.push(`Attachment ${att.id}: ${err.message}`);
    }
  }

  return { purgedCount, errors };
}
