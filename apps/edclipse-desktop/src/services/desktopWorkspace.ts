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
    const errMessage = (data && data.error) || response.statusText || `Request failed with status ${response.status}`;
    const errCode = (data && data.code) || `HTTP_${response.status}`;
    throw new WorkspaceApiError(errMessage, response.status, errCode);
  }

  return data as T;
}

// ============================================================================
// WORKSPACE & FOLDER OPERATIONS
// ============================================================================

/**
 * Fetches the default workspace and its root folders.
 */
export async function fetchWorkspace(
  session: DesktopSession,
  options?: RequestOptions
): Promise<{ success: boolean; workspace: WorkspaceItem }> {
  return await workspaceRequest<{ success: boolean; workspace: WorkspaceItem }>(
    "/api/desktop/workspace",
    session,
    { ...options, method: "GET" }
  );
}

/**
 * Fetches folders under a parent folder or root folders.
 */
export async function fetchFolders(
  session: DesktopSession,
  parentId?: string | null,
  options?: RequestOptions
): Promise<{
  success: boolean;
  folders: WorkspaceFolderItem[];
  parentFolder?: WorkspaceFolderItem | null;
  breadcrumbs: WorkspaceBreadcrumbItem[];
}> {
  const query = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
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
  folderId?: string | null;
  search?: string;
  type?: string;
  page?: number;
  limit?: number;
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
  if (params.folderId) queryParts.push(`folderId=${encodeURIComponent(params.folderId)}`);
  if (params.search) queryParts.push(`search=${encodeURIComponent(params.search)}`);
  if (params.type && params.type !== "ALL") queryParts.push(`type=${encodeURIComponent(params.type)}`);
  if (params.page) queryParts.push(`page=${params.page}`);
  if (params.limit) queryParts.push(`limit=${params.limit}`);

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return await workspaceRequest<WorkspaceAssetsResponse>(
    `/api/desktop/workspace/assets${queryString}`,
    session,
    { ...options, method: "GET" }
  );
}

/**
 * Creates or places an asset in a folder.
 */
export async function createAsset(
  session: DesktopSession,
  data: {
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
  options?: RequestOptions
): Promise<{
  success: boolean;
  syncedCount: number;
  newCount: number;
  totalBunnyVideos: number;
}> {
  return await workspaceRequest(
    "/api/desktop/workspace/sync-bunny",
    session,
    { ...options, method: "POST", body: {} }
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

  const formData = new FormData();
  formData.append("file", file);
  if (folderId && folderId !== "root") {
    formData.append("folderId", folderId);
  }
  if (workspaceId) {
    formData.append("workspaceId", workspaceId);
  }

  const makeAttempt = async (token: string) => {
    return await desktopFetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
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

  return data;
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

/**
 * Fetches structured course curriculum with sections and lectures for asset linking.
 */
export async function fetchCurriculumCourses(
  session: DesktopSession,
  courseId?: string,
  options?: RequestOptions
): Promise<{ success: boolean; courses: CurriculumCourseItem[] }> {
  const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : "";
  return await workspaceRequest<{ success: boolean; courses: CurriculumCourseItem[] }>(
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



