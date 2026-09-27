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
  status?: VideoProcessingStatus;
  rawStatusCode?: number;
  duration?: number;
  views?: number;
  error?: string;
}> {
  if (!isBunnyConfigured()) {
    return { success: false, error: "Bunny Stream is not configured." };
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

    if (!res.ok) {
      return { success: false, error: `Bunny status check failed with HTTP ${res.status}` };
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

    return {
      success: true,
      status,
      rawStatusCode,
      duration: data.length || 0,
      views: data.views || 0,
    };
  } catch (err: any) {
    return { success: false, error: err.message || "Failed to fetch Bunny video status." };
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
