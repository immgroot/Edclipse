/**
 * Pure TypeScript / Browser Client for Bunny Stream Resumable TUS Uploads.
 *
 * Implements official Bunny Stream TUS protocol:
 * Endpoint: https://video.bunnycdn.com/tusupload
 * Chunked uploads via HTTP PATCH with Upload-Offset and SHA-256 authorization headers:
 * - AuthorizationSignature: SHA256(LibraryId + ApiKey + Expiration + VideoId)
 * - AuthorizationExpire: Expiration timestamp in seconds
 * - LibraryId: Bunny Video Library ID
 * - VideoId: Video GUID pre-created in library
 * - Upload-Offset: Byte offset of the chunk
 * - Upload-Length: Total file size in bytes
 * - Tus-Resumable: 1.0.0
 * - Content-Type: application/offset+octet-stream
 * - Upload-Metadata: Comma-separated base64 key-value pairs (filetype, title)
 *
 * Zero external npm dependencies.
 */

export interface BunnyTusUploadProgress {
  state: "preparing" | "uploading" | "transfer_complete" | "processing" | "ready" | "failed";
  percentage: number;
  bytesUploaded: number;
  totalBytes: number;
  protocol: "TUS";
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
}

export interface BunnyTusUploadResult {
  success: boolean;
  totalBytes: number;
  protocol: "TUS";
  resumedFromOffset: number;
}

const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5MB chunks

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

export async function uploadToBunnyTus(options: BunnyTusUploadOptions): Promise<BunnyTusUploadResult> {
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
  } = options;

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

  // 1. Resumability Check: query server offset via HEAD request
  let offset = 0;
  let resumedFromOffset = 0;
  try {
    const headRes = await fetch(endpoint, {
      method: "HEAD",
      headers: authHeaders,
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
  } catch {
    // If HEAD is not accepted or fails, start from offset 0
    offset = 0;
  }

  // 2. Chunked Uploads via HTTP PATCH
  while (offset < file.size) {
    const nextOffset = Math.min(offset + chunkSize, file.size);
    const chunk = file.slice(offset, nextOffset);

    let retries = 3;
    let chunkUploaded = false;
    let lastError: Error | null = null;

    while (retries > 0 && !chunkUploaded) {
      try {
        const patchRes = await fetch(endpoint, {
          method: "PATCH",
          headers: {
            ...authHeaders,
            "Upload-Offset": String(offset),
            "Content-Type": "application/offset+octet-stream",
          },
          body: chunk,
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
          lastError = new Error(`Bunny TUS server rejected chunk (HTTP ${patchRes.status} ${patchRes.statusText})`);
          if (retries === 0) throw lastError;
          await new Promise((r) => setTimeout(r, 1500));
        }
      } catch (err: any) {
        retries--;
        lastError = err instanceof Error ? err : new Error(String(err));
        if (retries === 0) {
          throw lastError;
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    const percentage = Math.min(99, Math.round((offset / file.size) * 100));
    onProgress?.({
      state: "uploading",
      percentage,
      bytesUploaded: offset,
      totalBytes: file.size,
      protocol: "TUS",
    });
  }

  // 3. Mark transfer complete
  onProgress?.({
    state: "transfer_complete",
    percentage: 100,
    bytesUploaded: file.size,
    totalBytes: file.size,
    protocol: "TUS",
  });

  return {
    success: true,
    totalBytes: file.size,
    protocol: "TUS",
    resumedFromOffset,
  };
}
