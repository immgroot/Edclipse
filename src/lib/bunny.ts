import crypto from "crypto";

/**
 * Bunny Stream Server-Side Integration
 *
 * Rules & Invariants:
 * - Server-only execution for secrets: Never expose BUNNY_STREAM_API_KEY to browser JavaScript.
 * - Graceful unconfigured state: isBunnyConfigured() returns false if env vars missing.
 * - Zero automatic charges: No automatic AI transcription, translation, or paid add-ons.
 * - Direct upload: Generates presigned SHA-256 upload signature for client-to-Bunny upload.
 * - Verified against Official Bunny Stream API documentation.
 */

export interface BunnyConfig {
  libraryId: string;
  cdnHostname: string;
  isConfigured: boolean;
}

export type VideoProcessingStatus = "UPLOADING" | "PROCESSING" | "READY" | "FAILED";

export interface BunnyVideoMetadata {
  provider: "bunny";
  bunnyVideoId: string;
  bunnyLibraryId: string;
  status: VideoProcessingStatus;
  duration?: number;
  thumbnailUrl?: string;
  captions?: Array<{
    srclang: string;
    label: string;
    url: string;
  }>;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Checks if Bunny Stream environment variables are configured on the server.
 */
export function isBunnyConfigured(): boolean {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
  return Boolean(libraryId && apiKey);
}

/**
 * Returns safe public Bunny configuration (no secret API keys exposed).
 */
export function getBunnyPublicConfig(): BunnyConfig {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || "";
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim() || "vz-default.b-cdn.net";
  return {
    libraryId,
    cdnHostname,
    isConfigured: isBunnyConfigured(),
  };
}

/**
 * Creates a video entry in the Bunny Stream Video Library.
 * Endpoint: POST https://video.bunnycdn.com/library/{libraryId}/videos
 * Headers: AccessKey: {apiKey}, Content-Type: application/json
 * Returns: guid (Video ID)
 *
 * IMPORTANT: No automated AI transcription or caption generation is requested,
 * preventing unexpected usage fees.
 */
export async function createBunnyVideo(title: string): Promise<{
  success: boolean;
  videoId?: string;
  libraryId?: string;
  error?: string;
}> {
  if (!isBunnyConfigured()) {
    return { success: false, error: "Bunny Stream is not configured on this server." };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();

  try {
    const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos`, {
      method: "POST",
      headers: {
        AccessKey: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        title: title.trim() || "Untitled Lecture",
        // Deliberately omitted: aiTranscription, generateSubtitles, etc. to prevent fees
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return { success: false, error: `Bunny API error (${res.status}): ${errText}` };
    }

    const data = await res.json();
    return {
      success: true,
      videoId: data.guid,
      libraryId,
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to communicate with Bunny Stream API" };
  }
}

/**
 * Generates official presigned SHA-256 signature for client-side direct TUS/PUT upload.
 *
 * Official Bunny Stream Formula:
 * SHA256(LibraryID + APIKey + ExpirationTimestamp + VideoID)
 *
 * Headers required by Bunny upload endpoint:
 * - AuthorizationSignature: The SHA256 hex digest
 * - AuthorizationExpire: Expiration timestamp in seconds (UNIX epoch)
 * - VideoId: The video GUID
 * - LibraryId: The library ID
 */
export function generateBunnyUploadAuth(
  videoId: string,
  expirationSeconds = 86400 // 24 hours
): {
  success: boolean;
  signature?: string;
  expiration?: number;
  libraryId?: string;
  videoId?: string;
  endpoint?: string;
  directUploadUrl?: string;
  tusEndpoint?: string;
  headers?: Record<string, string>;
  error?: string;
} {
  if (!isBunnyConfigured()) {
    return { success: false, error: "Bunny Stream is not configured." };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();
  const expiration = Math.floor(Date.now() / 1000) + expirationSeconds;

  const signatureString = `${libraryId}${apiKey}${expiration}${videoId}`;
  const signature = crypto.createHash("sha256").update(signatureString).digest("hex");

  return {
    success: true,
    signature,
    expiration,
    libraryId,
    videoId,
    endpoint: "https://video.bunnycdn.com/tusupload",
    tusEndpoint: "https://video.bunnycdn.com/tusupload",
    directUploadUrl: `https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}`,
    headers: {
      AuthorizationSignature: signature,
      AuthorizationExpire: expiration.toString(),
      VideoId: videoId,
      LibraryId: libraryId,
    },
  };
}

/**
 * Retrieves video status from Bunny Stream.
 * Endpoint: GET https://video.bunnycdn.com/library/{libraryId}/videos/{videoId}
 *
 * Official Bunny Status Codes:
 * 0: Created
 * 1: Uploaded
 * 2: Processing
 * 3: Transcoding
 * 4: Finished (Ready)
 * 5: Error
 * 6: UploadFailed
 * 7: JitSegmenting
 * 8: JitPlaylistsCreated
 */
export async function getBunnyVideoStatus(videoId: string): Promise<{
  success: boolean;
  httpStatus?: number;
  code?: string;
  videoId?: string;
  libraryId?: string;
  title?: string;
  storageSize?: number;
  status?: VideoProcessingStatus;
  rawStatusCode?: number;
  duration?: number;
  views?: number;
  availableResolutions?: string[];
  thumbnailUrl?: string;
  error?: string;
}> {
  if (!isBunnyConfigured()) {
    return { success: false, httpStatus: 400, code: "BUNNY_NOT_CONFIGURED", error: "Bunny Stream is not configured." };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();

  try {
    const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}`, {
      method: "GET",
      headers: {
        AccessKey: apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (res.status === 404) {
      return { success: false, httpStatus: 404, code: "VIDEO_NOT_FOUND", error: "Video not found in Bunny Stream library." };
    }

    if (!res.ok) {
      return { success: false, httpStatus: res.status, code: "BUNNY_API_FAILURE", error: `Bunny status check failed with HTTP ${res.status}` };
    }

    const data = await res.json();
    const rawStatusCode = Number(data.status);
    let status: VideoProcessingStatus = "PROCESSING";

    if (rawStatusCode === 0) {
      status = "UPLOADING";
    } else if (rawStatusCode === 1 || rawStatusCode === 2 || rawStatusCode === 3 || rawStatusCode === 7 || rawStatusCode === 8) {
      status = "PROCESSING";
    } else if (rawStatusCode === 4) {
      status = "READY";
    } else if (rawStatusCode === 5 || rawStatusCode === 6) {
      status = "FAILED";
    }

    let availableResolutions: string[] = [];
    if (data.availableResolutions) {
      if (Array.isArray(data.availableResolutions)) {
        availableResolutions = data.availableResolutions.map(String);
      } else if (typeof data.availableResolutions === "string") {
        availableResolutions = data.availableResolutions
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean);
      }
    }

    let thumbnailUrl = "";
    const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim();
    if (data.thumbnailFileName && cdnHostname) {
      const host = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");
      thumbnailUrl = `https://${host}/${videoId}/${data.thumbnailFileName}`;
    }

    return {
      success: true,
      httpStatus: 200,
      videoId: data.guid || videoId,
      libraryId,
      title: data.title || "",
      storageSize: typeof data.storageSize === "number" ? data.storageSize : 0,
      status,
      rawStatusCode,
      duration: data.length || 0,
      views: data.views || 0,
      availableResolutions,
      thumbnailUrl,
    };
  } catch (err: any) {
    return { success: false, httpStatus: 502, code: "BUNNY_API_FAILURE", error: err.message || "Failed to fetch Bunny video status." };
  }
}

export interface VerifyUploadCompletionResult {
  verified: boolean;
  videoId?: string;
  libraryId?: string;
  status?: VideoProcessingStatus;
  rawStatusCode?: number;
  title?: string;
  storageSize?: number;
  duration?: number;
  views?: number;
  error?: string;
  code?:
    | "BUNNY_NOT_CONFIGURED"
    | "INVALID_VIDEO_ID"
    | "VIDEO_NOT_FOUND"
    | "MISMATCHED_LIBRARY_ID"
    | "UPLOAD_INCOMPLETE"
    | "UPLOAD_FAILED"
    | "INCONCLUSIVE_STATUS"
    | "BUNNY_API_FAILURE";
  httpStatus?: number;
}

/**
 * Authoritative server-side verification of Bunny Stream upload completion.
 * Before recording BUNNY_VIDEO_UPLOAD_COMPLETED:
 * 1. Confirms video belongs to the server-configured Bunny library.
 * 2. Queries Bunny Stream REST API to verify that upload has actually completed.
 * 3. Uses Bunny's documented response semantics:
 *    - Status 0 (Created): Incomplete transfer (bytes still uploading / assembling).
 *    - Status 5 (Error) / Status 6 (UploadFailed): Upload/transcode failed.
 *    - Status 1 (Uploaded), 2 (Processing), 3 (Transcoding), 4 (Finished), 7 (JitSegmenting), 8 (JitPlaylistsCreated):
 *      Upload bytes completely received and confirmed by Bunny.
 * 4. Rejects or defers completion if Bunny reports incomplete transfer (409), missing video (404),
 *    mismatched library (400), or inconclusive/error status (502).
 */
export async function verifyBunnyUploadCompletion(
  videoId: string
): Promise<VerifyUploadCompletionResult> {
  if (!isBunnyConfigured()) {
    return {
      verified: false,
      error: "Bunny Stream is not configured on this server.",
      code: "BUNNY_NOT_CONFIGURED",
      httpStatus: 500,
    };
  }

  if (!isValidBunnyVideoId(videoId)) {
    return {
      verified: false,
      error: "Invalid Bunny Video GUID format.",
      code: "INVALID_VIDEO_ID",
      httpStatus: 400,
    };
  }

  const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();

  try {
    const res = await fetch(`https://video.bunnycdn.com/library/${configuredLibraryId}/videos/${videoId}`, {
      method: "GET",
      headers: {
        AccessKey: apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (res.status === 404) {
      return {
        verified: false,
        error: "Video not found in Bunny Stream library.",
        code: "VIDEO_NOT_FOUND",
        httpStatus: 404,
      };
    }

    if (!res.ok) {
      return {
        verified: false,
        error: `Bunny Stream status check failed with HTTP ${res.status}.`,
        code: "BUNNY_API_FAILURE",
        httpStatus: 502,
      };
    }

    const data = await res.json();
    if (!data || typeof data !== "object") {
      return {
        verified: false,
        error: "Bunny Stream returned invalid response payload.",
        code: "BUNNY_API_FAILURE",
        httpStatus: 502,
      };
    }

    // Verify server library identity
    if (data.videoLibraryId && String(data.videoLibraryId) !== configuredLibraryId) {
      return {
        verified: false,
        error: "Video does not belong to the server-configured Bunny library.",
        code: "MISMATCHED_LIBRARY_ID",
        httpStatus: 400,
      };
    }

    const rawStatusCode = Number(data.status);
    const storageSize = typeof data.storageSize === "number" ? data.storageSize : 0;

    // Status 0: Created (Transfer incomplete, bytes not yet received or finalized)
    if (rawStatusCode === 0) {
      return {
        verified: false,
        videoId,
        libraryId: configuredLibraryId,
        rawStatusCode: 0,
        storageSize,
        error: "Bunny reports video transfer is incomplete (status: Created). File bytes have not been fully uploaded or assembled.",
        code: "UPLOAD_INCOMPLETE",
        httpStatus: 409,
      };
    }

    // Status 5: Error / Status 6: UploadFailed
    if (rawStatusCode === 5 || rawStatusCode === 6) {
      return {
        verified: false,
        videoId,
        libraryId: configuredLibraryId,
        rawStatusCode,
        storageSize,
        error: "Bunny reports video upload or transcoding failed.",
        code: "UPLOAD_FAILED",
        httpStatus: 422,
      };
    }

    // Valid completed statuses: 1 (Uploaded), 2 (Processing), 3 (Transcoding), 4 (Finished), 7 (JitSegmenting), 8 (JitPlaylistsCreated)
    if ([1, 2, 3, 4, 7, 8].includes(rawStatusCode)) {
      let status: VideoProcessingStatus = "PROCESSING";
      if (rawStatusCode === 4) {
        status = "READY";
      }

      return {
        verified: true,
        videoId: data.guid || videoId,
        libraryId: configuredLibraryId,
        status,
        rawStatusCode,
        title: data.title || "",
        storageSize,
        duration: data.length || 0,
        views: data.views || 0,
        httpStatus: 200,
      };
    }

    // Unrecognized status code -> Inconclusive
    return {
      verified: false,
      videoId,
      libraryId: configuredLibraryId,
      rawStatusCode,
      storageSize,
      error: `Bunny reported inconclusive video status code: ${rawStatusCode}.`,
      code: "INCONCLUSIVE_STATUS",
      httpStatus: 502,
    };
  } catch (err: any) {
    return {
      verified: false,
      error: err.message || "Failed to communicate with Bunny Stream API.",
      code: "BUNNY_API_FAILURE",
      httpStatus: 502,
    };
  }
}


export interface ListBunnyVideosOptions {
  page?: number;
  itemsPerPage?: number;
  search?: string;
  collection?: string;
  orderBy?: string;
}

export interface BunnyVideoItem {
  id: string; // guid
  title: string;
  dateUploaded: string;
  views: number;
  length: number; // duration in seconds
  status: VideoProcessingStatus;
  rawStatusCode: number;
  thumbnailUrl: string;
  previewAnimationUrl?: string;
  availableResolutions: string[];
  width: number;
  height: number;
  storageSize: number;
  hasMP4Fallback: boolean;
  collectionId?: string | null;
  captions?: BunnyCaptionItem[];
}

export interface ListBunnyVideosResult {
  success: boolean;
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  items: BunnyVideoItem[];
  error?: string;
}

/**
 * Lists video assets from Bunny Stream Video Library.
 * Endpoint: GET https://video.bunnycdn.com/library/{libraryId}/videos
 * Supports search, pagination, collection filtering, and ordering.
 */
export async function listBunnyVideos(
  options: ListBunnyVideosOptions = {}
): Promise<ListBunnyVideosResult> {
  const page = Math.max(1, options.page || 1);
  const itemsPerPage = Math.min(100, Math.max(1, options.itemsPerPage || 20));

  if (!isBunnyConfigured()) {
    return {
      success: false,
      totalItems: 0,
      currentPage: page,
      itemsPerPage,
      items: [],
      error: "Bunny Stream is not configured on this server.",
    };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim() || `vz-${libraryId}.b-cdn.net`;
  const host = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  const queryParams = new URLSearchParams({
    page: String(page),
    itemsPerPage: String(itemsPerPage),
  });

  if (options.search?.trim()) {
    queryParams.set("search", options.search.trim());
  }
  if (options.collection?.trim()) {
    queryParams.set("collection", options.collection.trim());
  }
  if (options.orderBy?.trim()) {
    queryParams.set("orderBy", options.orderBy.trim());
  }

  try {
    const res = await fetch(
      `https://video.bunnycdn.com/library/${libraryId}/videos?${queryParams.toString()}`,
      {
        method: "GET",
        headers: {
          AccessKey: apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return {
        success: false,
        totalItems: 0,
        currentPage: page,
        itemsPerPage,
        items: [],
        error: `Bunny Stream API error (${res.status}): ${errText}`,
      };
    }

    const data = await res.json();
    const rawItems = Array.isArray(data.items) ? data.items : [];
    const totalItems = typeof data.totalItems === "number" ? data.totalItems : rawItems.length;

    const items: BunnyVideoItem[] = rawItems.map((v: any) => {
      const guid = v.guid || "";
      const rawStatusCode = Number(v.status) || 0;
      let status: VideoProcessingStatus = "PROCESSING";
      if (rawStatusCode === 0) status = "UPLOADING";
      else if (rawStatusCode === 1 || rawStatusCode === 2 || rawStatusCode === 3 || rawStatusCode === 7 || rawStatusCode === 8) status = "PROCESSING";
      else if (rawStatusCode === 4) status = "READY";
      else if (rawStatusCode === 5 || rawStatusCode === 6) status = "FAILED";

      const availableResolutions = typeof v.availableResolutions === "string"
        ? v.availableResolutions.split(",").map((s: string) => s.trim()).filter(Boolean)
        : [];

      return {
        id: guid,
        title: v.title || "Untitled Video",
        dateUploaded: v.dateUploaded || new Date().toISOString(),
        views: typeof v.views === "number" ? v.views : 0,
        length: typeof v.length === "number" ? v.length : 0,
        status,
        rawStatusCode,
        thumbnailUrl: guid ? `https://${host}/${guid}/thumbnail.jpg` : "",
        previewAnimationUrl: guid ? `https://${host}/${guid}/preview.webp` : undefined,
        availableResolutions,
        width: typeof v.width === "number" ? v.width : 0,
        height: typeof v.height === "number" ? v.height : 0,
        storageSize: typeof v.storageSize === "number" ? v.storageSize : 0,
        hasMP4Fallback: Boolean(v.hasMP4Fallback),
        collectionId: v.collectionId || null,
        captions: Array.isArray(v.captions)
          ? v.captions.map((c: any) => ({
              srclang: String(c.srclang || "").trim().toLowerCase(),
              label: String(c.label || c.srclang || "English").trim(),
            })).filter((c: any) => Boolean(c.srclang))
          : undefined,
      };
    });

    return {
      success: true,
      totalItems,
      currentPage: typeof data.currentPage === "number" ? data.currentPage : page,
      itemsPerPage,
      items,
    };
  } catch (err: any) {
    return {
      success: false,
      totalItems: 0,
      currentPage: page,
      itemsPerPage,
      items: [],
      error: err.message || "Failed to communicate with Bunny Stream API",
    };
  }
}

/**
 * Constructs Bunny Stream iframe embed URL.
 * Standard format: https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}
 */
export function getBunnyEmbedUrl(libraryId: string, videoId: string): string {
  return `https://iframe.mediadelivery.net/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}`;
}

/**
 * Constructs Bunny Stream direct HLS playlist URL.
 * Format: https://{cdnHostname}/{videoId}/playlist.m3u8
 */
export function getBunnyHlsUrl(cdnHostname: string, videoId: string): string {
  const host = cdnHostname.replace(/^https?:\/\//, "");
  return `https://${host}/${encodeURIComponent(videoId)}/playlist.m3u8`;
}

/**
 * Checks if Bunny Stream token signing is configured on the server.
 */
export function isBunnyTokenConfigured(): boolean {
  const tokenKey = (
    process.env.BUNNY_STREAM_TOKEN_AUTH_KEY ||
    process.env.BUNNY_STREAM_SECURITY_KEY ||
    ""
  ).trim();
  return Boolean(tokenKey);
}

/**
 * Returns the server-side Token Authentication Key without exposing it to client.
 */
export function getBunnyTokenAuthKey(): string {
  return (
    process.env.BUNNY_STREAM_TOKEN_AUTH_KEY ||
    process.env.BUNNY_STREAM_SECURITY_KEY ||
    ""
  ).trim();
}

/**
 * Default expiration policy for playback tokens: 4 hours (14,400 seconds).
 * Provides sufficient duration for long lectures and pauses while maintaining security.
 */
export const DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS = 14400;

/**
 * Strict regex for Bunny Stream video GUID (UUID format: 8-4-4-4-12 hex).
 */
export const BUNNY_VIDEO_GUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validates whether a given video identifier matches the official Bunny Stream video GUID format.
 * Prevents internal Edclipse database IDs (e.g. lectureId) from being used as Bunny video IDs.
 */
export function isValidBunnyVideoId(videoId: string | null | undefined): boolean {
  if (!videoId || typeof videoId !== "string") return false;
  return BUNNY_VIDEO_GUID_REGEX.test(videoId.trim());
}

/**
 * Generates official Bunny Stream Embed View Token.
 * Formula: SHA256_HEX(SecurityKey + VideoID + ExpirationTimestamp)
 *
 * Official Bunny Stream Token Authentication specification:
 * Concatenates token security key, video GUID, and integer UNIX epoch expiration timestamp.
 */
export function generateBunnyEmbedToken(
  videoId: string,
  expirationTimestamp: number,
  securityKey?: string
): string {
  if (!isValidBunnyVideoId(videoId)) return "";
  const key = (securityKey !== undefined ? securityKey : getBunnyTokenAuthKey()).trim();
  if (!key) return "";
  const hashString = `${key}${videoId}${expirationTimestamp}`;
  return crypto.createHash("sha256").update(hashString).digest("hex");
}

/**
 * Verifies whether a given embed token matches the expected signature and has not expired.
 * Uses crypto.timingSafeEqual exclusively after strictly validating token format and digest length.
 * Rejects malformed hex, invalid digest length, expired, and tampered tokens.
 */
export function verifyBunnyEmbedToken(
  token: string,
  videoId: string,
  expirationTimestamp: number,
  securityKey?: string
): boolean {
  if (!token || !videoId || !expirationTimestamp) return false;

  // Strict Bunny video GUID validation: reject non-GUID identifiers (e.g. internal lectureId)
  if (!isValidBunnyVideoId(videoId)) {
    return false;
  }

  // Strict format validation: must be exact 64-character hexadecimal digest
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token.trim())) {
    return false;
  }

  // Strict timestamp validation
  if (typeof expirationTimestamp !== "number" || !Number.isFinite(expirationTimestamp)) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);
  if (expirationTimestamp < now) return false;

  const expectedToken = generateBunnyEmbedToken(videoId, expirationTimestamp, securityKey);
  if (!expectedToken || expectedToken.length !== 64 || !/^[a-f0-9]{64}$/i.test(expectedToken)) {
    return false;
  }

  const cleanToken = token.trim();
  const tokenBuf = Buffer.from(cleanToken, "hex");
  const expectedBuf = Buffer.from(expectedToken, "hex");

  // Validate exact 32-byte (256-bit) buffer length before timing-safe comparison
  if (tokenBuf.length !== 32 || expectedBuf.length !== 32) {
    return false;
  }

  // Exclusive timing-safe comparison — zero regular string comparison fallback
  return crypto.timingSafeEqual(tokenBuf, expectedBuf);
}

/**
 * Generates official signed Bunny Stream iframe embed URL.
 * Format: https://iframe.mediadelivery.net/embed/{libraryId}/{videoId}?token={token}&expires={expires}&...
 * Fails closed: Never produces an unsigned playback URL if signing key is unavailable.
 */
export function generateBunnySignedEmbedUrl(
  libraryId: string,
  videoId: string,
  options: {
    expiresInSeconds?: number;
    expiresAt?: number;
    autoplay?: boolean;
    preload?: boolean;
    responsive?: boolean;
    securityKey?: string;
  } = {}
): {
  url: string;
  token?: string;
  expires: number;
  isSigned: boolean;
  error?: string;
} {
  const {
    expiresInSeconds = DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS,
    autoplay = false,
    preload = true,
    responsive = true,
    securityKey,
  } = options;

  const expires = options.expiresAt || Math.floor(Date.now() / 1000) + expiresInSeconds;
  const key = (securityKey !== undefined ? securityKey : getBunnyTokenAuthKey()).trim();

  // Fail closed: if signing key is not configured, NEVER issue an unsigned playback URL
  if (!key) {
    return {
      url: "",
      expires,
      isSigned: false,
      error: "BUNNY_STREAM_TOKEN_AUTH_KEY is not configured.",
    };
  }

  if (!isValidBunnyVideoId(videoId)) {
    return {
      url: "",
      expires,
      isSigned: false,
      error: "Invalid Bunny video GUID.",
    };
  }

  const token = generateBunnyEmbedToken(videoId, expires, key);
  if (!token) {
    return {
      url: "",
      expires,
      isSigned: false,
      error: "Failed to generate embed token.",
    };
  }

  const baseParams = [
    `autoplay=${autoplay ? "true" : "false"}`,
    `preload=${preload ? "true" : "false"}`,
    `responsive=${responsive ? "true" : "false"}`,
  ];

  const url = `https://iframe.mediadelivery.net/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}?token=${token}&expires=${expires}&${baseParams.join("&")}`;
  return { url, token, expires, isSigned: true };
}

/**
 * Generates official BunnyCDN Advanced Token Authentication V2 (HMAC-SHA256)
 * with directory token (token_path) scoping for HLS playback and segment cascading.
 * Fails closed if signing key is not configured.
 */
export function generateBunnyCdnToken(
  videoId: string,
  options: {
    expiresInSeconds?: number;
    expiresAt?: number;
    userIp?: string;
    securityKey?: string;
  } = {}
): {
  token: string;
  expires: number;
  tokenPath: string;
  urlData: string;
  isSigned: boolean;
  error?: string;
} {
  const {
    expiresInSeconds = DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS,
    userIp = "",
    securityKey,
  } = options;

  const key = (securityKey !== undefined ? securityKey : getBunnyTokenAuthKey()).trim();
  const expires = options.expiresAt || Math.floor(Date.now() / 1000) + expiresInSeconds;
  const tokenPath = `/${videoId}/`;

  if (!key) {
    return {
      token: "",
      expires,
      tokenPath,
      urlData: "",
      isSigned: false,
      error: "BUNNY_STREAM_TOKEN_AUTH_KEY is not configured.",
    };
  }

  if (!isValidBunnyVideoId(videoId)) {
    return {
      token: "",
      expires,
      tokenPath,
      urlData: "",
      isSigned: false,
      error: "Invalid Bunny video GUID.",
    };
  }

  const parameters: Record<string, string> = { token_path: tokenPath };
  const sortedEntries = Object.entries(parameters).sort(([a], [b]) => a.localeCompare(b));
  const signingData = sortedEntries.map(([k, v]) => `${k}=${v}`).join("&");
  const urlData = sortedEntries.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

  const ipBytes = Buffer.alloc(0); // IP lock optional; default open to roaming mobile clients
  const flagsPrefix = "";

  const hmac = crypto.createHmac("sha256", key);
  hmac.update(tokenPath);
  hmac.update(String(expires));
  hmac.update(ipBytes);
  hmac.update(signingData);
  const digest = hmac.digest();

  const token =
    "HS256-" +
    flagsPrefix +
    digest
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

  return { token, expires, tokenPath, urlData, isSigned: true };
}

/**
 * Verifies whether a given BunnyCDN V2 token matches the expected signature and has not expired.
 * Uses crypto.timingSafeEqual exclusively after format and length validation.
 * Rejects malformed, expired, and tampered tokens.
 */
export function verifyBunnyCdnToken(
  token: string,
  videoId: string,
  expirationTimestamp: number,
  options: {
    securityKey?: string;
    userIp?: string;
  } = {}
): boolean {
  if (!token || !videoId || !expirationTimestamp) return false;

  // Strict format validation: must be a string starting with HS256- followed by 43-50 base64url characters
  if (typeof token !== "string" || !/^HS256-[a-zA-Z0-9_-]{43,50}$/.test(token.trim())) {
    return false;
  }

  // Strict Bunny video GUID validation: reject non-GUID identifiers
  if (!isValidBunnyVideoId(videoId)) {
    return false;
  }

  // Strict timestamp validation
  if (typeof expirationTimestamp !== "number" || !Number.isFinite(expirationTimestamp)) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);
  if (expirationTimestamp < now) return false;

  const expected = generateBunnyCdnToken(videoId, {
    expiresAt: expirationTimestamp,
    securityKey: options.securityKey,
    userIp: options.userIp,
  });

  if (!expected.isSigned || !expected.token) {
    return false;
  }

  const cleanToken = token.trim();
  const tokenBuf = Buffer.from(cleanToken);
  const expectedBuf = Buffer.from(expected.token);

  if (tokenBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(tokenBuf, expectedBuf);
}

/**
 * Generates official signed Bunny Stream direct HLS playlist URL.
 * Scoped with directory token so child chunk segments inherit authorization.
 * Fails closed if signing key is not configured.
 * Defaults to Bunny's documented path-based directory token format (/bcdn_token=...).
 */
export function generateBunnySignedHlsUrl(
  cdnHostname: string,
  videoId: string,
  options: {
    expiresInSeconds?: number;
    expiresAt?: number;
    securityKey?: string;
    usePathFormat?: boolean;
    userIp?: string;
  } = {}
): {
  url: string;
  expires: number;
  isSigned: boolean;
  error?: string;
} {
  const { usePathFormat = true } = options;
  const host = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const auth = generateBunnyCdnToken(videoId, options);

  if (!auth.isSigned || !auth.token) {
    return {
      url: "",
      expires: auth.expires,
      isSigned: false,
      error: auth.error || "Bunny CDN token generation failed.",
    };
  }

  if (usePathFormat) {
    return {
      url: `https://${host}/bcdn_token=${auth.token}&token_path=${encodeURIComponent(auth.tokenPath)}&expires=${auth.expires}/${encodeURIComponent(videoId)}/playlist.m3u8`,
      expires: auth.expires,
      isSigned: true,
    };
  }

  return {
    url: `https://${host}/${encodeURIComponent(videoId)}/playlist.m3u8?token=${auth.token}&token_path=${encodeURIComponent(auth.tokenPath)}&expires=${auth.expires}`,
    expires: auth.expires,
    isSigned: true,
  };
}

/**
 * Generates official signed Bunny Stream direct MP4 fallback URL.
 * Fails closed if signing key is not configured.
 */
export function generateBunnySignedDirectUrl(
  cdnHostname: string,
  videoId: string,
  resolution: string = "720",
  options: {
    expiresInSeconds?: number;
    expiresAt?: number;
    securityKey?: string;
  } = {}
): {
  url: string;
  expires: number;
  isSigned: boolean;
  error?: string;
} {
  const host = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const auth = generateBunnyCdnToken(videoId, options);

  const cleanRes = resolution.replace(/[^0-9]/g, "") || "720";
  const fileName = `play_${cleanRes}p.mp4`;

  if (!auth.isSigned || !auth.token) {
    return {
      url: "",
      expires: auth.expires,
      isSigned: false,
      error: auth.error || "Bunny CDN token generation failed.",
    };
  }

  return {
    url: `https://${host}/${encodeURIComponent(videoId)}/${fileName}?token=${auth.token}&token_path=${encodeURIComponent(auth.tokenPath)}&expires=${auth.expires}`,
    expires: auth.expires,
    isSigned: true,
  };
}

export interface BunnyCaptionItem {
  srclang: string;
  label: string;
}

export interface ListBunnyCaptionsResult {
  success: boolean;
  libraryId?: string;
  videoId?: string;
  captions: BunnyCaptionItem[];
  error?: string;
  code?: string;
  httpStatus?: number;
}

export interface BunnyCaptionMutationResult {
  success: boolean;
  libraryId?: string;
  videoId?: string;
  srclang?: string;
  error?: string;
  code?: string;
  httpStatus?: number;
}

export interface FetchBunnyCaptionFileResult {
  success: boolean;
  srclang?: string;
  vttContent?: string;
  error?: string;
  httpStatus?: number;
}

/**
 * Lists all caption tracks attached to a Bunny Stream video.
 * Endpoint: GET https://video.bunnycdn.com/library/{libraryId}/videos/{videoId}
 */
export async function listBunnyCaptions(
  videoId: string
): Promise<ListBunnyCaptionsResult> {
  if (!isValidBunnyVideoId(videoId)) {
    return {
      success: false,
      captions: [],
      error: "Invalid Bunny Video GUID format.",
      code: "INVALID_VIDEO_ID",
      httpStatus: 400,
    };
  }

  if (!isBunnyConfigured()) {
    return {
      success: false,
      captions: [],
      error: "Bunny Stream is not configured on this server.",
      code: "BUNNY_NOT_CONFIGURED",
      httpStatus: 500,
    };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}`, {
      method: "GET",
      headers: {
        AccessKey: apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.status === 404) {
      return {
        success: false,
        captions: [],
        error: "Video not found in Bunny Stream library.",
        code: "VIDEO_NOT_FOUND",
        httpStatus: 404,
      };
    }

    if (!res.ok) {
      return {
        success: false,
        captions: [],
        error: `Bunny Stream status check failed with HTTP ${res.status}.`,
        code: "BUNNY_API_FAILURE",
        httpStatus: res.status,
      };
    }

    const data = await res.json();
    const rawCaptions = Array.isArray(data.captions) ? data.captions : [];
    const captions: BunnyCaptionItem[] = rawCaptions.map((c: any) => ({
      srclang: String(c.srclang || "").trim().toLowerCase(),
      label: String(c.label || c.srclang || "").trim(),
    })).filter((c: BunnyCaptionItem) => Boolean(c.srclang));

    return {
      success: true,
      libraryId,
      videoId,
      captions,
      httpStatus: 200,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "AbortError";
    return {
      success: false,
      captions: [],
      error: isTimeout ? "Bunny Stream API request timed out." : err.message || "Failed to communicate with Bunny Stream API.",
      code: isTimeout ? "BUNNY_API_TIMEOUT" : "BUNNY_API_FAILURE",
      httpStatus: 502,
    };
  }
}

/**
 * Uploads or replaces a caption track on a Bunny Stream video.
 * Endpoint: POST https://video.bunnycdn.com/library/{libraryId}/videos/{videoId}/captions/{srclang}
 * Payload: { label: string, captionsFile: base64Vtt }
 */
export async function uploadBunnyCaption(
  videoId: string,
  srclang: string,
  label: string,
  base64Vtt: string
): Promise<BunnyCaptionMutationResult> {
  if (!isValidBunnyVideoId(videoId)) {
    return {
      success: false,
      error: "Invalid Bunny Video GUID format.",
      code: "INVALID_VIDEO_ID",
      httpStatus: 400,
    };
  }

  if (!isBunnyConfigured()) {
    return {
      success: false,
      error: "Bunny Stream is not configured on this server.",
      code: "BUNNY_NOT_CONFIGURED",
      httpStatus: 500,
    };
  }

  const cleanLang = (srclang || "").trim().toLowerCase();
  const cleanLabel = (label || srclang || "").trim();

  if (!cleanLang) {
    return {
      success: false,
      error: "Language code (srclang) is required.",
      code: "INVALID_LANGUAGE_CODE",
      httpStatus: 400,
    };
  }

  if (!base64Vtt || typeof base64Vtt !== "string") {
    return {
      success: false,
      error: "Caption file content (base64) is required.",
      code: "MISSING_CAPTION_CONTENT",
      httpStatus: 400,
    };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const res = await fetch(
      `https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}/captions/${encodeURIComponent(cleanLang)}`,
      {
        method: "POST",
        headers: {
          AccessKey: apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          label: cleanLabel,
          captionsFile: base64Vtt,
        }),
        signal: controller.signal,
      }
    );
    clearTimeout(timeoutId);

    if (res.status === 404) {
      return {
        success: false,
        error: "Target video was not found in Bunny Stream library.",
        code: "VIDEO_NOT_FOUND",
        httpStatus: 404,
      };
    }

    if (res.status === 429) {
      return {
        success: false,
        error: "Bunny Stream API rate limit reached. Please try again shortly.",
        code: "RATE_LIMITED",
        httpStatus: 429,
      };
    }

    if (!res.ok) {
      const errText = await res.text();
      return {
        success: false,
        error: `Bunny Stream caption upload failed (HTTP ${res.status}): ${errText}`,
        code: "BUNNY_API_FAILURE",
        httpStatus: res.status,
      };
    }

    return {
      success: true,
      libraryId,
      videoId,
      srclang: cleanLang,
      httpStatus: 200,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "AbortError";
    return {
      success: false,
      error: isTimeout ? "Bunny Stream API request timed out." : err.message || "Failed to communicate with Bunny Stream API.",
      code: isTimeout ? "BUNNY_API_TIMEOUT" : "BUNNY_API_FAILURE",
      httpStatus: 502,
    };
  }
}

/**
 * Deletes a single caption track from a Bunny Stream video.
 * Endpoint: DELETE https://video.bunnycdn.com/library/{libraryId}/videos/{videoId}/captions/{srclang}
 * INVARIANT: Never deletes video files! Operates exclusively on caption tracks.
 */
export async function deleteBunnyCaption(
  videoId: string,
  srclang: string
): Promise<BunnyCaptionMutationResult> {
  if (!isValidBunnyVideoId(videoId)) {
    return {
      success: false,
      error: "Invalid Bunny Video GUID format.",
      code: "INVALID_VIDEO_ID",
      httpStatus: 400,
    };
  }

  if (!isBunnyConfigured()) {
    return {
      success: false,
      error: "Bunny Stream is not configured on this server.",
      code: "BUNNY_NOT_CONFIGURED",
      httpStatus: 500,
    };
  }

  const cleanLang = (srclang || "").trim().toLowerCase();
  if (!cleanLang) {
    return {
      success: false,
      error: "Language code (srclang) is required.",
      code: "INVALID_LANGUAGE_CODE",
      httpStatus: 400,
    };
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID!.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY!.trim();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(
      `https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}/captions/${encodeURIComponent(cleanLang)}`,
      {
        method: "DELETE",
        headers: {
          AccessKey: apiKey,
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeoutId);

    if (res.status === 404) {
      // If caption already does not exist on Bunny, treat as success / idempotent removal
      return {
        success: true,
        libraryId,
        videoId,
        srclang: cleanLang,
        httpStatus: 200,
      };
    }

    if (!res.ok) {
      const errText = await res.text();
      return {
        success: false,
        error: `Bunny Stream caption deletion failed (HTTP ${res.status}): ${errText}`,
        code: "BUNNY_API_FAILURE",
        httpStatus: res.status,
      };
    }

    return {
      success: true,
      libraryId,
      videoId,
      srclang: cleanLang,
      httpStatus: 200,
    };
  } catch (err: any) {
    const isTimeout = err?.name === "AbortError";
    return {
      success: false,
      error: isTimeout ? "Bunny Stream API request timed out." : err.message || "Failed to communicate with Bunny Stream API.",
      code: isTimeout ? "BUNNY_API_TIMEOUT" : "BUNNY_API_FAILURE",
      httpStatus: 502,
    };
  }
}

/**
 * Fetches raw WebVTT caption file content from Bunny CDN for preview or cue editing.
 */
export async function fetchBunnyCaptionFile(
  videoId: string,
  srclang: string
): Promise<FetchBunnyCaptionFileResult> {
  if (!isValidBunnyVideoId(videoId)) {
    return { success: false, error: "Invalid video GUID.", httpStatus: 400 };
  }

  const cleanLang = (srclang || "").trim().toLowerCase();
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim() || "vz-default.b-cdn.net";
  const host = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  let fileUrl: string;
  if (isBunnyTokenConfigured()) {
    const auth = generateBunnyCdnToken(videoId);
    if (!auth.isSigned || !auth.token) {
      return { success: false, error: "Token generation failed.", httpStatus: 500 };
    }
    fileUrl = `https://${host}/bcdn_token=${auth.token}&token_path=${encodeURIComponent(auth.tokenPath)}&expires=${auth.expires}/${encodeURIComponent(videoId)}/captions/${encodeURIComponent(cleanLang)}.vtt`;
  } else {
    fileUrl = `https://${host}/${encodeURIComponent(videoId)}/captions/${encodeURIComponent(cleanLang)}.vtt`;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(fileUrl, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.status === 404) {
      return { success: false, error: "Caption file not found on CDN.", httpStatus: 404 };
    }

    if (!res.ok) {
      return { success: false, error: `Failed to fetch caption file (HTTP ${res.status}).`, httpStatus: res.status };
    }

    const vttContent = await res.text();
    return {
      success: true,
      srclang: cleanLang,
      vttContent,
      httpStatus: 200,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || "Failed to fetch caption file.",
      httpStatus: 502,
    };
  }
}

