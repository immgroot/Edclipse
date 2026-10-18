/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — RESUMABLE TUS UPLOADER SERVICE
 * ============================================================================
 *
 * Implements the official Bunny Stream Resumable TUS 1.0.0 Protocol for the
 * desktop application.
 *
 * Requirements & Invariants:
 * - Chunked binary transfers via HTTP PATCH (default 5 MB chunk size).
 * - Presigned authentication headers:
 *     - AuthorizationSignature: Presigned SHA-256 issued by server
 *     - AuthorizationExpire: UNIX epoch seconds
 *     - LibraryId: Configured Bunny Library ID
 *     - VideoId: Bunny Video GUID
 *     - Tus-Resumable: "1.0.0"
 *     - Upload-Length: Total file size in bytes
 * - Resumability: Checks server byte offset via HTTP HEAD before uploading chunks.
 * - Non-Destructive Cancellation: Halts network transfers cleanly without deleting CDN assets.
 * - Accurate moving-average telemetry (speed in MB/s, ETA, percentage, chunk index).
 * - Safe exponential retry on transient connection drops.
 * - Zero storage of tokens or secret keys in plaintext.
 */

import {
  DesktopVideoUploadTicket,
  DesktopUploadProgress,
  UploadProgressState,
} from "../types";

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
export const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB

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

export interface DesktopTusUploadOptions {
  file: File;
  ticket: DesktopVideoUploadTicket;
  chunkSize?: number;
  onProgress?: (progress: DesktopUploadProgress) => void;
  onRefreshTicket?: () => Promise<DesktopVideoUploadTicket>;
  signal?: AbortSignal;
}

export interface DesktopTusUploadResult {
  success: boolean;
  totalBytes: number;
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
 * Direct resumable Bunny Stream TUS uploader.
 */
export async function uploadToBunnyTusDirect(
  options: DesktopTusUploadOptions
): Promise<DesktopTusUploadResult> {
  const {
    file,
    ticket,
    chunkSize = DEFAULT_CHUNK_SIZE,
    onProgress,
    signal,
  } = options;

  const validation = validateVideoFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || "Invalid video file.");
  }

  onProgress?.({
    state: "preparing",
    percentage: 0,
    bytesUploaded: 0,
    totalBytes: file.size,
  });

  let currentTicket = { ...ticket };
  const endpoint = currentTicket.endpoint || "https://video.bunnycdn.com/tusupload";

  const authHeaders: Record<string, string> = {
    AuthorizationSignature: currentTicket.signature,
    AuthorizationExpire: String(currentTicket.expiration),
    LibraryId: String(currentTicket.libraryId),
    VideoId: String(currentTicket.videoId),
    "Tus-Resumable": "1.0.0",
    "Upload-Length": String(file.size),
  };

  const syncAuthHeaders = () => {
    authHeaders.AuthorizationSignature = currentTicket.signature;
    authHeaders.AuthorizationExpire = String(currentTicket.expiration);
    authHeaders.LibraryId = String(currentTicket.libraryId);
    authHeaders.VideoId = String(currentTicket.videoId);
  };

  const metaParts: string[] = [];
  const fileType = file.type || "video/mp4";
  metaParts.push(`filetype ${toBase64(fileType)}`);
  metaParts.push(`filename ${toBase64(file.name)}`);
  authHeaders["Upload-Metadata"] = metaParts.join(",");

  // 1. Resumability: Query server offset via HEAD request
  let offset = 0;
  let resumedFromOffset = 0;

  if (signal?.aborted) {
    throw new Error("UPLOAD_ABORTED");
  }

  // Check ticket expiry before initial HEAD probe
  if (options.onRefreshTicket) {
    const nowSecs = Math.floor(Date.now() / 1000);
    if (currentTicket.expiration && currentTicket.expiration - nowSecs < 60) {
      try {
        currentTicket = await options.onRefreshTicket();
        syncAuthHeaders();
      } catch (refreshErr) {
        console.warn("[TUS Uploader] Initial ticket refresh failed:", refreshErr);
      }
    }
  }

  try {
    let headRes = await fetch(endpoint, {
      method: "HEAD",
      headers: authHeaders,
      signal,
    });

    if ((headRes.status === 401 || headRes.status === 403) && options.onRefreshTicket) {
      try {
        currentTicket = await options.onRefreshTicket();
        syncAuthHeaders();
        headRes = await fetch(endpoint, {
          method: "HEAD",
          headers: authHeaders,
          signal,
        });
      } catch {}
    }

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
    offset = 0;
  }

  // Speed and ETA metrics
  let sampleTime = Date.now();
  let sampleBytes = offset;
  let speedBytesPerSec = 0;

  const totalChunks = Math.ceil(file.size / chunkSize);

  // Immediately emit telemetry if resuming from a non-zero server offset
  if (resumedFromOffset > 0) {
    const resumedPercentage = Math.min(99, Math.round((offset / file.size) * 100));
    const currentChunkIndex = Math.min(totalChunks, Math.floor(offset / chunkSize) + 1);
    onProgress?.({
      state: "uploading",
      percentage: resumedPercentage,
      bytesUploaded: offset,
      totalBytes: file.size,
      speedBytesPerSecond: 0,
      speedFormatted: "Resuming...",
      timeRemainingSeconds: 0,
      timeRemainingFormatted: "Calculating...",
      chunkIndex: currentChunkIndex,
      totalChunks,
    });
  }

  // 2. Chunked Transfer via HTTP PATCH
  while (offset < file.size) {
    if (signal?.aborted) {
      throw new Error("UPLOAD_ABORTED");
    }

    const nextOffset = Math.min(offset + chunkSize, file.size);
    const chunk = file.slice(offset, nextOffset);
    const chunkIndex = Math.floor(offset / chunkSize) + 1;

    // Proactively refresh ticket if approaching expiration (within 60s)
    if (options.onRefreshTicket) {
      const nowSecs = Math.floor(Date.now() / 1000);
      if (currentTicket.expiration && currentTicket.expiration - nowSecs < 60) {
        try {
          currentTicket = await options.onRefreshTicket();
          syncAuthHeaders();
        } catch (refreshErr) {
          console.warn("[TUS Uploader] Proactive ticket refresh failed:", refreshErr);
        }
      }
    }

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
        } else if ((patchRes.status === 401 || patchRes.status === 403) && options.onRefreshTicket) {
          retries--;
          lastError = new Error(
            `Bunny TUS rejected chunk ${chunkIndex}/${totalChunks} authorization (HTTP ${patchRes.status})`
          );
          if (retries === 0) {
            throw lastError;
          }
          try {
            currentTicket = await options.onRefreshTicket();
            syncAuthHeaders();
            await new Promise((r) => setTimeout(r, Math.min(4000, (4 - retries) * 1000)));
            continue;
          } catch (refreshErr) {
            lastError = refreshErr instanceof Error ? refreshErr : new Error("Failed to refresh upload ticket");
            if (retries === 0) throw lastError;
            await new Promise((r) => setTimeout(r, Math.min(4000, (4 - retries) * 1000)));
          }
        } else {
          retries--;
          lastError = new Error(
            `Bunny TUS server rejected chunk ${chunkIndex}/${totalChunks} (HTTP ${patchRes.status} ${patchRes.statusText})`
          );
          if (retries === 0) throw lastError;
          await new Promise((r) => setTimeout(r, Math.min(4000, (4 - retries) * 1000)));
        }
      } catch (err: any) {
        if (signal?.aborted || err?.name === "AbortError") {
          throw new Error("UPLOAD_ABORTED");
        }
        retries--;
        lastError = err instanceof Error ? err : new Error(String(err));
        if (retries === 0) throw lastError;
        await new Promise((r) => setTimeout(r, Math.min(4000, (4 - retries) * 1000)));
      }
    }

    if (!chunkUploaded) {
      throw lastError ?? new Error(`Failed to upload chunk ${chunkIndex}/${totalChunks} after retries exhausted.`);
    }

    // Update Speed & ETA metrics
    const now = Date.now();
    const timeDelta = (now - sampleTime) / 1000;
    if (timeDelta >= 1.0) {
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
    state: "verifying",
    percentage: 100,
    bytesUploaded: file.size,
    totalBytes: file.size,
    speedBytesPerSecond: 0,
    speedFormatted: "--",
    timeRemainingSeconds: 0,
    timeRemainingFormatted: "Verifying...",
  });

  return {
    success: true,
    totalBytes: file.size,
    resumedFromOffset,
    videoId: currentTicket.videoId,
    libraryId: currentTicket.libraryId,
  };
}

/**
 * Controller class for managing upload lifecycle (start, pause, resume, cancel).
 */
export class DesktopTusUploadController {
  private abortController: AbortController | null = null;
  private currentOptions: DesktopTusUploadOptions | null = null;
  private state: UploadProgressState = "idle";
  private isPausedState = false;
  private isCancelledState = false;
  private lastProgress: DesktopUploadProgress | null = null;

  public getState(): UploadProgressState {
    return this.state;
  }

  public isPaused(): boolean {
    return this.isPausedState;
  }

  public isCancelled(): boolean {
    return this.isCancelledState;
  }

  public async start(options: DesktopTusUploadOptions): Promise<DesktopTusUploadResult> {
    this.currentOptions = options;
    this.isPausedState = false;
    this.isCancelledState = false;
    this.abortController = new AbortController();

    const wrappedOnProgress = (progress: DesktopUploadProgress) => {
      this.state = progress.state;
      this.lastProgress = progress;
      options.onProgress?.(progress);
    };

    try {
      const result = await uploadToBunnyTusDirect({
        ...options,
        signal: this.abortController.signal,
        onProgress: wrappedOnProgress,
      });
      this.state = "completed";
      return result;
    } catch (err: any) {
      if (this.isPausedState) {
        this.state = "paused";
        options.onProgress?.({
          state: "paused",
          percentage: this.lastProgress?.percentage ?? 0,
          bytesUploaded: this.lastProgress?.bytesUploaded ?? 0,
          totalBytes: options.file.size,
          speedBytesPerSecond: 0,
          speedFormatted: "0 KB/s",
          timeRemainingSeconds: 0,
          timeRemainingFormatted: "Paused",
          chunkIndex: this.lastProgress?.chunkIndex,
          totalChunks: this.lastProgress?.totalChunks,
        });
        throw new Error("UPLOAD_PAUSED");
      }

      if (this.isCancelledState) {
        this.state = "idle";
        this.lastProgress = null;
        throw new Error("UPLOAD_CANCELLED");
      }

      this.state = "failed";
      throw err;
    }
  }

  public pause(): void {
    if (this.state === "uploading" || this.state === "preparing") {
      this.isPausedState = true;
      this.abortController?.abort();
    }
  }

  public async resume(): Promise<DesktopTusUploadResult | null> {
    if (!this.currentOptions) return null;
    this.isPausedState = false;
    this.state = "resuming";
    return this.start(this.currentOptions);
  }

  public cancel(): void {
    this.isCancelledState = true;
    this.abortController?.abort();
    this.state = "idle";
    this.currentOptions = null;
  }
}
