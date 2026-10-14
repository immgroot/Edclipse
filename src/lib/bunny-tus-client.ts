/**
 * ============================================================================
 * EDCLIPSE 7.0 — PURE TYPESCRIPT BUNNY STREAM TUS CLIENT (PHASE 3.1C-2)
 * ============================================================================
 *
 * Implements the official Bunny Stream Resumable TUS 1.0.0 Protocol.
 * Endpoint: https://video.bunnycdn.com/tusupload
 *
 * Protocol Requirements & Invariants:
 * - Chunked binary transfers via HTTP PATCH with standard Upload-Offset and Upload-Length.
 * - Client authentication via short-lived SHA-256 presigned signatures:
 *   - AuthorizationSignature: SHA256(LibraryId + ApiKey + Expiration + VideoId)
 *   - AuthorizationExpire: Expiration timestamp in seconds (UNIX epoch)
 *   - LibraryId: Configured Bunny Video Library ID
 *   - VideoId: Pre-created Bunny Video GUID
 * - Resumability: Checks server byte offset via HTTP HEAD request before uploading.
 * - Non-Destructive Cancellation: Cancelling or pausing stops network activity immediately
 *   without executing destructive API deletions against the Bunny Stream CDN.
 * - Zero external npm dependencies.
 */

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB initial ceiling (configurable)
export const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB chunk size (configurable)

export const SUPPORTED_VIDEO_EXTENSIONS = [
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".avi",
  ".m4v",
] as const;

export const SUPPORTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/x-matroska",
  "video/webm",
  "video/x-msvideo",
  "video/x-m4v",
] as const;

export type TusUploadState =
  | "idle"
  | "preparing"
  | "uploading"
  | "paused"
  | "resuming"
  | "transfer_complete"
  | "processing"
  | "ready"
  | "failed";

export interface BunnyTusUploadProgress {
  state: TusUploadState;
  percentage: number;
  bytesUploaded: number;
  totalBytes: number;
  protocol: "TUS";
  speedBytesPerSecond?: number;
  speedFormatted?: string;
  timeRemainingSeconds?: number;
  timeRemainingFormatted?: string;
  chunkIndex?: number;
  totalChunks?: number;
  error?: string;
}

export interface BunnyTusUploadOptions {
  file: File;
  endpoint?: string;
  libraryId: string;
  videoId: string;
  signature: string;
  expiration: number;
  title?: string;
  chunkSize?: number; // Defaults to 5MB
  onProgress?: (progress: BunnyTusUploadProgress) => void;
  signal?: AbortSignal;
}

export interface BunnyTusUploadResult {
  success: boolean;
  totalBytes: number;
  protocol: "TUS";
  resumedFromOffset: number;
  videoId: string;
  libraryId: string;
}

/**
 * Validates file size and format before initiating upload.
 */
export function validateVideoFile(file: File | null | undefined): {
  valid: boolean;
  error?: string;
} {
  if (!file) {
    return { valid: false, error: "No video file selected." };
  }

  if (file.size <= 0) {
    return { valid: false, error: "The selected file is empty (0 bytes)." };
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    const sizeGb = (file.size / (1024 * 1024 * 1024)).toFixed(2);
    return {
      valid: false,
      error: `File size (${sizeGb} GB) exceeds the maximum allowed upload limit of 10 GB.`,
    };
  }

  const name = file.name.toLowerCase();
  const hasValidExt = SUPPORTED_VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
  const hasValidMime = file.type ? SUPPORTED_VIDEO_MIME_TYPES.includes(file.type as any) : true;

  if (!hasValidExt && !hasValidMime) {
    return {
      valid: false,
      error: `Unsupported file format. Supported formats: ${SUPPORTED_VIDEO_EXTENSIONS.join(", ")}`,
    };
  }

  return { valid: true };
}

/**
 * Formats transfer speed in human-readable bytes/s, KB/s, or MB/s.
 */
export function formatSpeed(bytesPerSecond: number): string {
  if (!bytesPerSecond || bytesPerSecond <= 0 || !isFinite(bytesPerSecond)) {
    return "0 KB/s";
  }
  if (bytesPerSecond < 1024 * 1024) {
    return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
  }
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

/**
 * Formats estimated time remaining into human-readable duration (e.g. "1m 45s").
 */
export function formatTimeRemaining(seconds: number): string {
  if (!seconds || !isFinite(seconds) || seconds <= 0) {
    return "--";
  }
  if (seconds < 60) {
    return `${Math.ceil(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  if (mins < 60) {
    return `${mins}m ${secs}s`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}

/**
 * Formats file size in human-readable bytes, KB, MB, or GB.
 */
export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0 || !isFinite(bytes)) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function toBase64(str: string): string {
  try {
    if (typeof window !== "undefined" && typeof window.btoa === "function") {
      return window.btoa(unescape(encodeURIComponent(str)));
    }
    return Buffer.from(str, "utf-8").toString("base64");
  } catch {
    return "";
  }
}

/**
 * Core resumable TUS upload implementation for Bunny Stream.
 */
export async function uploadToBunnyTus(
  options: BunnyTusUploadOptions
): Promise<BunnyTusUploadResult> {
  const {
    file,
    endpoint = "https://video.bunnycdn.com/tusupload",
    libraryId,
    videoId,
    signature,
    expiration,
    title,
    chunkSize = DEFAULT_CHUNK_SIZE,
    onProgress,
    signal,
  } = options;

  // Validation
  const validation = validateVideoFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || "Invalid video file.");
  }

  onProgress?.({
    state: "preparing",
    percentage: 0,
    bytesUploaded: 0,
    totalBytes: file.size,
    protocol: "TUS",
  });

  // Construct official Bunny Stream TUS headers
  const authHeaders: Record<string, string> = {
    AuthorizationSignature: signature,
    AuthorizationExpire: String(expiration),
    LibraryId: String(libraryId),
    VideoId: String(videoId),
    "Tus-Resumable": "1.0.0",
    "Upload-Length": String(file.size),
  };

  // Optional metadata header formatted per TUS spec
  const metaParts: string[] = [];
  const fileType = file.type || "video/mp4";
  metaParts.push(`filetype ${toBase64(fileType)}`);
  if (title) {
    metaParts.push(`title ${toBase64(title)}`);
  }
  if (metaParts.length > 0) {
    authHeaders["Upload-Metadata"] = metaParts.join(",");
  }

  // 1. Resumability Check: Query server offset via HEAD request
  let offset = 0;
  let resumedFromOffset = 0;

  if (signal?.aborted) {
    throw new Error("UPLOAD_ABORTED");
  }

  try {
    const headRes = await fetch(endpoint, {
      method: "HEAD",
      headers: authHeaders,
      signal,
    });

    if (headRes.ok) {
      const serverOffset = headRes.headers.get("Upload-Offset");
      if (serverOffset) {
        const parsed = parseInt(serverOffset, 10);
        if (!isNaN(parsed) && parsed > 0 && parsed <= file.size) {
          offset = parsed;
          resumedFromOffset = parsed;
        }
      }
    }
  } catch (headErr: any) {
    if (signal?.aborted || headErr?.name === "AbortError") {
      throw new Error("UPLOAD_ABORTED");
    }
    // If HEAD fails or is unhandled by edge proxy, default to offset 0
    offset = 0;
  }

  // Metrics tracking state
  let sampleTime = Date.now();
  let sampleBytes = offset;
  let speedBytesPerSec = 0;

  const totalChunks = Math.ceil(file.size / chunkSize);

  // 2. Chunked Upload Loop via HTTP PATCH
  while (offset < file.size) {
    if (signal?.aborted) {
      throw new Error("UPLOAD_ABORTED");
    }

    const nextOffset = Math.min(offset + chunkSize, file.size);
    const chunk = file.slice(offset, nextOffset);
    const chunkIndex = Math.floor(offset / chunkSize) + 1;

    let retries = 3;
    let chunkUploaded = false;
    let lastError: Error | null = null;

    while (retries > 0 && !chunkUploaded) {
      if (signal?.aborted) {
        throw new Error("UPLOAD_ABORTED");
      }

      try {
        const patchRes = await fetch(endpoint, {
          method: "PATCH",
          headers: {
            ...authHeaders,
            "Upload-Offset": String(offset),
            "Content-Type": "application/offset+octet-stream",
          },
          body: chunk,
          signal,
        });

        if (patchRes.ok || patchRes.status === 204) {
          const newOffsetHeader = patchRes.headers.get("Upload-Offset");
          if (newOffsetHeader) {
            const parsed = parseInt(newOffsetHeader, 10);
            if (!isNaN(parsed) && parsed > offset) {
              offset = parsed;
            } else {
              offset = nextOffset;
            }
          } else {
            offset = nextOffset;
          }
          chunkUploaded = true;
        } else {
          retries--;
          lastError = new Error(
            `Bunny TUS server rejected chunk ${chunkIndex}/${totalChunks} (HTTP ${patchRes.status} ${patchRes.statusText})`
          );
          if (retries === 0) throw lastError;
          await new Promise((r) => setTimeout(r, (4 - retries) * 1500));
        }
      } catch (err: any) {
        if (signal?.aborted || err?.name === "AbortError") {
          throw new Error("UPLOAD_ABORTED");
        }
        retries--;
        lastError = err instanceof Error ? err : new Error(String(err));
        if (retries === 0) {
          throw lastError;
        }
        await new Promise((r) => setTimeout(r, (4 - retries) * 1500));
      }
    }

    // Compute Speed & ETA over moving time sample (every ~1.5 - 3s)
    const now = Date.now();
    const timeDelta = (now - sampleTime) / 1000;
    if (timeDelta >= 1.5) {
      const bytesDelta = offset - sampleBytes;
      speedBytesPerSec = Math.max(0, bytesDelta / timeDelta);
      sampleTime = now;
      sampleBytes = offset;
    }

    const remainingBytes = Math.max(0, file.size - offset);
    const etaSeconds = speedBytesPerSec > 0 ? remainingBytes / speedBytesPerSec : 0;
    const percentage = Math.min(99, Math.round((offset / file.size) * 100));

    onProgress?.({
      state: "uploading",
      percentage,
      bytesUploaded: offset,
      totalBytes: file.size,
      protocol: "TUS",
      speedBytesPerSecond: speedBytesPerSec,
      speedFormatted: formatSpeed(speedBytesPerSec),
      timeRemainingSeconds: etaSeconds,
      timeRemainingFormatted: formatTimeRemaining(etaSeconds),
      chunkIndex,
      totalChunks,
    });
  }

  // 3. Mark Transfer Complete
  onProgress?.({
    state: "transfer_complete",
    percentage: 100,
    bytesUploaded: file.size,
    totalBytes: file.size,
    protocol: "TUS",
    speedBytesPerSecond: 0,
    speedFormatted: "--",
    timeRemainingSeconds: 0,
    timeRemainingFormatted: "Done",
  });

  return {
    success: true,
    totalBytes: file.size,
    protocol: "TUS",
    resumedFromOffset,
    videoId,
    libraryId,
  };
}

/**
 * Stateful controller for managing a resumable Bunny TUS upload session.
 * Provides pause, resume, cancel, and state query semantics without destructive CDN deletion.
 */
export class BunnyTusUploadController {
  private abortController: AbortController | null = null;
  private currentOptions: BunnyTusUploadOptions | null = null;
  private state: TusUploadState = "idle";
  private isPausedState = false;
  private isCancelledState = false;

  public getState(): TusUploadState {
    return this.state;
  }

  public isPaused(): boolean {
    return this.isPausedState;
  }

  public isCancelled(): boolean {
    return this.isCancelledState;
  }

  /**
   * Starts or resumes a TUS upload session.
   */
  public async start(options: BunnyTusUploadOptions): Promise<BunnyTusUploadResult> {
    this.currentOptions = options;
    this.isPausedState = false;
    this.isCancelledState = false;
    this.abortController = new AbortController();

    const wrappedOnProgress = (progress: BunnyTusUploadProgress) => {
      this.state = progress.state;
      options.onProgress?.(progress);
    };

    try {
      const result = await uploadToBunnyTus({
        ...options,
        signal: this.abortController.signal,
        onProgress: wrappedOnProgress,
      });
      this.state = "transfer_complete";
      return result;
    } catch (err: any) {
      if (this.isPausedState) {
        this.state = "paused";
        options.onProgress?.({
          state: "paused",
          percentage: 0,
          bytesUploaded: 0,
          totalBytes: options.file.size,
          protocol: "TUS",
        });
        throw new Error("UPLOAD_PAUSED");
      }

      if (this.isCancelledState) {
        this.state = "idle";
        throw new Error("UPLOAD_CANCELLED");
      }

      this.state = "failed";
      throw err;
    }
  }

  /**
   * Pauses the active chunk upload.
   */
  public pause(): void {
    if (this.state === "uploading" || this.state === "preparing") {
      this.isPausedState = true;
      this.abortController?.abort();
    }
  }

  /**
   * Resumes a paused upload using current session credentials and Bunny's edge offset.
   */
  public async resume(): Promise<BunnyTusUploadResult | null> {
    if (!this.currentOptions) return null;
    this.isPausedState = false;
    this.state = "resuming";
    return this.start(this.currentOptions);
  }

  /**
   * Cancels the active upload cleanly without destructive Bunny CDN operations.
   */
  public cancel(): void {
    this.isCancelledState = true;
    this.abortController?.abort();
    this.state = "idle";
    this.currentOptions = null;
  }
}
