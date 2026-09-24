import path from "path";
import fs from "fs";
import { promises as fsPromises } from "fs";

export const ATTACHMENTS_DIR = path.join(process.cwd(), "storage", "attachments");

/**
 * Ensures the private attachments directory exists
 */
export async function ensureAttachmentsDir(): Promise<void> {
  try {
    await fsPromises.mkdir(ATTACHMENTS_DIR, { recursive: true });
  } catch (err) {
    console.error("Failed to create attachments directory:", err);
  }
}

/**
 * Sanitizes a file name to prevent path traversal or special characters
 */
export function sanitizeFilename(filename: string): string {
  // Strip path traversal attempts and backslashes/slashes
  const basename = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_");
  return basename || "attachment";
}

/**
 * Formats bytes to human-readable size
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

/**
 * Infers file type category from file extension or mime type
 */
export function detectFileType(filenameOrUrl: string, mimeType?: string): string {
  const ext = path.extname(filenameOrUrl).toLowerCase().replace(".", "");
  if (["pdf"].includes(ext) || mimeType?.includes("pdf")) return "pdf";
  if (["txt", "log", "text"].includes(ext) || mimeType?.includes("text/plain")) return "txt";
  if (["md", "markdown"].includes(ext) || mimeType?.includes("markdown")) return "markdown";
  if (["doc", "docx", "odt", "rtf"].includes(ext) || mimeType?.includes("word")) return "doc";
  if (["js", "ts", "jsx", "tsx", "py", "sh", "bash", "html", "css", "json", "c", "cpp", "java", "sql", "yml", "yaml"].includes(ext)) return "code";
  if (["zip", "tar", "gz", "7z", "rar"].includes(ext) || mimeType?.includes("zip")) return "zip";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext) || mimeType?.includes("image")) return "image";
  return ext || "file";
}

/**
 * Resolves a local attachment filename safely, preventing directory traversal
 */
export function getSafeAttachmentPath(filenameOrKey: string): string | null {
  if (!filenameOrKey) return null;
  // If filename starts with "local:" or "/uploads/attachments/"
  const cleanName = filenameOrKey.replace(/^local:/, "").replace(/^\/?uploads\/attachments\//, "");
  const normalized = path.normalize(cleanName);
  const fullPath = path.resolve(ATTACHMENTS_DIR, normalized);
  const storageRoot = path.resolve(ATTACHMENTS_DIR);

  // Security check: Must reside within ATTACHMENTS_DIR
  if (!fullPath.startsWith(storageRoot)) {
    console.error("Path traversal detected:", filenameOrKey);
    return null;
  }

  return fullPath;
}
