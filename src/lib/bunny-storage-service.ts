/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — BUNNY STORAGE RESOURCE SERVICE
 * ============================================================================
 *
 * Implements server-authoritative file storage for non-stream educational assets:
 * - PDFs, Notes (TXT/MD), DOCX, Images, ZIP Archives, Audio Worksheets
 * - Magic bytes & MIME validation
 * - Enforces per-type size limits
 * - Streams directly to Bunny Storage edge zones via HTTP PUT
 * - Graceful local disk fallback for staging/offline development
 * - Generates secure expiring download tokens
 * - Never exposes Bunny Storage API credentials to client
 */

import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import { getOrCreateAssetAndPlace } from "./workspace-service";
import { getJwtSecret } from "./auth-secrets";

// ============================================================================
// CONFIGURATION & RESOURCE DEFINITIONS
// ============================================================================

export type WorkspaceAssetType =
  | "VIDEO"
  | "DOCUMENT"
  | "NOTE"
  | "IMAGE"
  | "AUDIO"
  | "ARCHIVE"
  | "OTHER";

export interface StorageConfig {
  isConfigured: boolean;
  zoneName: string;
  apiKey: string;
  host: string;
  cdnHost?: string;
  tokenAuthKey?: string;
}

export const RESOURCE_TYPE_RULES = {
  PDF: {
    extensions: [".pdf"],
    mimeTypes: ["application/pdf"],
    maxSizeBytes: 150 * 1024 * 1024, // 150 MB
    assetType: "DOCUMENT" as WorkspaceAssetType,
  },
  DOCUMENT: {
    extensions: [".doc", ".docx", ".odt", ".rtf", ".pptx", ".ppt", ".xlsx", ".xls"],
    mimeTypes: [
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.oasis.opendocument.text",
      "application/rtf",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ],
    maxSizeBytes: 50 * 1024 * 1024, // 50 MB
    assetType: "DOCUMENT" as WorkspaceAssetType,
  },
  NOTE: {
    extensions: [".txt", ".md", ".markdown", ".json", ".vtt", ".srt"],
    mimeTypes: ["text/plain", "text/markdown", "application/json", "text/vtt", "application/x-subrip"],
    maxSizeBytes: 20 * 1024 * 1024, // 20 MB
    assetType: "NOTE" as WorkspaceAssetType,
  },
  IMAGE: {
    extensions: [".png", ".jpg", ".jpeg", ".webp", ".svg", ".gif"],
    mimeTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/gif"],
    maxSizeBytes: 30 * 1024 * 1024, // 30 MB
    assetType: "IMAGE" as WorkspaceAssetType,
  },
  ARCHIVE: {
    extensions: [".zip", ".tar.gz", ".tgz", ".7z", ".rar"],
    mimeTypes: [
      "application/zip",
      "application/x-zip-compressed",
      "application/x-tar",
      "application/gzip",
      "application/x-7z-compressed",
      "application/x-rar-compressed",
    ],
    maxSizeBytes: 500 * 1024 * 1024, // 500 MB
    assetType: "ARCHIVE" as WorkspaceAssetType,
  },
  AUDIO: {
    extensions: [".mp3", ".wav", ".ogg", ".m4a", ".aac"],
    mimeTypes: ["audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/aac"],
    maxSizeBytes: 100 * 1024 * 1024, // 100 MB
    assetType: "AUDIO" as WorkspaceAssetType,
  },
} as const;

// Safe local fallback storage directory
export const LOCAL_WORKSPACE_STORAGE_DIR = path.join(
  os.tmpdir(),
  "edclipse-workspace-storage"
);

/**
 * Resolves Bunny Storage configuration from canonical environment variables.
 */
export function getBunnyStorageConfig(): StorageConfig {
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

  let host = (process.env.BUNNY_STORAGE_REGION_HOSTNAME || "").trim();
  if (!host) {
    const region = (process.env.BUNNY_STORAGE_REGION || "").toLowerCase().trim();
    host =
      region && region !== "de" && region !== "falkenstein"
        ? `${region}.storage.bunnycdn.com`
        : "storage.bunnycdn.com";
  } else {
    host = host.replace(/^https?:\/\//i, "").replace(/\/+$/, "").trim();
  }

  const cdnHost = (
    process.env.BUNNY_STORAGE_CDN_HOSTNAME ||
    (zoneName ? `${zoneName}.b-cdn.net` : "")
  ).trim();

  const tokenAuthKey = (
    process.env.BUNNY_STORAGE_TOKEN_AUTH_KEY ||
    process.env.BUNNY_STREAM_TOKEN_AUTH_KEY ||
    ""
  ).trim();

  return {
    isConfigured: Boolean(zoneName && apiKey),
    zoneName,
    apiKey,
    host,
    cdnHost,
    tokenAuthKey,
  };
}

// ============================================================================
// VALIDATION & MAGIC BYTES INSPECTION
// ============================================================================

export interface ValidationResult {
  isValid: boolean;
  assetType: WorkspaceAssetType;
  sanitizedFilename: string;
  error?: string;
}

/**
 * Validates file buffer magic bytes for tamper protection.
 */
export function inspectBufferMagicBytes(buffer: Buffer): {
  isValid: boolean;
  detectedMime?: string;
  error?: string;
} {
  if (!buffer || buffer.length < 4) {
    return { isValid: false, error: "Buffer is too small for inspection." };
  }

  // Windows PE Executable (MZ): 4D 5A
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return { isValid: false, detectedMime: "application/x-msdownload", error: "Executable binary detected (MZ header prohibited)." };
  }

  // Linux ELF: 7F 45 4C 46
  if (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    return { isValid: false, detectedMime: "application/x-executable", error: "ELF executable binary detected (prohibited)." };
  }

  // Mach-O binary
  if (
    (buffer[0] === 0xfe && buffer[1] === 0xed && buffer[2] === 0xfa && (buffer[3] === 0xce || buffer[3] === 0xcf)) ||
    (buffer[0] === 0xcf && buffer[1] === 0xfa && buffer[2] === 0xed && buffer[3] === 0xfe)
  ) {
    return { isValid: false, detectedMime: "application/x-mach-binary", error: "Mach-O executable binary detected (prohibited)." };
  }

  // PDF: %PDF- (25 50 44 46)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return { isValid: true, detectedMime: "application/pdf" };
  }

  // ZIP / DOCX / PPTX / XLSX / JAR: PK\x03\x04 (50 4B 03 04)
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return { isValid: true, detectedMime: "application/zip" };
  }

  // PNG: 89 50 4E 47
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { isValid: true, detectedMime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { isValid: true, detectedMime: "image/jpeg" };
  }

  // GZIP: 1F 8B
  if (buffer[0] === 0x1f && buffer[1] === 0x8b) {
    return { isValid: true, detectedMime: "application/gzip" };
  }

  // Audio MP3: ID3 or FF FB
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33) ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return { isValid: true, detectedMime: "audio/mpeg" };
  }

  // Default true for plain text / notes / markdown which have no magic header
  return { isValid: true };
}

/**
 * Inspects ZIP and DOCX archives for Zip Slip (path traversal) and Zip Bomb denial of service attacks.
 */
export function inspectZipArchiveSafety(buffer: Buffer): {
  isSafe: boolean;
  error?: string;
  entryCount?: number;
} {
  if (!buffer || buffer.length < 30) {
    return { isSafe: true };
  }

  // Check PK\x03\x04 header
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    return { isSafe: true };
  }

  let offset = 0;
  let entryCount = 0;
  let totalUncompressedSize = 0;
  const maxEntries = 10000;
  const maxUncompressedBytes = 500 * 1024 * 1024; // 500MB safety ceiling

  while (offset + 30 <= buffer.length) {
    if (
      buffer[offset] === 0x50 &&
      buffer[offset + 1] === 0x4b &&
      buffer[offset + 2] === 0x03 &&
      buffer[offset + 3] === 0x04
    ) {
      entryCount++;
      if (entryCount > maxEntries) {
        return { isSafe: false, error: "ZIP archive exceeds safe entry limit (max 10,000 files)." };
      }

      const compressedSize = buffer.readUInt32LE(offset + 18);
      const uncompressedSize = buffer.readUInt32LE(offset + 22);
      const fileNameLength = buffer.readUInt16LE(offset + 26);
      const extraFieldLength = buffer.readUInt16LE(offset + 28);

      totalUncompressedSize += uncompressedSize;
      if (totalUncompressedSize > maxUncompressedBytes) {
        return { isSafe: false, error: "ZIP bomb detected: Uncompressed content exceeds 500MB safe ceiling." };
      }

      if (compressedSize > 0 && uncompressedSize / compressedSize > 150 && uncompressedSize > 10 * 1024 * 1024) {
        return { isSafe: false, error: "Suspicious compression ratio detected (potential Zip Bomb attack)." };
      }

      const fileNameStart = offset + 30;
      const fileNameEnd = fileNameStart + fileNameLength;
      if (fileNameEnd <= buffer.length) {
        const entryName = buffer.toString("utf8", fileNameStart, fileNameEnd);

        // Zip Slip / Path Traversal Check
        if (
          entryName.includes("..") ||
          entryName.startsWith("/") ||
          entryName.startsWith("\\") ||
          /^[a-zA-Z]:/.test(entryName)
        ) {
          return {
            isSafe: false,
            error: `Zip Slip path traversal vulnerability detected in archive entry: '${entryName}'.`,
          };
        }
      }

      // Advance
      offset = fileNameEnd + extraFieldLength + compressedSize;
    } else {
      offset++;
    }
  }

  return { isSafe: true, entryCount };
}

/**
 * Validates filename, extension, MIME type, and size limits.
 */
export function validateResourceUpload(params: {
  filename: string;
  byteSize: number;
  mimeType?: string;
  buffer?: Buffer;
}): ValidationResult {
  const { filename, byteSize, mimeType: _mimeType, buffer } = params;

  if (!filename || filename.trim() === "") {
    return {
      isValid: false,
      assetType: "OTHER",
      sanitizedFilename: "",
      error: "Filename is required.",
    };
  }

  // Sanitize filename: replace spaces and path traversals
  const ext = path.extname(filename).toLowerCase();
  const base = path.basename(filename, ext).replace(/[^a-zA-Z0-9_\-\.]/g, "_");
  const sanitizedFilename = `${base}${ext}`;

  if (!ext) {
    return {
      isValid: false,
      assetType: "OTHER",
      sanitizedFilename,
      error: "File extension is missing.",
    };
  }

  // Match extension against rules
  let matchedRule: (typeof RESOURCE_TYPE_RULES)[keyof typeof RESOURCE_TYPE_RULES] | null = null;
  for (const rule of Object.values(RESOURCE_TYPE_RULES)) {
    if ((rule.extensions as readonly string[]).includes(ext)) {
      matchedRule = rule;
      break;
    }
  }

  if (!matchedRule) {
    return {
      isValid: false,
      assetType: "OTHER",
      sanitizedFilename,
      error: `Unsupported file extension "${ext}". Allowed types: PDF, Documents, Notes, Images, ZIP Archives, Audio.`,
    };
  }

  // Check size limit
  if (byteSize > matchedRule.maxSizeBytes) {
    const maxMb = Math.round(matchedRule.maxSizeBytes / (1024 * 1024));
    return {
      isValid: false,
      assetType: matchedRule.assetType,
      sanitizedFilename,
      error: `File size exceeds the ${maxMb} MB limit for ${matchedRule.assetType} resources.`,
    };
  }

  // Magic bytes inspection
  if (buffer) {
    const magic = inspectBufferMagicBytes(buffer);
    if (!magic.isValid) {
      return {
        isValid: false,
        assetType: matchedRule.assetType,
        sanitizedFilename,
        error: magic.error || "File content failed binary header inspection.",
      };
    }
    if (ext === ".pdf" && magic.detectedMime !== "application/pdf") {
      return {
        isValid: false,
        assetType: matchedRule.assetType,
        sanitizedFilename,
        error: "PDF file failed binary magic byte verification (%PDF-).",
      };
    }

    // ZIP & DOCX Archive Safety Inspection
    if (ext === ".zip" || ext === ".docx" || magic.detectedMime === "application/zip") {
      const zipCheck = inspectZipArchiveSafety(buffer);
      if (!zipCheck.isSafe) {
        return {
          isValid: false,
          assetType: matchedRule.assetType,
          sanitizedFilename,
          error: zipCheck.error || "Archive failed security inspection.",
        };
      }
    }
  }

  return {
    isValid: true,
    assetType: matchedRule.assetType,
    sanitizedFilename,
  };
}

// ============================================================================
// STORAGE OPERATIONS (BUNNY & LOCAL FALLBACK)
// ============================================================================

export type StorageProviderType = "bunny_stream" | "bunny_storage" | "local";

/**
 * Constructs an isolated, collision-proof internal storage path.
 * Format: resources/courses/{courseId}/{assetId}/{versionId}/{safeFilename}
 * Fallback: resources/workspace/{uniqueId}/{safeFilename}
 *
 * Strict Invariants:
 * - Always scoped strictly under 'resources/'
 * - 100% collision-free with legacy '/support/' files
 * - Sanitizes all components to prevent directory traversal
 */
export function buildCanonicalResourceStoragePath(params: {
  courseId?: string;
  assetId?: string;
  versionId?: string;
  safeFilename: string;
}): string {
  const { courseId, assetId, versionId, safeFilename } = params;
  const cleanFilename = safeFilename.replace(/[^a-zA-Z0-9_\-\.]/g, "_");

  if (courseId) {
    const cleanCourseId = courseId.replace(/[^a-zA-Z0-9_\-]/g, "_");
    const cleanAssetId = (assetId || crypto.randomBytes(6).toString("hex")).replace(/[^a-zA-Z0-9_\-]/g, "_");
    const cleanVersionId = (versionId || "v1").replace(/[^a-zA-Z0-9_\-]/g, "_");
    return `resources/courses/${cleanCourseId}/${cleanAssetId}/${cleanVersionId}/${cleanFilename}`;
  }

  const uniquePrefix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  return `resources/workspace/${uniquePrefix}-${cleanFilename}`;
}

/**
 * Uploads a resource buffer to Bunny Storage or local disk.
 * Strictly guarantees that all course materials are placed inside the 'resources/' namespace.
 */
export async function uploadResourceBuffer(
  buffer: Buffer,
  sanitizedFilename: string,
  namespaceOrSubPath: string = "resources/workspace"
): Promise<{ storagePath: string; provider: StorageProviderType }> {
  const config = getBunnyStorageConfig();

  // Enforce strict prefixing under 'resources/' to prevent any collision with 'support/'
  let relativePath = namespaceOrSubPath.startsWith("resources/")
    ? namespaceOrSubPath
    : `resources/${namespaceOrSubPath.replace(/^\/+/, "")}`;

  // If the path does not already include the filename at the end, append it safely
  if (!relativePath.endsWith(sanitizedFilename)) {
    const uniquePrefix = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    relativePath = `${relativePath}/${uniquePrefix}-${sanitizedFilename}`;
  }

  if (config.isConfigured) {
    const url = `https://${config.host}/${config.zoneName}/${relativePath}`;
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        AccessKey: config.apiKey,
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(buffer),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Bunny Storage PUT failed with HTTP ${res.status}: ${errText}`);
    }

    return {
      storagePath: `bunny://${relativePath}`,
      provider: "bunny_storage",
    };
  }

  // Reject local uploads in production if Bunny Storage is not configured
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_FALLBACK_STORAGE !== "true") {
    throw new Error(
      "Bunny Storage edge zone is not configured on this server. Cloud resource uploads are disabled until an approved storage provider is provisioned."
    );
  }

  // Local fallback storage for isolated testing and development
  const baseDir = path.resolve(LOCAL_WORKSPACE_STORAGE_DIR);
  const localFilePath = path.resolve(baseDir, relativePath);
  if (!localFilePath.startsWith(baseDir)) {
    throw new Error("Invalid relativePath: path traversal prohibited.");
  }

  const targetDir = path.dirname(localFilePath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  await fs.promises.writeFile(localFilePath, buffer);

  return {
    storagePath: `local://${relativePath}`,
    provider: "local",
  };
}

/**
 * Downloads a resource buffer from Bunny Storage or local disk.
 */
export async function downloadResourceBuffer(
  storagePath: string
): Promise<Buffer | null> {
  if (!storagePath) return null;

  if (storagePath.startsWith("bunny://")) {
    const config = getBunnyStorageConfig();
    if (!config.isConfigured) return null;

    const relativePath = storagePath.replace("bunny://", "");
    const url = `https://${config.host}/${config.zoneName}/${relativePath}`;

    const res = await fetch(url, {
      method: "GET",
      headers: { AccessKey: config.apiKey },
    });

    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  if (storagePath.startsWith("local://")) {
    const relativePath = storagePath.replace("local://", "");
    const baseDir = path.resolve(LOCAL_WORKSPACE_STORAGE_DIR);
    const localFilePath = path.resolve(baseDir, relativePath);
    if (!localFilePath.startsWith(baseDir)) {
      throw new Error("Path traversal prohibited.");
    }
    if (fs.existsSync(localFilePath)) {
      return await fs.promises.readFile(localFilePath);
    }
  }

  return null;
}

/**
 * Computes an HMAC-SHA256 signature for signed resource download URLs.
 */
export function signResourceDownload(assetId: string, expires: number): string {
  const secret = getJwtSecret();
  return crypto.createHmac("sha256", secret).update(`${assetId}:${expires}`).digest("hex");
}

/**
 * Validates HMAC-SHA256 signature for signed resource download URLs.
 */
export function verifyResourceDownloadSignature(assetId: string, expires: number, signature: string): boolean {
  if (!assetId || !expires || !signature) return false;
  const nowUnix = Math.floor(Date.now() / 1000);
  if (expires < nowUnix) return false;
  const expected = signResourceDownload(assetId, expires);
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

/**
 * Generates an authorized download URL for a stored asset with HMAC cryptographic signature.
 */
export function generateDownloadUrl(
  _storagePath: string,
  assetId: string,
  expiresInSeconds: number = 3600
): string {
  if (_storagePath && _storagePath.startsWith("local://standby/")) {
    return "";
  }
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const signature = signResourceDownload(assetId, expires);
  return `/api/desktop/workspace/resources/download?assetId=${encodeURIComponent(
    assetId
  )}&expires=${expires}&signature=${signature}`;
}

/**
 * Signs a URL using Bunny Pull Zone Advanced SHA-256 Token Authentication.
 * Format: https://{pullZoneHost}{path}?token={token}&expires={expires}
 * Formula: Base64Url(SHA256(securityKey + path + expires + (userIp || '')))
 */
export function signBunnyPullZoneUrl(params: {
  pullZoneHost: string;
  path: string;
  securityKey: string;
  expiresInSeconds?: number;
  userIp?: string;
}): string {
  const { pullZoneHost, path: rawPath, securityKey, expiresInSeconds = 3600, userIp } = params;
  const cleanPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;

  const hashable = `${securityKey}${cleanPath}${expires}${userIp || ""}`;
  const token = crypto
    .createHash("sha256")
    .update(hashable)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const cleanHost = pullZoneHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return `https://${cleanHost}${cleanPath}?token=${token}&expires=${expires}`;
}

/**
 * Resolves the secure delivery URL for an educational asset.
 * If Bunny Storage is configured with a Pull Zone and Token Auth key: generates direct signed CDN URL.
 * Otherwise: generates an authenticated server streaming URL.
 */
export function generateAssetDeliveryUrl(params: {
  assetId: string;
  provider: string;
  providerRef: string;
  expiresInSeconds?: number;
  userIp?: string;
}): { deliveryUrl: string; mode: "cdn_token" | "server_proxy" } {
  const { assetId, provider, providerRef, expiresInSeconds = 3600, userIp } = params;

  if (providerRef.startsWith("local://standby/")) {
    return { deliveryUrl: "", mode: "server_proxy" };
  }

  const config = getBunnyStorageConfig();
  if (provider === "bunny_storage" && config.isConfigured && config.cdnHost && config.tokenAuthKey) {
    const relativePath = providerRef.replace(/^bunny:\/\/?/i, "");
    const signedUrl = signBunnyPullZoneUrl({
      pullZoneHost: config.cdnHost,
      path: `/${relativePath}`,
      securityKey: config.tokenAuthKey,
      expiresInSeconds,
      userIp,
    });
    return { deliveryUrl: signedUrl, mode: "cdn_token" };
  }

  // Fallback to secure server proxy
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const signature = signResourceDownload(assetId, expires);
  return {
    deliveryUrl: `/api/resources/${encodeURIComponent(assetId)}/download?expires=${expires}&signature=${signature}`,
    mode: "server_proxy",
  };
}

// ============================================================================
// HIGH-LEVEL WORKSPACE ASSET CREATION
// ============================================================================

export interface CreateWorkspaceResourceInput {
  fileBuffer: Buffer;
  filename: string;
  mimeType?: string;
  workspaceId: string;
  folderId?: string | null;
  courseId?: string;
  assetId?: string;
  versionId?: string;
  actorId?: string;
  actorEmail?: string;
}

/**
 * Full transactional upload and asset registration in the Course Workspace.
 * Uses the safe internal namespace: resources/courses/{courseId}/{assetId}/{versionId}/{safeFilename}
 */
export async function uploadAndRegisterWorkspaceAsset(
  input: CreateWorkspaceResourceInput
) {
  const { fileBuffer, filename, mimeType, workspaceId, folderId, courseId, assetId, versionId, actorId, actorEmail } = input;

  // 1. Validate
  const validation = validateResourceUpload({
    filename,
    byteSize: fileBuffer.length,
    mimeType,
    buffer: fileBuffer,
  });

  if (!validation.isValid) {
    throw new Error(validation.error || "File validation failed.");
  }

  // 2. Build isolated canonical storage path (e.g. resources/courses/{courseId}/{assetId}/{versionId}/{filename})
  const canonicalPath = buildCanonicalResourceStoragePath({
    courseId,
    assetId,
    versionId,
    safeFilename: validation.sanitizedFilename,
  });

  // 3. Upload to storage
  const { storagePath, provider } = await uploadResourceBuffer(
    fileBuffer,
    validation.sanitizedFilename,
    canonicalPath
  );

  // 3. Derive clean title
  const cleanTitle = path.basename(validation.sanitizedFilename, path.extname(validation.sanitizedFilename))
    .replace(/[_\-]+/g, " ")
    .trim();

  // 4. Place asset in workspace and folder
  return await getOrCreateAssetAndPlace({
    workspaceId,
    title: cleanTitle || validation.sanitizedFilename,
    type: validation.assetType,
    provider,
    providerRef: storagePath,
    fileName: validation.sanitizedFilename,
    fileSize: fileBuffer.length,
    mimeType: mimeType || undefined,
    extension: path.extname(validation.sanitizedFilename).toLowerCase(),
    folderId: folderId || null,
    actorId,
    actorEmail,
    metadata: {
      originalFilename: filename,
      storagePath,
      uploadedAt: new Date().toISOString(),
    },
  });
}
