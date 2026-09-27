import fs from "fs";
import path from "path";
import crypto from "crypto";
import { prisma } from "@/lib/db";

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;

export const SUPPORT_STORAGE_DIR = path.join(process.cwd(), "storage", "support");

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
 * Ensures the support attachments storage directory exists.
 */
export function ensureSupportStorageDir(): string {
  if (!fs.existsSync(SUPPORT_STORAGE_DIR)) {
    fs.mkdirSync(SUPPORT_STORAGE_DIR, { recursive: true });
  }
  return SUPPORT_STORAGE_DIR;
}

/**
 * Saves a validated image buffer to private disk storage.
 */
export async function saveSupportAttachmentFile(
  buffer: Buffer,
  originalFilename: string,
  detectedMime: string
): Promise<{ filename: string; storagePath: string }> {
  ensureSupportStorageDir();

  const ext =
    detectedMime === "image/jpeg"
      ? ".jpg"
      : detectedMime === "image/png"
      ? ".png"
      : ".webp";

  const randomHash = crypto.randomBytes(16).toString("hex");
  const filename = `supp_${Date.now()}_${randomHash}${ext}`;
  const storagePath = path.join(SUPPORT_STORAGE_DIR, filename);

  await fs.promises.writeFile(storagePath, buffer);

  return { filename, storagePath };
}

/**
 * Schedules or cancels 5-hour attachment purge on ticket status change.
 * - When resolved or closed: purgeAfter = resolvedAt + 5 hours.
 * - When reopened (OPEN, WAITING_FOR_USER, WAITING_FOR_SUPPORT): purgeAfter = null.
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
 * Deletes the physical file binary from disk and marks attachment as purged.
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
      // 1. Unlink physical file if exists
      if (att.storagePath && fs.existsSync(att.storagePath)) {
        try {
          await fs.promises.unlink(att.storagePath);
        } catch (unlinkErr: any) {
          console.warn(`[Purge Warning] Failed to unlink file ${att.storagePath}:`, unlinkErr);
        }
      }

      // 2. Mark database record as purged (audit tombstone)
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
