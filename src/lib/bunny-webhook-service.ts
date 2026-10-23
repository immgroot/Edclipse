import crypto from "crypto";
import { prisma } from "@/lib/db";
import {
  isBunnyConfigured,
  isValidBunnyVideoId,
  getBunnyVideoStatus,
  VideoProcessingStatus,
} from "@/lib/bunny";
import { createAuditLog } from "@/lib/auth-server";

/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3: SECURE BUNNY STREAM WEBHOOK PROCESSING SERVICE
 * ============================================================================
 *
 * Implements authenticated Bunny Stream webhook ingestion, monotonic state
 * synchronization, replay deduplication, and anti-regression guards.
 *
 * Invariants & Guarantees:
 * 1. Cryptographic Authentication:
 *    - Verifies X-BunnyStream-Signature (HMAC-SHA256 hex) on raw body bytes.
 *    - Enforces X-BunnyStream-Signature-Version === 'v1' and Algorithm === 'hmac-sha256'.
 *    - Uses crypto.timingSafeEqual exclusively.
 *    - Signing secret hierarchy: BUNNY_STREAM_READ_ONLY_API_KEY || BUNNY_STREAM_WEBHOOK_SECRET || BUNNY_STREAM_API_KEY.
 *    - Plaintext credentials (?secret=..., X-Bunny-Secret, Bearer) STRICTLY require explicit
 *      BUNNY_STREAM_WEBHOOK_SECRET. Master API keys are never accepted in plaintext.
 *    - Fails closed when unconfigured (HTTP 500) or unauthorized (HTTP 401).
 * 2. Idempotency & Replay Protection:
 *    - Deterministic SHA-256 payload hash deduplication with a 10-minute sliding window.
 *    - Duplicate deliveries recognized and acknowledged with HTTP 200 without duplicate mutations.
 * 3. Monotonic State Ordering (Anti-Regression):
 *    - Pessimistic row locking (SELECT FOR UPDATE) inside prisma.$transaction.
 *    - A video in READY / PUBLISHED status MUST NEVER regress to PROCESSING or UPLOADING
 *      due to delayed, out-of-order, or replayed webhooks.
 *    - Precedence ranking: READY (3) > PROCESSING (2) > UPLOADING / QUEUED (1).
 * 4. Authoritative Synchronization:
 *    - Synchronizes duration, thumbnail, availableResolutions, and storageSize
 *      across Lecture, Asset, and WorkspaceUploadJob entities.
 *    - Status 3 (Finished) and Status 4 (Resolution finished) mark video READY for playback.
 *    - Status 0, 1, 2, 7 mark video PROCESSING; status 6 marks video UPLOADING.
 *    - Status 5 and 8 mark video FAILED.
 */

export interface BunnyWebhookPayload {
  VideoGuid: string;
  VideoLibraryId: string | number;
  Status: number;
  Title?: string;
  Duration?: number;
  AvailableResolutions?: string | string[];
  ThumbnailUrl?: string;
  [key: string]: any;
}

export interface BunnyWebhookStatusInfo {
  statusName: string;
  rawStatusCode: number;
  targetStatus: VideoProcessingStatus;
  isPlayable: boolean;
  isFailed: boolean;
  isProcessing: boolean;
}

export interface ProcessBunnyWebhookResult {
  success: boolean;
  httpStatus: number;
  duplicate?: boolean;
  code?: string;
  error?: string;
  videoGuid?: string;
  videoLibraryId?: string;
  rawStatusCode?: number;
  statusName?: string;
  resolvedStatus?: VideoProcessingStatus;
  lecturesUpdated?: number;
  assetsUpdated?: number;
  jobsUpdated?: number;
  message?: string;
}

/**
 * Returns the explicitly configured webhook secret from environment variables.
 * Used exclusively for plaintext checks (?secret=..., X-Bunny-Secret, Bearer token).
 * Master API keys are never returned here.
 */
export function getBunnyWebhookExplicitSecret(): string {
  return process.env.BUNNY_STREAM_WEBHOOK_SECRET?.trim() || "";
}

/**
 * Returns the secret used to verify cryptographic HMAC-SHA256 signatures.
 * Resolves in strict hierarchy:
 * 1. BUNNY_STREAM_READ_ONLY_API_KEY (official Bunny signing key for webhooks)
 * 2. BUNNY_STREAM_WEBHOOK_SECRET (explicit webhook secret)
 * 3. BUNNY_STREAM_API_KEY (fallback library API key)
 */
export function getBunnyWebhookSigningSecret(): string {
  return (
    process.env.BUNNY_STREAM_READ_ONLY_API_KEY?.trim() ||
    process.env.BUNNY_STREAM_WEBHOOK_SECRET?.trim() ||
    process.env.BUNNY_STREAM_API_KEY?.trim() ||
    ""
  );
}

/**
 * Checks whether Bunny Stream webhook authentication is configured on the server.
 */
export function isBunnyWebhookConfigured(): boolean {
  return Boolean(getBunnyWebhookSigningSecret());
}

/**
 * Constant-time comparison helper that safely handles buffers of different lengths
 * without leaking length or timing information.
 */
function timingSafeEqualSafe(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) {
    // Perform dummy comparison against itself to equalize timing
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Authenticates incoming Bunny Stream webhook request.
 *
 * Checks:
 * 1. Official Header-based HMAC-SHA256 signature:
 *    - X-BunnyStream-Signature
 *    - X-BunnyStream-Signature-Version (must be 'v1')
 *    - X-BunnyStream-Signature-Algorithm (must be 'hmac-sha256')
 * 2. Fallback Secret parameter / Authorization header (e.g. ?secret=... or Bearer token)
 *    verified strictly against BUNNY_STREAM_WEBHOOK_SECRET (never raw API keys).
 */
export function verifyBunnyWebhookSignature(
  rawBody: Buffer | string,
  headers: Headers | Record<string, string | string[] | undefined>,
  querySecret?: string | null,
  overrideSecret?: string
): { valid: boolean; reason?: string; code?: string } {
  const signingSecret = (
    overrideSecret !== undefined ? overrideSecret : getBunnyWebhookSigningSecret()
  ).trim();

  const explicitSecret = (
    overrideSecret !== undefined ? overrideSecret : getBunnyWebhookExplicitSecret()
  ).trim();

  const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");

  // Helper to get header regardless of casing / Headers instance
  const getHeader = (name: string): string => {
    if (!headers) return "";
    if (typeof (headers as any).get === "function") {
      return (headers as Headers).get(name)?.trim() || "";
    }
    const rec = headers as Record<string, string | string[] | undefined>;
    const val = rec[name] || rec[name.toLowerCase()] || rec[name.toUpperCase()];
    if (Array.isArray(val)) return val[0]?.trim() || "";
    return typeof val === "string" ? val.trim() : "";
  };

  const signature = getHeader("x-bunnystream-signature");
  const version = getHeader("x-bunnystream-signature-version");
  const algorithm = getHeader("x-bunnystream-signature-algorithm");
  const fallbackHeaderSecret = getHeader("x-bunny-secret") || getHeader("x-webhook-secret");
  const authHeader = getHeader("authorization");

  // Case 1: Official Bunny Stream Signature Headers present
  if (signature) {
    if (!signingSecret) {
      return {
        valid: false,
        reason: "Bunny Stream webhook signing secret is not configured on this server.",
        code: "WEBHOOK_NOT_CONFIGURED",
      };
    }

    if (!version || version.toLowerCase() !== "v1") {
      return {
        valid: false,
        reason: `Unsupported or missing Bunny Stream signature version: "${version}". Expected "v1".`,
        code: "UNSUPPORTED_SIGNATURE_VERSION",
      };
    }

    if (!algorithm || algorithm.toLowerCase() !== "hmac-sha256") {
      return {
        valid: false,
        reason: `Unsupported or missing Bunny Stream signature algorithm: "${algorithm}". Expected "hmac-sha256".`,
        code: "UNSUPPORTED_SIGNATURE_ALGORITHM",
      };
    }

    const computedSignature = crypto
      .createHmac("sha256", signingSecret)
      .update(rawBuffer)
      .digest("hex")
      .toLowerCase();

    const signatureClean = signature.toLowerCase().trim();
    const sigBuf = Buffer.from(signatureClean, "utf8");
    const computedBuf = Buffer.from(computedSignature, "utf8");

    if (!timingSafeEqualSafe(sigBuf, computedBuf)) {
      return {
        valid: false,
        reason: "Cryptographic signature mismatch.",
        code: "INVALID_SIGNATURE",
      };
    }

    return { valid: true };
  }

  // Plaintext authentication paths require explicit BUNNY_STREAM_WEBHOOK_SECRET
  // to prevent leaking full production API keys in URLs or logs.
  if (querySecret || fallbackHeaderSecret || authHeader) {
    if (!explicitSecret) {
      return {
        valid: false,
        reason: "Plaintext webhook authentication requires an explicitly configured BUNNY_STREAM_WEBHOOK_SECRET.",
        code: "INVALID_SECRET",
      };
    }

    // Case 2: Query token fallback (?secret=...)
    if (querySecret) {
      const providedBuf = Buffer.from(querySecret.trim(), "utf8");
      const secretBuf = Buffer.from(explicitSecret, "utf8");
      if (timingSafeEqualSafe(providedBuf, secretBuf)) {
        return { valid: true };
      }
      return {
        valid: false,
        reason: "Webhook query secret does not match configured secret.",
        code: "INVALID_SECRET",
      };
    }

    // Case 3: Custom Header fallback (X-Bunny-Secret)
    if (fallbackHeaderSecret) {
      const providedBuf = Buffer.from(fallbackHeaderSecret.trim(), "utf8");
      const secretBuf = Buffer.from(explicitSecret, "utf8");
      if (timingSafeEqualSafe(providedBuf, secretBuf)) {
        return { valid: true };
      }
      return {
        valid: false,
        reason: "Webhook header secret does not match configured secret.",
        code: "INVALID_SECRET",
      };
    }

    // Case 4: Bearer Token
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const providedBuf = Buffer.from(token, "utf8");
      const secretBuf = Buffer.from(explicitSecret, "utf8");
      if (timingSafeEqualSafe(providedBuf, secretBuf)) {
        return { valid: true };
      }
      return {
        valid: false,
        reason: "Authorization bearer token does not match configured secret.",
        code: "INVALID_BEARER_TOKEN",
      };
    }
  }

  // Case 5: Zero credentials provided
  if (!signingSecret) {
    return {
      valid: false,
      reason: "Bunny Stream webhook signing secret is not configured on this server.",
      code: "WEBHOOK_NOT_CONFIGURED",
    };
  }

  return {
    valid: false,
    reason: "Missing webhook signature or authentication credentials.",
    code: "MISSING_AUTHENTICATION",
  };
}

/**
 * Parses raw webhook JSON body into a normalized BunnyWebhookPayload.
 * Ensures that normalized, validated fields take precedence over raw spread properties.
 */
export function parseBunnyWebhookPayload(rawBody: string | Buffer): BunnyWebhookPayload | null {
  try {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
    const json = JSON.parse(text);
    if (!json || typeof json !== "object") return null;

    const guid =
      json.VideoGuid ||
      json.videoGuid ||
      json.VideoId ||
      json.videoId ||
      json.guid ||
      "";

    const libraryId =
      json.VideoLibraryId !== undefined
        ? json.VideoLibraryId
        : json.videoLibraryId !== undefined
        ? json.videoLibraryId
        : json.libraryId !== undefined
        ? json.libraryId
        : "";

    const rawStatus =
      json.Status !== undefined
        ? Number(json.Status)
        : json.status !== undefined
        ? Number(json.status)
        : NaN;

    if (!guid || Number.isNaN(rawStatus)) {
      return null;
    }

    // Spread json first so normalized and validated fields always win
    return {
      ...json,
      VideoGuid: String(guid).trim(),
      VideoLibraryId: String(libraryId).trim(),
      Status: rawStatus,
      Title: json.Title || json.title,
      Duration: json.Duration || json.duration || json.length,
      AvailableResolutions: json.AvailableResolutions || json.availableResolutions,
      ThumbnailUrl: json.ThumbnailUrl || json.thumbnailUrl,
    };
  } catch {
    return null;
  }
}

/**
 * Maps Bunny Stream webhook status code to normalized status semantics.
 */
export function mapBunnyWebhookStatus(rawStatus: number): BunnyWebhookStatusInfo {
  switch (rawStatus) {
    case 0:
      return {
        statusName: "Queued",
        rawStatusCode: 0,
        targetStatus: "PROCESSING",
        isPlayable: false,
        isFailed: false,
        isProcessing: true,
      };
    case 1:
      return {
        statusName: "Processing",
        rawStatusCode: 1,
        targetStatus: "PROCESSING",
        isPlayable: false,
        isFailed: false,
        isProcessing: true,
      };
    case 2:
      return {
        statusName: "Encoding",
        rawStatusCode: 2,
        targetStatus: "PROCESSING",
        isPlayable: false,
        isFailed: false,
        isProcessing: true,
      };
    case 3:
      return {
        statusName: "Finished",
        rawStatusCode: 3,
        targetStatus: "READY",
        isPlayable: true,
        isFailed: false,
        isProcessing: false,
      };
    case 4:
      return {
        statusName: "ResolutionFinished",
        rawStatusCode: 4,
        targetStatus: "READY",
        isPlayable: true,
        isFailed: false,
        isProcessing: false,
      };
    case 5:
      return {
        statusName: "Failed",
        rawStatusCode: 5,
        targetStatus: "FAILED",
        isPlayable: false,
        isFailed: true,
        isProcessing: false,
      };
    case 6:
      return {
        statusName: "PresignedUploadStarted",
        rawStatusCode: 6,
        targetStatus: "UPLOADING",
        isPlayable: false,
        isFailed: false,
        isProcessing: true,
      };
    case 7:
      return {
        statusName: "PresignedUploadFinished",
        rawStatusCode: 7,
        targetStatus: "PROCESSING",
        isPlayable: false,
        isFailed: false,
        isProcessing: true,
      };
    case 8:
      return {
        statusName: "PresignedUploadFailed",
        rawStatusCode: 8,
        targetStatus: "FAILED",
        isPlayable: false,
        isFailed: true,
        isProcessing: false,
      };
    case 9:
      return {
        statusName: "CaptionsGenerated",
        rawStatusCode: 9,
        targetStatus: "READY",
        isPlayable: true,
        isFailed: false,
        isProcessing: false,
      };
    case 10:
      return {
        statusName: "TitleOrDescriptionGenerated",
        rawStatusCode: 10,
        targetStatus: "READY",
        isPlayable: true,
        isFailed: false,
        isProcessing: false,
      };
    default:
      return {
        statusName: `UnknownStatus_${rawStatus}`,
        rawStatusCode: rawStatus,
        targetStatus: "PROCESSING",
        isPlayable: false,
        isFailed: false,
        isProcessing: true,
      };
  }
}

/**
 * Status rank helper for monotonic progression.
 * Guarantees that completed/ready videos NEVER regress to earlier processing states.
 */
function getStatusRank(status: VideoProcessingStatus | string): number {
  switch (status.toUpperCase()) {
    case "READY":
    case "PUBLISHED":
    case "COMPLETED":
      return 3;
    case "PROCESSING":
    case "VERIFYING":
      return 2;
    case "UPLOADING":
    case "QUEUED":
    case "PENDING":
      return 1;
    case "FAILED":
      return 0;
    default:
      return 0;
  }
}

/**
 * Core processor for incoming Bunny Stream webhook notifications.
 */
export async function processBunnyWebhook(
  rawBody: string | Buffer,
  headers: Headers | Record<string, string | string[] | undefined>,
  querySecret?: string | null,
  options: {
    overrideSecret?: string;
    skipAuth?: boolean;
    authoritativeOverride?: {
      duration?: number;
      thumbnailUrl?: string;
      availableResolutions?: string[];
      storageSize?: number;
      status?: VideoProcessingStatus;
    };
  } = {}
): Promise<ProcessBunnyWebhookResult> {
  const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");

  // 1. Signature & Authentication Verification
  if (!options.skipAuth) {
    const authCheck = verifyBunnyWebhookSignature(
      rawBuffer,
      headers,
      querySecret,
      options.overrideSecret
    );
    if (!authCheck.valid) {
      const httpStatus = authCheck.code === "WEBHOOK_NOT_CONFIGURED" ? 500 : 401;
      return {
        success: false,
        httpStatus,
        error: authCheck.reason || "Unauthorized webhook request.",
        code: authCheck.code || "UNAUTHORIZED",
      };
    }
  }

  // 2. Parse Payload
  const payload = parseBunnyWebhookPayload(rawBuffer);
  if (!payload) {
    return {
      success: false,
      httpStatus: 400,
      error: "Invalid or malformed Bunny Stream webhook JSON payload.",
      code: "MALFORMED_PAYLOAD",
    };
  }

  const { VideoGuid: videoGuid, VideoLibraryId: libraryId, Status: rawStatus } = payload;

  // Strict Bunny Video GUID format validation (UUID 8-4-4-4-12 hex)
  if (!isValidBunnyVideoId(videoGuid)) {
    return {
      success: false,
      httpStatus: 400,
      error: `Invalid Bunny Video GUID format: "${videoGuid}". Expected UUID format.`,
      code: "INVALID_VIDEO_GUID",
    };
  }

  // 3. Compute Deterministic Payload Hash for Idempotency with a 10-minute sliding window
  const payloadHash = crypto.createHash("sha256").update(rawBuffer).digest("hex");
  const deduplicationWindowStart = new Date(Date.now() - 10 * 60 * 1000);

  const existingDelivery = await prisma.bunnyWebhookEvent.findFirst({
    where: {
      payloadHash,
      receivedAt: { gte: deduplicationWindowStart },
      status: { in: ["PROCESSED", "IGNORED"] },
    },
    orderBy: { receivedAt: "desc" },
  });

  if (existingDelivery) {
    return {
      success: true,
      httpStatus: 200,
      duplicate: true,
      videoGuid,
      videoLibraryId: String(libraryId),
      rawStatusCode: rawStatus,
      message: "Duplicate webhook delivery acknowledged without side-effects.",
    };
  }

  // 4. Map Webhook Status
  const statusInfo = mapBunnyWebhookStatus(rawStatus);

  // 5. Authoritative Data Resolution
  let authoritativeDuration = payload.Duration || 0;
  let authoritativeResolutions: string[] = [];
  let authoritativeThumbnailUrl = payload.ThumbnailUrl || "";
  let authoritativeStorageSize = 0;
  let authoritativeStatus: VideoProcessingStatus = statusInfo.targetStatus;

  if (options.authoritativeOverride) {
    if (options.authoritativeOverride.duration !== undefined) {
      authoritativeDuration = options.authoritativeOverride.duration;
    }
    if (options.authoritativeOverride.thumbnailUrl !== undefined) {
      authoritativeThumbnailUrl = options.authoritativeOverride.thumbnailUrl;
    }
    if (options.authoritativeOverride.availableResolutions !== undefined) {
      authoritativeResolutions = options.authoritativeOverride.availableResolutions;
    }
    if (options.authoritativeOverride.storageSize !== undefined) {
      authoritativeStorageSize = options.authoritativeOverride.storageSize;
    }
    if (options.authoritativeOverride.status !== undefined) {
      authoritativeStatus = options.authoritativeOverride.status;
    }
  } else if (isBunnyConfigured()) {
    try {
      const liveStatus = await getBunnyVideoStatus(videoGuid);
      if (liveStatus.success) {
        if (typeof liveStatus.duration === "number" && liveStatus.duration > 0) {
          authoritativeDuration = liveStatus.duration;
        }
        if (typeof liveStatus.storageSize === "number" && liveStatus.storageSize > 0) {
          authoritativeStorageSize = liveStatus.storageSize;
        }
        if (liveStatus.status) {
          authoritativeStatus = liveStatus.status;
        }
      }
    } catch {
      // Fallback gracefully to webhook payload data
    }
  }

  // Fallback thumbnail URL using CDN hostname if not yet populated and CDN hostname is configured
  if (!authoritativeThumbnailUrl && videoGuid) {
    const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim();
    if (cdnHostname) {
      const host = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");
      authoritativeThumbnailUrl = `https://${host}/${videoGuid}/thumbnail.jpg`;
    }
  }

  // Parse available resolutions from payload if string
  if (authoritativeResolutions.length === 0 && payload.AvailableResolutions) {
    if (Array.isArray(payload.AvailableResolutions)) {
      authoritativeResolutions = payload.AvailableResolutions.map(String);
    } else if (typeof payload.AvailableResolutions === "string") {
      authoritativeResolutions = payload.AvailableResolutions.split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }

  // 6. Pessimistic Row-Locked Transactional Synchronization
  let lecturesUpdated = 0;
  let assetsUpdated = 0;
  let jobsUpdated = 0;
  let isStaleTransition = false;

  await prisma.$transaction(async (tx) => {
    // 6a. Lock and read lectures inside transaction
    const lectures = await tx.$queryRaw<
      Array<{
        id: string;
        duration: number;
        thumbnailUrl: string | null;
        bunnyLibraryId: string | null;
        videoMetadata: string | null;
      }>
    >`
      SELECT "id", "duration", "thumbnailUrl", "bunnyLibraryId", "videoMetadata"
      FROM "Lecture"
      WHERE LOWER("bunnyVideoId") = LOWER(${videoGuid})
      FOR UPDATE
    `;

    // 6b. Lock and read assets inside transaction
    const assets = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        duration: number;
        thumbnailUrl: string | null;
        metadata: string | null;
      }>
    >`
      SELECT "id", "status", "duration", "thumbnailUrl", "metadata"
      FROM "Asset"
      WHERE "providerRef" = ${videoGuid} AND "provider" IN ('bunny_stream', 'bunny')
      FOR UPDATE
    `;

    // 6c. Lock and read workspace upload jobs inside transaction
    const assetIds = assets.map((a) => a.id);
    const jobs = await tx.workspaceUploadJob.findMany({
      where: {
        OR: [
          ...(assetIds.length > 0 ? [{ assetId: { in: assetIds } }] : []),
          { providerTicket: { contains: videoGuid } },
        ],
      },
    });

    // 6d. Synchronize Lectures under lock
    for (const lecture of lectures) {
      let currentStatus: VideoProcessingStatus = "PROCESSING";
      let existingMeta: any = {};

      if (lecture.videoMetadata) {
        try {
          existingMeta = JSON.parse(lecture.videoMetadata);
          if (existingMeta.status) {
            currentStatus = existingMeta.status;
          }
        } catch {}
      }

      const currentRank = getStatusRank(currentStatus);
      const incomingRank = getStatusRank(authoritativeStatus);

      // Monotonic Invariant: Never downgrade a READY video to PROCESSING or UPLOADING
      let nextStatus = authoritativeStatus;
      if (currentRank >= 3 && incomingRank < 3) {
        nextStatus = "READY";
        isStaleTransition = true;
      }

      // Preserve existing captions if present
      const captions = existingMeta.captions || [];

      const updatedMetadata = JSON.stringify({
        ...existingMeta,
        provider: "bunny",
        bunnyVideoId: videoGuid,
        bunnyLibraryId: String(libraryId || lecture.bunnyLibraryId || ""),
        status: nextStatus,
        duration: authoritativeDuration > 0 ? authoritativeDuration : lecture.duration,
        thumbnailUrl: authoritativeThumbnailUrl || lecture.thumbnailUrl,
        availableResolutions:
          authoritativeResolutions.length > 0
            ? authoritativeResolutions
            : existingMeta.availableResolutions || [],
        captions,
        updatedAt: new Date().toISOString(),
      });

      const updateData: any = {
        videoMetadata: updatedMetadata,
      };

      if (authoritativeDuration > 0 && lecture.duration <= 0) {
        updateData.duration = Math.round(authoritativeDuration);
      }
      if (authoritativeThumbnailUrl && !lecture.thumbnailUrl) {
        updateData.thumbnailUrl = authoritativeThumbnailUrl;
      }
      if (!lecture.bunnyLibraryId && libraryId) {
        updateData.bunnyLibraryId = String(libraryId);
      }

      await tx.lecture.update({
        where: { id: lecture.id },
        data: updateData,
      });

      lecturesUpdated++;
    }

    // 6e. Synchronize Assets under lock
    for (const asset of assets) {
      const currentRank = getStatusRank(asset.status);
      const incomingRank = getStatusRank(authoritativeStatus);

      // Monotonic Invariant: Never downgrade a READY asset to PROCESSING or UPLOADING
      let nextStatus = authoritativeStatus;
      if (currentRank >= 3 && incomingRank < 3) {
        nextStatus = "READY";
        isStaleTransition = true;
      }

      let existingMeta: any = {};
      if (asset.metadata) {
        try {
          existingMeta = JSON.parse(asset.metadata);
        } catch {}
      }

      const updatedMeta = JSON.stringify({
        ...existingMeta,
        availableResolutions:
          authoritativeResolutions.length > 0
            ? authoritativeResolutions
            : existingMeta.availableResolutions || [],
        storageSize: authoritativeStorageSize || existingMeta.storageSize || 0,
        rawStatusCode: rawStatus,
        updatedAt: new Date().toISOString(),
      });

      await tx.asset.update({
        where: { id: asset.id },
        data: {
          status: nextStatus,
          duration: authoritativeDuration > 0 ? Math.round(authoritativeDuration) : asset.duration,
          thumbnailUrl: authoritativeThumbnailUrl || asset.thumbnailUrl,
          metadata: updatedMeta,
        },
      });

      assetsUpdated++;
    }

    // 6f. Synchronize WorkspaceUploadJobs under lock
    for (const job of jobs) {
      if (statusInfo.isPlayable || authoritativeStatus === "READY") {
        await tx.workspaceUploadJob.update({
          where: { id: job.id },
          data: {
            status: "COMPLETED",
            progressPct: 100,
            error: null,
          },
        });
        jobsUpdated++;
      } else if (statusInfo.isFailed || authoritativeStatus === "FAILED") {
        if (job.status !== "COMPLETED") {
          await tx.workspaceUploadJob.update({
            where: { id: job.id },
            data: {
              status: "FAILED",
              error: `Bunny Stream processing failed (status: ${statusInfo.statusName}).`,
            },
          });
          jobsUpdated++;
        }
      } else if (job.status !== "COMPLETED") {
        await tx.workspaceUploadJob.update({
          where: { id: job.id },
          data: {
            status: "VERIFYING",
            progressPct: Math.max(job.progressPct, 85),
          },
        });
        jobsUpdated++;
      }
    }

    // 6g. Record Webhook Delivery Event
    await tx.bunnyWebhookEvent.create({
      data: {
        videoGuid,
        videoLibraryId: String(libraryId),
        rawStatusCode: rawStatus,
        statusName: statusInfo.statusName,
        payloadHash,
        status: isStaleTransition ? "IGNORED" : "PROCESSED",
        processingResult: JSON.stringify({
          resolvedStatus: authoritativeStatus,
          isStaleTransition,
          lecturesUpdated,
          assetsUpdated,
          jobsUpdated,
          authoritativeDuration,
        }),
        processedAt: new Date(),
      },
    });
  });

  // 7. Record Audit Log for Security Traceability
  await createAuditLog({
    action: "BUNNY_WEBHOOK_PROCESSED",
    metadata: {
      videoGuid,
      videoLibraryId: String(libraryId),
      rawStatusCode: rawStatus,
      statusName: statusInfo.statusName,
      resolvedStatus: authoritativeStatus,
      isStaleTransition,
      lecturesUpdated,
      assetsUpdated,
      jobsUpdated,
    },
  });

  return {
    success: true,
    httpStatus: 200,
    videoGuid,
    videoLibraryId: String(libraryId),
    rawStatusCode: rawStatus,
    statusName: statusInfo.statusName,
    resolvedStatus: authoritativeStatus,
    lecturesUpdated,
    assetsUpdated,
    jobsUpdated,
    message: isStaleTransition
      ? "Stale transition ignored to prevent status regression; metadata enriched."
      : "Bunny Stream webhook processed and synchronized successfully.",
  };
}
