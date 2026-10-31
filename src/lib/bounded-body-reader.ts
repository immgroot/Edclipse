/**
 * ==============================================================================
 * EDCLIPSE BOUNDED STREAM BODY READER
 * ==============================================================================
 * 
 * Securely reads request body streams with a strict byte-level accumulation ceiling.
 * Defends against:
 * 1. Memory exhaustion / DoS from unbounded stream buffering.
 * 2. Missing, malformed, or misleading Content-Length headers (e.g. chunked transfer attacks).
 * 3. Byte corruption: preserves 100% byte fidelity for cryptographic signature validation.
 */

export interface BoundedBodyResult {
  rawBody: Buffer | null;
  error?: "EMPTY_BODY" | "PAYLOAD_TOO_LARGE" | "READ_ERROR";
  totalBytes: number;
}

export const DEFAULT_MAX_BODY_BYTES = 64 * 1024; // 64 KB

/**
 * Reads a Web API Request stream with a strict byte boundary.
 * 
 * If the body exceeds maxBytes, immediately cancels the underlying stream
 * and returns PAYLOAD_TOO_LARGE without accumulating excess bytes into memory.
 */
export async function readBoundedBody(
  request: Request,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES
): Promise<BoundedBodyResult> {
  // 1. Upfront header check: if Content-Length is explicitly present and exceeds ceiling
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = parseInt(contentLengthHeader.trim(), 10);
    if (!Number.isNaN(declaredLength) && declaredLength > maxBytes) {
      return { rawBody: null, error: "PAYLOAD_TOO_LARGE", totalBytes: declaredLength };
    }
  }

  // 2. Stream availability check
  const bodyStream = request.body;
  if (!bodyStream) {
    return { rawBody: null, error: "EMPTY_BODY", totalBytes: 0 };
  }

  // 3. Chunk-by-chunk bounded accumulation
  const reader = bodyStream.getReader();
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      if (value && value.byteLength > 0) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          // Immediately cancel the reader to terminate TCP data transfer
          try {
            await reader.cancel("Payload exceeded byte ceiling");
          } catch {
            // Ignore stream cancel rejection
          }
          return { rawBody: null, error: "PAYLOAD_TOO_LARGE", totalBytes };
        }

        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      }
    }
  } catch (err: any) {
    return { rawBody: null, error: "READ_ERROR", totalBytes };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore release error if already cancelled
    }
  }

  if (totalBytes === 0 || chunks.length === 0) {
    return { rawBody: null, error: "EMPTY_BODY", totalBytes: 0 };
  }

  return {
    rawBody: Buffer.concat(chunks, totalBytes),
    totalBytes,
  };
}
