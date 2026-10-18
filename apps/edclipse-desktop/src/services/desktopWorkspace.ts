/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — COURSE WORKSPACE API CLIENT SERVICE
 * ============================================================================
 *
 * Implements server-authoritative communication with /api/desktop/workspace/*
 * Features:
 * - Hierarchical folder navigation with materialized paths and depth protection
 * - Unified asset library (Videos, PDFs, Notes, Archives, Images)
 * - Safe asset unlinking vs. asset soft-deletion
 * - Cycle-detection safe folder relocation
 * - Automatic token renewal on expiration
 * - Safe simulated/dev mode fallback
 */

import {
  DesktopSession,
  WorkspaceItem,
  WorkspaceFolderItem,
  UnifiedAssetItem,
  WorkspaceAssetsResponse,
  WorkspaceBreadcrumbItem,
  AssetType,
  CurriculumCourseItem,
} from "../types";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch, HttpResponse } from "./desktopHttp";
import { refreshDesktopSession } from "./desktopAuth";

// Errors
export class WorkspaceApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "WorkspaceApiError";
  }
}

interface RequestOptions {
  method?: string;
  body?: any;
  signal?: AbortSignal;
  serverUrl?: string;
  onSessionUpdate?: (updated: DesktopSession) => void;
}

/**
 * Dispatches an authenticated request to the workspace API.
 */
async function workspaceRequest<T>(
  endpoint: string,
  session: DesktopSession,
  options: RequestOptions = {}
): Promise<T> {
  const serverUrl = options.serverUrl || getServerUrl();
  const url = `${serverUrl}${endpoint}`;
  const method = options.method || "GET";

  const makeAttempt = async (token: string): Promise<HttpResponse<any>> => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };
    if (options.body && typeof options.body === "object") {
      headers["Content-Type"] = "application/json";
    }

    return await desktopFetch(url, {
      method,
      headers,
      body: options.body,
      signal: options.signal,
    });
  };

  let response: HttpResponse<any>;
  try {
    response = await makeAttempt(session.accessToken);
  } catch (networkErr: any) {
    if (networkErr.name === "AbortError" || networkErr.message === "REQUEST_ABORTED") {
      throw networkErr;
    }
    throw new WorkspaceApiError(
      `Failed to reach Edclipse server at ${serverUrl}. Please check your connection.`,
      0,
      "NETWORK_ERROR"
    );
  }

  // Handle 401 Unauthorized (Attempt single refresh)
  if (response.status === 401 && session.refreshToken) {
    try {
      const refreshed = await refreshDesktopSession(session, serverUrl);
      options.onSessionUpdate?.(refreshed);
      response = await makeAttempt(refreshed.accessToken);
    } catch (_refreshErr) {
      throw new WorkspaceApiError(
        "Staff session has expired. Please re-authenticate.",
        401,
        "SESSION_EXPIRED"
      );
    }
  }

  const data = response.data;

  if (!response.ok) {
    let errMessage = (data && data.error) || response.statusText || `Request failed with status ${response.status}`;
    const errCode = (data && data.code) || `HTTP_${response.status}`;

    // Translate technical "Unknown action: <ACTION>" into human-actionable capability mismatch
    if (typeof errMessage === "string" && errMessage.includes("Unknown action:")) {
      const actionName = errMessage.replace("Unknown action:", "").trim();
      errMessage = `Server Compatibility Notice: The connected server (${serverUrl}) does not support the action "${actionName}". The Edclipse backend deployment must be updated to support this Desktop v1.2.1 curriculum feature.`;
    }

    throw new WorkspaceApiError(errMessage, response.status, errCode);
  }

  return data as T;
}

export interface ServerCapabilitiesResult {
  success: boolean;
  version?: string;
  apiVersion?: string;
  supportedCurriculumActions?: string[];
  features?: Record<string, boolean>;
  isCompatible?: boolean;
}

/**
 * Fetches server-advertised capabilities for version negotiation.
 */
export async function fetchServerCapabilities(
  serverUrl: string = getServerUrl()
): Promise<ServerCapabilitiesResult> {
  try {
    const res = await desktopFetch(`${serverUrl}/api/desktop/capabilities`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (res.ok && res.data?.success) {
      return {
        ...res.data,
        isCompatible: true,
      };
    }
    return {
      success: false,
      isCompatible: false,
    };
  } catch {
    return {
      success: false,
      isCompatible: false,
    };
  }
}

// ============================================================================
// WORKSPACE & FOLDER OPERATIONS
// ============================================================================

/**
 * Fetches the default workspace and its root folders.
 * Optionally scoped to a specific courseId.
 */
export async function fetchWorkspace(
  session: DesktopSession,
  courseIdOrOptions?: string | null | RequestOptions,
  options?: RequestOptions
): Promise<{ success: boolean; workspace: WorkspaceItem }> {
  let courseId: string | null = null;
  let reqOptions: RequestOptions = {};

  if (typeof courseIdOrOptions === "string" || courseIdOrOptions === null) {
    courseId = courseIdOrOptions;
    reqOptions = options || {};
  } else if (typeof courseIdOrOptions === "object" && courseIdOrOptions !== null) {
    reqOptions = courseIdOrOptions;
  } else if (options) {
    reqOptions = options;
  }

  const endpoint = courseId
    ? `/api/desktop/workspace?courseId=${encodeURIComponent(courseId)}`
    : "/api/desktop/workspace";

  return await workspaceRequest<{ success: boolean; workspace: WorkspaceItem }>(
    endpoint,
    session,
    { ...reqOptions, method: "GET" }
  );
}

/**
 * Fetches folders under a parent folder or root folders.
 */
export async function fetchFolders(
  session: DesktopSession,
  parentId?: string | null,
  workspaceId?: string | null,
  options?: RequestOptions
): Promise<{
  success: boolean;
  folders: WorkspaceFolderItem[];
  parentFolder?: WorkspaceFolderItem | null;
  breadcrumbs: WorkspaceBreadcrumbItem[];
}> {
  const queryParts: string[] = [];
  if (workspaceId) queryParts.push(`workspaceId=${encodeURIComponent(workspaceId)}`);
  if (parentId) queryParts.push(`parentId=${encodeURIComponent(parentId)}`);
  const query = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return await workspaceRequest(
    `/api/desktop/workspace/folders${query}`,
    session,
    { ...options, method: "GET" }
  );
}

/**
 * Creates a new folder inside the workspace.
 */
export async function createFolder(
  session: DesktopSession,
  data: {
    name: string;
    workspaceId?: string | null;
    parentId?: string | null;
    courseId?: string | null;
    color?: string | null;
    icon?: string | null;
  },
  options?: RequestOptions
): Promise<{ success: boolean; folder: WorkspaceFolderItem }> {
  return await workspaceRequest(
    "/api/desktop/workspace/folders",
    session,
    { ...options, method: "POST", body: data }
  );
}

/**
 * Updates an existing folder (rename, change color/icon, or move).
 */
export async function updateFolder(
  session: DesktopSession,
  folderId: string,
  data: {
    name?: string;
    color?: string | null;
    icon?: string | null;
    targetParentId?: string | null;
  },
  options?: RequestOptions
): Promise<{ success: boolean; folder: WorkspaceFolderItem }> {
  return await workspaceRequest(
    `/api/desktop/workspace/folders/${encodeURIComponent(folderId)}`,
    session,
    { ...options, method: "PATCH", body: data }
  );
}

/**
 * Deletes a folder (soft delete, unlinking placements).
 */
export async function deleteFolder(
  session: DesktopSession,
  folderId: string,
  options?: RequestOptions
): Promise<{ success: boolean; deletedCount: number }> {
  return await workspaceRequest(
    `/api/desktop/workspace/folders/${encodeURIComponent(folderId)}`,
    session,
    { ...options, method: "DELETE" }
  );
}

// ============================================================================
// ASSET OPERATIONS
// ============================================================================

export interface FetchAssetsParams {
  workspaceId?: string | null;
  folderId?: string | null;
  search?: string;
  type?: string;
  page?: number;
  limit?: number;
}

/**
 * Normalizes an asset object from server Prisma representation to desktop UnifiedAssetItem.
 */
export function normalizeAsset(raw: any): UnifiedAssetItem {
  if (!raw) return raw;
  return {
    id: raw.id,
    title: raw.title || raw.fileName || "Untitled Asset",
    slug: raw.slug || raw.id,
    assetType: (raw.assetType || raw.type || "OTHER") as AssetType,
    storageProvider: (raw.storageProvider || raw.provider || "bunny_stream") as any,
    bunnyVideoId: raw.bunnyVideoId || (raw.provider === "bunny_stream" ? raw.providerRef : null),
    bunnyStoragePath: raw.bunnyStoragePath || (raw.provider === "bunny_storage" ? raw.providerRef : null),
    mimeType: raw.mimeType || null,
    byteSize: raw.byteSize !== undefined ? Number(raw.byteSize) : Number(raw.fileSize || 0),
    durationSeconds: raw.durationSeconds !== undefined ? raw.durationSeconds : (raw.duration || 0),
    thumbnailUrl: raw.thumbnailUrl || null,
    playbackUrl: raw.playbackUrl || null,
    downloadUrl: raw.downloadUrl || null,
    version: raw.version || 1,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    metadata: typeof raw.metadata === "string" ? JSON.parse(raw.metadata) : (raw.metadata || null),
    createdAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: raw.updatedAt ? new Date(raw.updatedAt).toISOString() : new Date().toISOString(),
    placements: raw.placements || [],
    lectureAssociations: raw.lectureAssociations || [],
    courseAssociations: raw.courseAssociations || [],
    placementCount: raw.placementCount ?? (raw.placements?.length || 0),
  };
}

/**
 * Fetches assets with optional folder, type, and search filters.
 */
export async function fetchAssets(
  session: DesktopSession,
  params: FetchAssetsParams = {},
  options?: RequestOptions
): Promise<WorkspaceAssetsResponse> {
  const queryParts: string[] = [];
  if (params.workspaceId) queryParts.push(`workspaceId=${encodeURIComponent(params.workspaceId)}`);
  if (params.folderId) queryParts.push(`folderId=${encodeURIComponent(params.folderId)}`);
  if (params.search) queryParts.push(`search=${encodeURIComponent(params.search)}`);
  if (params.type && params.type !== "ALL") queryParts.push(`type=${encodeURIComponent(params.type)}`);
  if (params.page) queryParts.push(`page=${params.page}`);
  if (params.limit) queryParts.push(`limit=${params.limit}`);

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  const rawRes = await workspaceRequest<any>(
    `/api/desktop/workspace/assets${queryString}`,
    session,
    { ...options, method: "GET" }
  );

  const rawList = rawRes?.items || rawRes?.assets || [];
  const items = Array.isArray(rawList) ? rawList.map(normalizeAsset) : [];
  const total = rawRes?.totalItems ?? rawRes?.totalCount ?? items.length;

  return {
    success: true,
    folderId: params.folderId,
    totalItems: total,
    currentPage: rawRes?.page || params.page || 1,
    itemsPerPage: rawRes?.limit || params.limit || 50,
    items,
  };
}

/**
 * Creates or places an asset in a folder.
 */
export async function createAsset(
  session: DesktopSession,
  data: {
    workspaceId?: string | null;
    title: string;
    assetType: AssetType;
    folderId?: string | null;
    bunnyVideoId?: string | null;
    bunnyStoragePath?: string | null;
    mimeType?: string | null;
    byteSize?: number;
    durationSeconds?: number | null;
    metadata?: Record<string, any>;
  },
  options?: RequestOptions
): Promise<{ success: boolean; asset: UnifiedAssetItem }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets",
    session,
    { ...options, method: "POST", body: data }
  );
}

/**
 * Updates an asset's title, description, or tags.
 */
export async function updateAsset(
  session: DesktopSession,
  assetId: string,
  data: {
    title?: string;
    description?: string;
    tags?: string[];
  },
  options?: RequestOptions
): Promise<{ success: boolean; asset: UnifiedAssetItem }> {
  return await workspaceRequest(
    `/api/desktop/workspace/assets/${encodeURIComponent(assetId)}`,
    session,
    { ...options, method: "PATCH", body: data }
  );
}

/**
 * Deletes or unlinks an asset.
 * If folderId is provided, the asset is simply unlinked from that folder.
 * If folderId is omitted, the asset is soft-deleted globally.
 */
export async function deleteAsset(
  session: DesktopSession,
  assetId: string,
  folderId?: string | null,
  options?: RequestOptions
): Promise<{ success: boolean; action: "unlinked" | "deleted" }> {
  const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
  return await workspaceRequest(
    `/api/desktop/workspace/assets/${encodeURIComponent(assetId)}${query}`,
    session,
    { ...options, method: "DELETE" }
  );
}

/**
 * Links an asset to a lecture or course.
 */
export async function linkAsset(
  session: DesktopSession,
  data: {
    assetId: string;
    lectureId?: string | null;
    courseId?: string | null;
    relationshipType?: "PRIMARY_VIDEO" | "SUPPLEMENTARY_RESOURCE" | "DOWNLOADABLE_ASSET" | "NOTE";
  },
  options?: RequestOptions
): Promise<{ success: boolean; link: any }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets/link",
    session,
    { ...options, method: "POST", body: data }
  );
}

/**
 * Synchronizes existing Bunny Stream videos into the workspace as canonical assets.
 */
export async function syncBunnyVideos(
  session: DesktopSession,
  params?: {
    workspaceId?: string | null;
    folderId?: string | null;
  },
  options?: RequestOptions
): Promise<{
  success: boolean;
  syncedCount: number;
  newCount: number;
  alreadyRegistered: number;
  totalBunnyItems: number;
}> {
  return await workspaceRequest(
    "/api/desktop/workspace/sync-bunny",
    session,
    {
      ...options,
      method: "POST",
      body: {
        workspaceId: params?.workspaceId || undefined,
        folderId: params?.folderId || undefined,
      },
    }
  );
}

/**
 * Uploads a non-stream educational resource (PDF, note, doc, archive, image) to Bunny Storage.
 */
export async function uploadResource(
  session: DesktopSession,
  file: File,
  folderId?: string | null,
  workspaceId?: string | null,
  options?: RequestOptions
): Promise<{ success: boolean; asset: UnifiedAssetItem }> {
  const serverUrl = options?.serverUrl || getServerUrl();
  const url = `${serverUrl}/api/desktop/workspace/resources/upload`;

  const isText =
    file.type?.startsWith("text/") ||
    file.name.endsWith(".vtt") ||
    file.name.endsWith(".srt") ||
    file.name.endsWith(".txt") ||
    file.name.endsWith(".json") ||
    file.name.endsWith(".md");

  let bodyPayload: any;
  if (isText) {
    const textContent = await file.text();
    bodyPayload = {
      fileName: file.name,
      title: file.name,
      mimeType: file.type || (file.name.endsWith(".vtt") ? "text/vtt" : "text/plain"),
      contentText: textContent,
      folderId: folderId && folderId !== "root" ? folderId : null,
      workspaceId: workspaceId || null,
    };
  } else {
    const formData = new FormData();
    formData.append("file", file);
    if (folderId && folderId !== "root") {
      formData.append("folderId", folderId);
    }
    if (workspaceId) {
      formData.append("workspaceId", workspaceId);
    }
    bodyPayload = formData;
  }

  const makeAttempt = async (token: string) => {
    return await desktopFetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: bodyPayload,
      signal: options?.signal,
    });
  };

  let response = await makeAttempt(session.accessToken);
  if (response.status === 401 && session.refreshToken) {
    const refreshed = await refreshDesktopSession(session, serverUrl);
    options?.onSessionUpdate?.(refreshed);
    response = await makeAttempt(refreshed.accessToken);
  }

  const data = response.data;
  if (!response.ok) {
    throw new WorkspaceApiError(
      (data && data.error) || "Failed to upload resource.",
      response.status,
      (data && data.code) || `HTTP_${response.status}`
    );
  }

  return {
    ...data,
    asset: normalizeAsset(data.asset),
  };
}

/**
 * Returns the download URL for a stored workspace resource.
 */
export function getResourceDownloadUrl(assetId: string, expiresInSeconds: number = 3600): string {
  const serverUrl = getServerUrl();
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return `${serverUrl}/api/desktop/workspace/resources/download?assetId=${encodeURIComponent(
    assetId
  )}&expires=${expires}`;
}

export interface FetchCurriculumCoursesOptions {
  courseId?: string;
  page?: number;
  limit?: number;
  search?: string;
}

/**
 * Fetches structured course curriculum with sections and lectures for asset linking.
 * Supports course-scoping (?courseId=...) and bounded pagination (?page=1&limit=50&search=...).
 */
export async function fetchCurriculumCourses(
  session: DesktopSession,
  courseIdOrOptions?: string | FetchCurriculumCoursesOptions,
  options?: RequestOptions
): Promise<{
  success: boolean;
  courses: CurriculumCourseItem[];
  pagination?: {
    page: number;
    limit: number;
    totalCourses: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}> {
  const params = new URLSearchParams();
  if (typeof courseIdOrOptions === "string") {
    if (courseIdOrOptions) params.set("courseId", courseIdOrOptions);
  } else if (courseIdOrOptions && typeof courseIdOrOptions === "object") {
    if (courseIdOrOptions.courseId) params.set("courseId", courseIdOrOptions.courseId);
    if (courseIdOrOptions.page) params.set("page", String(courseIdOrOptions.page));
    if (courseIdOrOptions.limit) params.set("limit", String(courseIdOrOptions.limit));
    if (courseIdOrOptions.search) params.set("search", courseIdOrOptions.search);
  }

  const query = params.toString() ? `?${params.toString()}` : "";
  return await workspaceRequest(
    `/api/desktop/workspace/lectures${query}`,
    session,
    { ...options, method: "GET" }
  );
}

/**
 * Links a canonical workspace asset to a course lecture.
 */
export async function linkAssetToLecture(
  session: DesktopSession,
  data: {
    assetId: string;
    lectureId: string;
    role?: string;
    isDownloadable?: boolean;
    studentVisibility?: boolean;
  },
  options?: RequestOptions
): Promise<{ success: boolean; link: any }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets/link",
    session,
    {
      ...options,
      method: "POST",
      body: {
        action: "LINK",
        ...data,
      },
    }
  );
}

/**
 * Unlinks a canonical workspace asset from a course lecture.
 */
export async function unlinkAssetFromLecture(
  session: DesktopSession,
  assetId: string,
  lectureId: string,
  options?: RequestOptions
): Promise<{ success: boolean; unlinked: boolean }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets/link",
    session,
    {
      ...options,
      method: "POST",
      body: {
        action: "UNLINK",
        assetId,
        lectureId,
      },
    }
  );
}

/**
 * Places multiple assets into a folder in a single batch.
 */
export async function bulkPlaceAssets(
  session: DesktopSession,
  assetIds: string[],
  folderId: string,
  options?: RequestOptions
): Promise<{ success: boolean; count: number }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets/bulk",
    session,
    {
      ...options,
      method: "POST",
      body: {
        action: "BULK_PLACE",
        assetIds,
        folderId,
      },
    }
  );
}

/**
 * Unlinks multiple assets from a folder in a single batch.
 */
export async function bulkUnlinkFolderPlacements(
  session: DesktopSession,
  assetIds: string[],
  folderId: string,
  options?: RequestOptions
): Promise<{ success: boolean; count: number }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets/bulk",
    session,
    {
      ...options,
      method: "POST",
      body: {
        action: "BULK_UNLINK_FOLDER",
        assetIds,
        folderId,
      },
    }
  );
}

/**
 * Soft deletes multiple assets globally across the workspace.
 */
export async function bulkDeleteAssets(
  session: DesktopSession,
  assetIds: string[],
  options?: RequestOptions
): Promise<{ success: boolean; count: number }> {
  return await workspaceRequest(
    "/api/desktop/workspace/assets/bulk",
    session,
    {
      ...options,
      method: "POST",
      body: {
        action: "BULK_DELETE_GLOBALLY",
        assetIds,
      },
    }
  );
}

export interface StorageConfigStatus {
  success: boolean;
  provider: string;
  isConfigured: boolean;
  zoneName: string | null;
  status: "CONFIGURED" | "NOT_CONFIGURED";
  message: string;
}

/**
 * Checks server cloud storage configuration status.
 */
export async function fetchStorageConfig(
  session: DesktopSession,
  options?: RequestOptions
): Promise<StorageConfigStatus> {
  return await workspaceRequest<StorageConfigStatus>(
    "/api/desktop/workspace/resources/upload",
    session,
    {
      ...options,
      method: "GET",
    }
  );
}

/**
 * Executes a curriculum mutation action on the server.
 */
export async function mutateCurriculum<T = any>(
  session: DesktopSession,
  payload: any,
  options?: RequestOptions
): Promise<T> {
  return await workspaceRequest<T>(
    "/api/desktop/curriculum",
    session,
    {
      ...options,
      method: "POST",
      body: payload,
    }
  );
}

/**
 * Fetches full curriculum tree for a specific course or all courses.
 */
export async function fetchCourseCurriculum(
  session: DesktopSession,
  courseId?: string,
  options?: RequestOptions
): Promise<any> {
  const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  return await workspaceRequest(
    `/api/desktop/curriculum${query}`,
    session,
    { ...options, method: "GET" }
  );
}

// ============================================================================
// BULK PUBLISHING & STATUS MANAGEMENT HELPERS (Phase 1)
// ============================================================================

/**
 * Toggles a section's status between DRAFT and PUBLISHED.
 */
export async function setSectionStatus(
  session: DesktopSession,
  params: { sectionId: string; status: "DRAFT" | "PUBLISHED" },
  options?: RequestOptions
): Promise<{ success: boolean; section: any }> {
  return await mutateCurriculum(
    session,
    { action: "SET_SECTION_STATUS", ...params },
    options
  );
}

/**
 * Toggles a lecture's status between DRAFT and PUBLISHED (guarded by video source check).
 */
export async function setLectureStatus(
  session: DesktopSession,
  params: { lectureId: string; status: "DRAFT" | "PUBLISHED" },
  options?: RequestOptions
): Promise<{ success: boolean; lecture: any }> {
  return await mutateCurriculum(
    session,
    { action: "SET_LECTURE_STATUS", ...params },
    options
  );
}

/**
 * Bulk updates lecture statuses across course, section, or arbitrary multi-selection.
 */
export async function bulkSetLectureStatus(
  session: DesktopSession,
  params: {
    courseId?: string;
    sectionId?: string;
    lectureIds?: string[];
    status: "DRAFT" | "PUBLISHED";
    allowPartial?: boolean;
  },
  options?: RequestOptions
): Promise<{
  success: boolean;
  updatedCount: number;
  skippedCount: number;
  skippedLectures: { id: string; title: string; reason: string }[];
}> {
  return await mutateCurriculum(
    session,
    { action: "BULK_SET_LECTURE_STATUS", ...params },
    options
  );
}

/**
 * Atomically publishes an entire course, its sections, and all ready lectures.
 */
export async function bulkPublishCourse(
  session: DesktopSession,
  params: {
    courseId: string;
    publishSections?: boolean;
    publishReadyLectures?: boolean;
    allowPartial?: boolean;
  },
  options?: RequestOptions
): Promise<{
  success: boolean;
  course: any;
  sectionsUpdated: number;
  lecturesPublished: number;
  skippedCount: number;
  skippedLectures: { id: string; title: string }[];
}> {
  return await mutateCurriculum(
    session,
    { action: "BULK_PUBLISH_COURSE", ...params },
    options
  );
}

/**
 * Safely reverts an entire course, its sections, and lectures back to DRAFT.
 */
export async function bulkUnpublishCourse(
  session: DesktopSession,
  params: {
    courseId: string;
    unpublishSections?: boolean;
    unpublishLectures?: boolean;
  },
  options?: RequestOptions
): Promise<{
  success: boolean;
  course: any;
  sectionsUpdated: number;
  lecturesUpdated: number;
}> {
  return await mutateCurriculum(
    session,
    { action: "BULK_UNPUBLISH_COURSE", ...params },
    options
  );
}

/**
 * Audits pre-publication readiness and returns issues, blockers, and recommendations.
 */
export async function checkCourseReadiness(
  session: DesktopSession,
  courseId: string,
  options?: RequestOptions
): Promise<{ success: boolean; report: any }> {
  return await mutateCurriculum(
    session,
    { action: "CHECK_COURSE_READINESS", courseId },
    options
  );
}

export interface BulkSubtitlesResponse {
  success: boolean;
  courseId: string | null;
  totalLectures: number;
  lecturesWithSubtitlesCount: number;
  missingSubtitlesCount: number;
  coveragePercent: number;
  captionsMap: Record<string, Array<{ srclang: string; label: string }>>;
  details: Array<{
    lectureId: string;
    lectureTitle: string;
    sortOrder: number;
    sectionId: string;
    sectionTitle: string;
    bunnyVideoId: string | null;
    hasBunnyCaptions: boolean;
    hasWorkspaceTranscript: boolean;
    hasCaptions: boolean;
    captions: Array<{ srclang: string; label: string }>;
    transcripts: Array<{
      assetId: string;
      title: string;
      provider: string;
      providerRef: string;
      fileSize: number;
    }>;
  }>;
}

/**
 * Fetches unified subtitle and caption tracks across all course lectures in a single call.
 * Replaces N+1 serial HTTP queries with an atomic, token-refreshed request.
 */
export async function fetchBulkSubtitles(
  session: DesktopSession,
  courseId?: string,
  options?: RequestOptions
): Promise<BulkSubtitlesResponse> {
  const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  return await workspaceRequest<BulkSubtitlesResponse>(
    `/api/desktop/curriculum/subtitles/bulk${query}`,
    session,
    { ...options, method: "GET" }
  );
}





