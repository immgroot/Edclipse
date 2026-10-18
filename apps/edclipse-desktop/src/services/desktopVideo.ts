/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — SECURE VIDEO API CLIENT SERVICE
 * ============================================================================
 *
 * Implements server-authoritative communication with /api/desktop/videos/*
 * Features:
 * - Automatic token renewal on expiration
 * - Device revocation and permission-denied fail-closed handling
 * - Request deduplication and bounded in-memory caching
 * - Request cancellation via AbortSignal
 * - Rate limiting detection with retry-after guidance
 * - Zero storage of tokens in localStorage and zero Bunny key exposure
 */

import {
  DesktopSession,
  DesktopVideoLibraryResponse,
  DesktopVideoStatusResponse,
  DesktopVideoDetailsResponse,
  DesktopVideoPreviewResponse,
  DesktopVideoUploadTicket,
  DesktopVideoUploadCompletion,
  VideoLibraryFilterOptions,
  VideoLectureAssignment,
} from "../types";
import { refreshDesktopSession, clearSecureSession } from "./desktopAuth";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch, abortAllDesktopRequests, HttpResponse } from "./desktopHttp";

export const DEFAULT_SERVER_URL = "http://localhost:3000"; // legacy fallback

// Custom Security & API Errors
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public retryAfterMs?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class PermissionDeniedError extends ApiError {
  constructor(public capability: string, message?: string) {
    super(
      message || `Insufficient operational authority: required capability "${capability}" is not granted.`,
      403,
      `INSUFFICIENT_CAPABILITY:${capability}`
    );
    this.name = "PermissionDeniedError";
  }
}

export class DeviceRevokedError extends ApiError {
  constructor(message?: string) {
    super(
      message || "Device trust has been revoked by platform security. Desktop session terminated.",
      403,
      "DEVICE_REVOKED"
    );
    this.name = "DeviceRevokedError";
  }
}

export class SessionExpiredError extends ApiError {
  constructor(message?: string) {
    super(
      message || "Staff session has expired or could not be renewed. Please re-authenticate.",
      401,
      "SESSION_EXPIRED"
    );
    this.name = "SessionExpiredError";
  }
}

export class RateLimitError extends ApiError {
  constructor(retryAfterMs?: number) {
    super(
      "API request rate limit exceeded. Please wait a moment before retrying.",
      429,
      "TOO_MANY_REQUESTS",
      retryAfterMs
    );
    this.name = "RateLimitError";
  }
}

// In-Memory Cache Store (Cleared on logout / session termination)
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const memoryCache = new Map<string, CacheEntry<any>>();

// In-Flight Promise Deduplication Map
const activeRequests = new Map<string, Promise<any>>();

/**
 * Clears all in-memory cached video metadata and active requests.
 * MUST be invoked on logout, device revocation, or user switch.
 */
export function clearVideoCache(): void {
  abortAllDesktopRequests();
  memoryCache.clear();
  activeRequests.clear();
}

/**
 * Core authenticated HTTP request dispatcher with auto-refresh and fail-closed handling.
 */
async function authenticatedRequest<T>(
  endpoint: string,
  session: DesktopSession,
  options: {
    method?: string;
    body?: any;
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
    bypassCache?: boolean;
    cacheTtlMs?: number;
  } = {}
): Promise<T> {
  const serverUrl = options.serverUrl || getServerUrl();
  const url = `${serverUrl}${endpoint}`;
  const method = options.method || "GET";
  const cacheKey = `${method}:${url}`;

  // 1. Check in-memory cache for GET requests
  if (method === "GET" && !options.bypassCache) {
    const cached = memoryCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data as T;
    }
  }

  // 2. Request deduplication for concurrent identical in-flight requests
  if (method === "GET" && activeRequests.has(cacheKey)) {
    return activeRequests.get(cacheKey)! as Promise<T>;
  }

  const executeRequest = async (currentSession: DesktopSession): Promise<T> => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${currentSession.accessToken}`,
      Accept: "application/json",
    };

    if (options.body && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
    }

    let response: HttpResponse<any>;
    try {
      response = await desktopFetch(url, {
        method,
        headers,
        body: options.body,
        signal: options.signal,
      });
    } catch (networkErr: any) {
      if (networkErr.name === "AbortError" || networkErr.message === "REQUEST_ABORTED") {
        throw networkErr;
      }
      throw new ApiError(
        `Failed to reach Edclipse server at ${serverUrl}. Please check your connection.`,
        0,
        "NETWORK_ERROR"
      );
    }

    // 3. Handle 401 Unauthorized (Attempt Single Automatic Refresh)
    if (response.status === 401) {
      let isTokenExpired = true;
      const errJson = typeof response.data === "object" ? response.data : {};
      if (errJson.error === "INVALID_TOKEN" || errJson.error === "TOKEN_EXPIRED") {
        isTokenExpired = true;
      }

      if (isTokenExpired && currentSession.refreshToken) {
        try {
          const refreshed = await refreshDesktopSession(currentSession, serverUrl);
          options.onSessionUpdate?.(refreshed);

          // Retry once with new token
          const retryRes = await desktopFetch(url, {
            method,
            headers: {
              ...headers,
              Authorization: `Bearer ${refreshed.accessToken}`,
            },
            body: options.body,
            signal: options.signal,
          });

          if (retryRes.ok) {
            return retryRes.data as T;
          }
        } catch {
          await clearSecureSession();
          clearVideoCache();
          throw new SessionExpiredError();
        }
      }

      await clearSecureSession();
      clearVideoCache();
      throw new SessionExpiredError();
    }

    // 4. Handle 403 Forbidden & Revocations
    if (response.status === 403) {
      const errJson = typeof response.data === "object" ? response.data : {};
      let errCode = errJson.error || "FORBIDDEN";
      let errMsg = errJson.message || "Access denied.";

      if (errCode === "DEVICE_REVOKED") {
        await clearSecureSession();
        clearVideoCache();
        throw new DeviceRevokedError();
      }

      if (errCode === "STAFF_REVOKED") {
        await clearSecureSession();
        clearVideoCache();
        throw new SessionExpiredError("Staff administrative authority has been revoked.");
      }

      if (errCode.startsWith("INSUFFICIENT_CAPABILITY:")) {
        const cap = errCode.split(":")[1];
        throw new PermissionDeniedError(cap, errMsg);
      }

      throw new ApiError(errMsg, 403, errCode);
    }

    // 5. Handle 429 Too Many Requests
    if (response.status === 429) {
      let retryAfter = 60000;
      const errJson = typeof response.data === "object" ? response.data : {};
      if (typeof errJson.retryAfterMs === "number") {
        retryAfter = errJson.retryAfterMs;
      } else if (response.headers["retry-after"]) {
        const sec = parseInt(response.headers["retry-after"], 10);
        if (!isNaN(sec) && sec > 0) retryAfter = sec * 1000;
      }
      throw new RateLimitError(retryAfter);
    }

    // 6. Handle Server & Gateway Errors (500, 502, 504)
    if (!response.ok) {
      const errJson = typeof response.data === "object" ? response.data : {};
      let errText = errJson.error || errJson.message || `Server responded with status ${response.status}`;
      let errCode = errJson.code || `HTTP_${response.status}`;
      throw new ApiError(errText, response.status, errCode);
    }

    const result = response.data;

    // Cache successful GET responses if TTL specified
    if (method === "GET" && options.cacheTtlMs && options.cacheTtlMs > 0) {
      memoryCache.set(cacheKey, {
        data: result,
        expiresAt: Date.now() + options.cacheTtlMs,
      });
    }

    return result as T;
  };


  const requestPromise = executeRequest(session).finally(() => {
    activeRequests.delete(cacheKey);
  });

  if (method === "GET") {
    activeRequests.set(cacheKey, requestPromise);
  }

  return requestPromise;
}

/**
 * Fetches paginated Bunny Stream video library assets with lecture cross-referencing.
 */
export async function fetchVideoLibrary(
  options: VideoLibraryFilterOptions = {},
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal,
  bypassCache = false
): Promise<DesktopVideoLibraryResponse> {
  const queryParams = new URLSearchParams();
  if (options.page) queryParams.set("page", String(Math.max(1, options.page)));
  if (options.itemsPerPage) queryParams.set("itemsPerPage", String(Math.min(100, Math.max(1, options.itemsPerPage))));
  if (options.search?.trim()) queryParams.set("search", options.search.trim());
  if (options.status && options.status !== "ALL") queryParams.set("status", options.status);
  if (options.collection?.trim()) queryParams.set("collection", options.collection.trim());
  if (options.orderBy?.trim()) queryParams.set("orderBy", options.orderBy.trim());

  const queryString = queryParams.toString();
  const endpoint = `/api/desktop/videos/library${queryString ? `?${queryString}` : ""}`;

  return await authenticatedRequest<DesktopVideoLibraryResponse>(endpoint, session, {
    method: "GET",
    signal,
    onSessionUpdate,
    bypassCache,
    cacheTtlMs: 30000, // 30-second TTL
  });
}

/**
 * Checks real-time video processing and transcoding status.
 */
export async function fetchVideoStatus(
  videoId: string,
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal
): Promise<DesktopVideoStatusResponse> {
  const endpoint = `/api/desktop/videos/status?videoId=${encodeURIComponent(videoId.trim())}`;
  return await authenticatedRequest<DesktopVideoStatusResponse>(endpoint, session, {
    method: "GET",
    signal,
    onSessionUpdate,
    bypassCache: true, // Always fetch live status
  });
}

/**
 * Retrieves comprehensive video metadata and all lecture linkages for a single GUID.
 */
export async function fetchVideoDetails(
  videoId: string,
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal,
  bypassCache = false
): Promise<DesktopVideoDetailsResponse> {
  const endpoint = `/api/desktop/videos/details?videoId=${encodeURIComponent(videoId.trim())}`;
  return await authenticatedRequest<DesktopVideoDetailsResponse>(endpoint, session, {
    method: "GET",
    signal,
    onSessionUpdate,
    bypassCache,
    cacheTtlMs: 60000, // 60-second TTL
  });
}

/**
 * Audits lecture, section, and course assignments for one or more video GUIDs.
 */
export async function fetchVideoAssignments(
  videoIds: string | string[],
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal
): Promise<{
  success: boolean;
  assignments: Record<string, VideoLectureAssignment[]>;
  totalAssignedLectures: number;
  queriedVideoCount: number;
}> {
  const idsParam = Array.isArray(videoIds) ? videoIds.join(",") : videoIds;
  const endpoint = `/api/desktop/videos/assignments?videoIds=${encodeURIComponent(idsParam.trim())}`;
  return await authenticatedRequest(endpoint, session, {
    method: "GET",
    signal,
    onSessionUpdate,
    cacheTtlMs: 30000,
  });
}

/**
 * Generates short-lived signed Bunny player embed URL.
 * NEVER cached on disk or logged.
 */
export async function fetchVideoPreview(
  videoId: string,
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal
): Promise<DesktopVideoPreviewResponse> {
  const endpoint = `/api/desktop/videos/preview?videoId=${encodeURIComponent(videoId.trim())}`;
  return await authenticatedRequest<DesktopVideoPreviewResponse>(endpoint, session, {
    method: "GET",
    signal,
    onSessionUpdate,
    bypassCache: false,
    cacheTtlMs: 240000, // 4-minute cache (token is valid for 5 minutes)
  });
}

/**
 * Creates a video object in Bunny Stream and requests presigned TUS upload credentials.
 * Guarded by content.curriculum.video.upload.
 */
export async function createVideoUploadTicket(
  params: {
    title: string;
    fileSize: number;
    fileType?: string;
    libraryId?: string;
    existingVideoId?: string;
  },
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal
): Promise<DesktopVideoUploadTicket> {
  return await authenticatedRequest<DesktopVideoUploadTicket>("/api/desktop/videos/upload", session, {
    method: "POST",
    body: params,
    signal,
    onSessionUpdate,
    bypassCache: true,
  });
}

/**
 * Authoritatively verifies upload completion against the backend and Bunny Stream CDN.
 * Guarded by content.curriculum.video.upload.
 */
export async function verifyVideoUploadCompletion(
  videoId: string,
  session: DesktopSession,
  onSessionUpdate?: (updated: DesktopSession) => void,
  signal?: AbortSignal
): Promise<DesktopVideoUploadCompletion> {
  return await authenticatedRequest<DesktopVideoUploadCompletion>("/api/desktop/videos/upload", session, {
    method: "PATCH",
    body: { videoId: videoId.trim() },
    signal,
    onSessionUpdate,
    bypassCache: true,
  });
}

