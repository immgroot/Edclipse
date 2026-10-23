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
 *    - The plaintext ?secret=... query credential strictly requires explicit BUNNY_STREAM_WEBHOOK_SECRET.
 *      Unsupported custom headers (X-Bunny-Secret, Authorization: Bearer) are not accepted.
 *      Master and read-only API keys are strictly rejected as plaintext query parameters.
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
  recordedFailureOnReady?: boolean;
  message?: string;
}

/**
 * Returns the explicitly configured webhook secret from environment variables.
 * Used exclusively for plaintext query checks (?secret=...).
 * Master and read-only API keys are never returned here.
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
 * Official Provider Contract:
 * - X-BunnyStream-Signature: hex-encoded HMAC-SHA256 signature calculated over raw body bytes
 * - X-BunnyStream-Signature-Version: must be "v1"
 * - X-BunnyStream-Signature-Algorithm: must be "hmac-sha256"
 * - Signing Key: Video Library Read-Only API Key (BUNNY_STREAM_READ_ONLY_API_KEY)
 *
 * Zero-Plaintext Security Invariant:
 * - Plaintext query parameters (?secret=...) and arbitrary custom headers (X-Bunny-Secret,
 *   Authorization: Bearer) are strictly prohibited and ignored.
 * - Every request MUST contain valid cryptographic HMAC-SHA256 headers or it fails closed (HTTP 401).
 */
export function verifyBunnyWebhookSignature(
  rawBody: Buffer | string,
  headers: Headers | Record<string, string | string[] | undefined>,
  overrideSecretOrQuerySecret?: string | null,
  fallbackSecretParam?: string
): { valid: boolean; reason?: string; code?: string } {
  // Support both 3-param (rawBody, headers, overrideSecret) and legacy 4-param calls (rawBody, headers, null, overrideSecret)
  let resolvedOverride: string | undefined = undefined;
  if (typeof overrideSecretOrQuerySecret === "string") {
    resolvedOverride = overrideSecretOrQuerySecret;
  } else if (typeof fallbackSecretParam === "string") {
    resolvedOverride = fallbackSecretParam;
  }

  const rawSecret =
    resolvedOverride !== undefined ? resolvedOverride : getBunnyWebhookSigningSecret();
  const signingSecret = (rawSecret || "").trim();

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

  if (!signingSecret) {
    return {
      valid: false,
      reason: "Bunny Stream webhook signing secret is not configured on this server.",
      code: "WEBHOOK_NOT_CONFIGURED",
    };
  }

  // Strict Invariant: Official HMAC-SHA256 signature headers are mandatory.
  // Plaintext query parameters (?secret=...) and custom fallback headers are strictly rejected.
  if (!signature) {
    return {
      valid: false,
      reason:
        "Missing official Bunny Stream webhook signature headers (X-BunnyStream-Signature). Plaintext query secret authentication is disabled.",
      code: "MISSING_AUTHENTICATION",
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

    if (!guid || String(libraryId).trim() === "" || Number.isNaN(rawStatus)) {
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
 * Merges existing and incoming available resolutions under transaction lock.
 * Prevents a stale concurrent delivery snapshot from overwriting newer resolutions.
 * Standard resolutions are sorted descending: 2160p, 1440p, 1080p, 720p, 480p, 360p, 240p.
 */
export function mergeResolutions(
  existing: string[] = [],
  incoming: string[] = [],
  isAuthoritative = false
): string[] {
  const set = new Set<string>();
  if (isAuthoritative && incoming.length > 0) {
    for (const r of incoming) {
      if (r && typeof r === "string") set.add(r.trim());
    }
  } else {
    for (const r of existing) {
      if (r && typeof r === "string") set.add(r.trim());
    }
    for (const r of incoming) {
      if (r && typeof r === "string") set.add(r.trim());
    }
  }
  const order = ["2160p", "1440p", "1080p", "720p", "480p", "360p", "240p"];
  return Array.from(set).sort((a, b) => {
    const idxA = order.indexOf(a);
    const idxB = order.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });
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

export interface ProcessBunnyWebhookOptions {
  overrideSecret?: string;
  skipAuth?: boolean;
  expectedLibraryId?: string;
  skipLibraryCheck?: boolean;
  authoritativeOverride?: {
    duration?: number;
    thumbnailUrl?: string;
    availableResolutions?: string[];
    storageSize?: number;
    status?: VideoProcessingStatus;
  };
}

/**
 * Core processor for incoming Bunny Stream webhook notifications.
 */
export async function processBunnyWebhook(
  rawBody: string | Buffer,
  headers: Headers | Record<string, string | string[] | undefined>,
  optionsOrQuerySecret?: ProcessBunnyWebhookOptions | string | null,
  legacyOptions?: ProcessBunnyWebhookOptions
): Promise<ProcessBunnyWebhookResult> {
  const options: ProcessBunnyWebhookOptions =
    typeof optionsOrQuerySecret === "object" && optionsOrQuerySecret !== null
      ? optionsOrQuerySecret
      : legacyOptions || {};

  const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");

  // 1. Signature & Authentication Verification (Strict HMAC-SHA256 only)
  if (!options.skipAuth) {
    const authCheck = verifyBunnyWebhookSignature(
      rawBuffer,
      headers,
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

  // Cross-Library Isolation Guard:
  // Reject webhook events targeting a library other than the configured Bunny Stream library.
  if (!options.skipLibraryCheck) {
    const configuredLibraryId = (
      options.expectedLibraryId !== undefined
        ? options.expectedLibraryId
        : process.env.BUNNY_STREAM_LIBRARY_ID?.trim()
    ) || "";

    if (configuredLibraryId && String(libraryId).trim() !== configuredLibraryId) {
      return {
        success: false,
        httpStatus: 403,
        error: `Webhook VideoLibraryId "${libraryId}" does not match configured library ID "${configuredLibraryId}".`,
        code: "LIBRARY_MISMATCH",
      };
    }
  }

  // 3. Fast-path pre-check for duplicate delivery using payload hash
  // Note: Status 4 (ResolutionFinished) signifies an individual resolution completion.
  // Bunny can send multiple Status 4 webhooks as distinct resolutions finish transcoding (e.g. 360p, 720p, 1080p).
  // Because the webhook payload body ({ VideoLibraryId, VideoGuid, Status: 4 }) can be identical across resolutions,
  // we do NOT short-circuit Status 4 via payload hash, ensuring live status queries refresh new resolutions.
  const isResolutionFinishedEvent = rawStatus === 4;
  const payloadHash = crypto.createHash("sha256").update(rawBuffer).digest("hex");
  const deduplicationWindowStart = new Date(Date.now() - 10 * 60 * 1000);

  if (!isResolutionFinishedEvent) {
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
        if (Array.isArray(liveStatus.availableResolutions) && liveStatus.availableResolutions.length > 0) {
          authoritativeResolutions = liveStatus.availableResolutions;
        }
        if (liveStatus.thumbnailUrl) {
          authoritativeThumbnailUrl = liveStatus.thumbnailUrl;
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

  // 6. Pessimistic Row-Locked & Advisory-Locked Transactional Synchronization
  let lecturesUpdated = 0;
  let assetsUpdated = 0;
  let jobsUpdated = 0;
  let isStaleTransition = false;
  let recordedFailureOnReady = false;
  let isDuplicateInTx = false;

  await prisma.$transaction(async (tx) => {
    // 6a. Concurrency Protection: Transaction-level PostgreSQL Advisory Lock
    // Serializes concurrent webhook deliveries for the exact same videoGuid
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${videoGuid}))`;

    // 6b. In-transaction deduplication check
    if (!isResolutionFinishedEvent) {
      const inTxExistingDelivery = await tx.bunnyWebhookEvent.findFirst({
        where: {
          payloadHash,
          receivedAt: { gte: deduplicationWindowStart },
          status: { in: ["PROCESSED", "IGNORED"] },
        },
        orderBy: { receivedAt: "desc" },
      });

      if (inTxExistingDelivery) {
        isDuplicateInTx = true;
        return;
      }
    }

    // 6c. Lock and read lectures inside transaction with library constraint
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
        AND ("bunnyLibraryId" IS NULL OR "bunnyLibraryId" = ${String(libraryId)})
      FOR UPDATE
    `;

    // 6d. Lock and read assets inside transaction with library constraint
    const assets = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        duration: number;
        thumbnailUrl: string | null;
        metadata: string | null;
        providerLibraryId: string | null;
      }>
    >`
      SELECT "id", "status", "duration", "thumbnailUrl", "metadata", "providerLibraryId"
      FROM "Asset"
      WHERE "providerRef" = ${videoGuid}
        AND "provider" IN ('bunny_stream', 'bunny')
        AND ("providerLibraryId" IS NULL OR "providerLibraryId" = ${String(libraryId)})
      FOR UPDATE
    `;

    // 6e. Lock and read workspace upload jobs inside transaction
    const assetIds = assets.map((a) => a.id);
    const jobs = await tx.workspaceUploadJob.findMany({
      where: {
        OR: [
          ...(assetIds.length > 0 ? [{ assetId: { in: assetIds } }] : []),
          { providerTicket: { contains: videoGuid } },
        ],
      },
    });

    // 6e-2. Status 4 (ResolutionFinished) Comprehensive No-Change Check:
    // Compares all prospective lecture, asset, and workspaceUploadJob updates before writing.
    // Skips redundant writes and audit logging when a repeated delivery makes zero state changes,
    // while still applying identical payloads when any field (resolution, job status, duration, thumbnail, storage) changes.
    const isAuthoritativeList = Boolean(options.authoritativeOverride?.availableResolutions);

    if (isResolutionFinishedEvent && (lectures.length > 0 || assets.length > 0 || jobs.length > 0)) {
      const hasJobChanges = jobs.some((job) => {
        if (statusInfo.isPlayable || authoritativeStatus === "READY") {
          return job.status !== "COMPLETED" || job.progressPct !== 100;
        }
        if (statusInfo.isFailed || authoritativeStatus === "FAILED") {
          return job.status !== "FAILED";
        }
        return job.status !== "VERIFYING" || job.progressPct < Math.max(job.progressPct, 85);
      });

      const hasLectureChanges = lectures.some((lec) => {
        let meta: any = {};
        try {
          meta = JSON.parse(lec.videoMetadata || "{}");
        } catch {}
        const currentStatus = meta.status || "PROCESSING";
        const currentRank = getStatusRank(currentStatus);
        const incomingRank = getStatusRank(authoritativeStatus);
        const nextStatus = currentRank >= 3 && incomingRank < 3 ? "READY" : authoritativeStatus;

        if (meta.status !== nextStatus) return true;
        if ((statusInfo.isFailed || authoritativeStatus === "FAILED") && currentRank >= 3) return true;
        if (
          authoritativeDuration > 0 &&
          (lec.duration <= 0 || meta.duration !== authoritativeDuration)
        ) {
          return true;
        }
        if (
          authoritativeThumbnailUrl &&
          (!lec.thumbnailUrl || meta.thumbnailUrl !== authoritativeThumbnailUrl)
        ) {
          return true;
        }
        if (!lec.bunnyLibraryId && libraryId) return true;

        const existingRes: string[] = Array.isArray(meta.availableResolutions) ? meta.availableResolutions : [];
        const mergedRes = mergeResolutions(existingRes, authoritativeResolutions, isAuthoritativeList);
        if (mergedRes.length !== existingRes.length || mergedRes.some((r, i) => r !== existingRes[i])) {
          return true;
        }
        return false;
      });

      const hasAssetChanges = assets.some((ass) => {
        let meta: any = {};
        try {
          meta = JSON.parse(ass.metadata || "{}");
        } catch {}
        const currentRank = getStatusRank(ass.status);
        const incomingRank = getStatusRank(authoritativeStatus);
        const nextStatus = currentRank >= 3 && incomingRank < 3 ? "READY" : authoritativeStatus;

        if (ass.status !== nextStatus) return true;
        if ((statusInfo.isFailed || authoritativeStatus === "FAILED") && currentRank >= 3) return true;
        if (authoritativeDuration > 0 && ass.duration !== Math.round(authoritativeDuration)) return true;
        if (authoritativeThumbnailUrl && ass.thumbnailUrl !== authoritativeThumbnailUrl) return true;
        if (!ass.providerLibraryId && libraryId) return true;
        if (authoritativeStorageSize > 0 && meta.storageSize !== authoritativeStorageSize) return true;

        const existingRes: string[] = Array.isArray(meta.availableResolutions) ? meta.availableResolutions : [];
        const mergedRes = mergeResolutions(existingRes, authoritativeResolutions, isAuthoritativeList);
        if (mergedRes.length !== existingRes.length || mergedRes.some((r, i) => r !== existingRes[i])) {
          return true;
        }
        return false;
      });

      const hasAnyChanges = hasJobChanges || hasLectureChanges || hasAssetChanges;

      if (!hasAnyChanges) {
        isDuplicateInTx = true;
        return;
      }
    }

    // 6f. Synchronize Lectures under lock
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
      let lectureFailureOnReady = false;

      if (currentRank >= 3 && incomingRank < 3) {
        nextStatus = "READY";
        if (statusInfo.isFailed || authoritativeStatus === "FAILED") {
          lectureFailureOnReady = true;
          recordedFailureOnReady = true;
        } else {
          isStaleTransition = true;
        }
      }

      // Preserve existing captions if present
      const captions = existingMeta.captions || [];

      const isAuthoritativeList =
        Boolean(options.authoritativeOverride?.availableResolutions);
      const existingResolutions: string[] = Array.isArray(existingMeta.availableResolutions)
        ? existingMeta.availableResolutions
        : [];
      const mergedResolutions = mergeResolutions(
        existingResolutions,
        authoritativeResolutions,
        isAuthoritativeList
      );

      const updatedMetadata = JSON.stringify({
        ...existingMeta,
        provider: "bunny",
        bunnyVideoId: videoGuid,
        bunnyLibraryId: String(libraryId || lecture.bunnyLibraryId || ""),
        status: nextStatus,
        duration: authoritativeDuration > 0 ? authoritativeDuration : lecture.duration,
        thumbnailUrl: authoritativeThumbnailUrl || lecture.thumbnailUrl,
        availableResolutions: mergedResolutions,
        captions,
        ...(lectureFailureOnReady
          ? {
              lastFailureEvent: {
                rawStatusCode: rawStatus,
                statusName: statusInfo.statusName,
                receivedAt: new Date().toISOString(),
                payloadHash,
              },
            }
          : {}),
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

    // 6g. Synchronize Assets under lock
    for (const asset of assets) {
      const currentRank = getStatusRank(asset.status);
      const incomingRank = getStatusRank(authoritativeStatus);

      // Monotonic Invariant: Never downgrade a READY asset to PROCESSING or UPLOADING
      let nextStatus = authoritativeStatus;
      let assetFailureOnReady = false;

      if (currentRank >= 3 && incomingRank < 3) {
        nextStatus = "READY";
        if (statusInfo.isFailed || authoritativeStatus === "FAILED") {
          assetFailureOnReady = true;
          recordedFailureOnReady = true;
        } else {
          isStaleTransition = true;
        }
      }

      let existingMeta: any = {};
      if (asset.metadata) {
        try {
          existingMeta = JSON.parse(asset.metadata);
        } catch {}
      }

      const isAuthoritativeList =
        Boolean(options.authoritativeOverride?.availableResolutions);
      const existingAssetResolutions: string[] = Array.isArray(existingMeta.availableResolutions)
        ? existingMeta.availableResolutions
        : [];
      const mergedAssetResolutions = mergeResolutions(
        existingAssetResolutions,
        authoritativeResolutions,
        isAuthoritativeList
      );

      const updatedMeta = JSON.stringify({
        ...existingMeta,
        availableResolutions: mergedAssetResolutions,
        storageSize: authoritativeStorageSize || existingMeta.storageSize || 0,
        rawStatusCode: rawStatus,
        ...(assetFailureOnReady
          ? {
              lastFailureEvent: {
                rawStatusCode: rawStatus,
                statusName: statusInfo.statusName,
                receivedAt: new Date().toISOString(),
                payloadHash,
              },
            }
          : {}),
        updatedAt: new Date().toISOString(),
      });

      const assetUpdateData: any = {
        status: nextStatus,
        duration: authoritativeDuration > 0 ? Math.round(authoritativeDuration) : asset.duration,
        thumbnailUrl: authoritativeThumbnailUrl || asset.thumbnailUrl,
        metadata: updatedMeta,
      };
      if (!asset.providerLibraryId && libraryId) {
        assetUpdateData.providerLibraryId = String(libraryId);
      }

      await tx.asset.update({
        where: { id: asset.id },
        data: assetUpdateData,
      });

      assetsUpdated++;
    }

    // 6h. Synchronize WorkspaceUploadJobs under lock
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

    // 6i. Record Webhook Delivery Event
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
          recordedFailureOnReady,
          lecturesUpdated,
          assetsUpdated,
          jobsUpdated,
          authoritativeDuration,
        }),
        processedAt: new Date(),
      },
    });
  });

  // Handle in-transaction deduplication exit
  if (isDuplicateInTx) {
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

  // 7. Record Security Audit Log
  if (recordedFailureOnReady) {
    await createAuditLog({
      action: "BUNNY_STREAM_FAILURE_ON_READY_VIDEO",
      metadata: {
        videoGuid,
        videoLibraryId: String(libraryId),
        rawStatusCode: rawStatus,
        statusName: statusInfo.statusName,
        message:
          "Late failure webhook received for a video currently in READY status. Preserved READY status for student playback and recorded failure event in metadata.",
        payloadHash,
        lecturesUpdated,
        assetsUpdated,
      },
    });
  }

  await createAuditLog({
    action: "BUNNY_WEBHOOK_PROCESSED",
    metadata: {
      videoGuid,
      videoLibraryId: String(libraryId),
      rawStatusCode: rawStatus,
      statusName: statusInfo.statusName,
      resolvedStatus: authoritativeStatus,
      isStaleTransition,
      recordedFailureOnReady,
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
    recordedFailureOnReady,
    message: recordedFailureOnReady
      ? "Failure notification received for READY video: recorded in metadata and preserved READY status."
      : isStaleTransition
      ? "Stale transition ignored to prevent status regression; metadata enriched."
      : "Bunny Stream webhook processed and synchronized successfully.",
  };
}
