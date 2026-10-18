import React, { useState, useEffect, useCallback, useRef } from "react";
import { FolderTreeView } from "../components/workspace/FolderTreeView";
import { AssetCard } from "../components/workspace/AssetCard";
import { AssetTableView } from "../components/workspace/AssetTableView";
import { CreateFolderModal } from "../components/workspace/CreateFolderModal";
import { MoveFolderModal } from "../components/workspace/MoveFolderModal";
import { AddToFolderModal } from "../components/workspace/AddToFolderModal";
import { BulkAddToFolderModal } from "../components/workspace/BulkAddToFolderModal";
import { AssetInspectorModal } from "../components/workspace/AssetInspectorModal";
import { ResourceUploadModal } from "../components/workspace/ResourceUploadModal";
import { StandbyReconciliationModal } from "../components/workspace/StandbyReconciliationModal";
import { LinkLectureModal } from "../components/workspace/LinkLectureModal";
import { VideoPreviewModal } from "../components/VideoPreviewModal";
import { CourseWorkspaceSwitcher } from "../components/workspace/CourseWorkspaceSwitcher";
import { SearchInput } from "../components/ui/SearchInput";
import { Button } from "../components/ui/Button";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  DesktopSession,
  WorkspaceFolderItem,
  UnifiedAssetItem,
  WorkspaceBreadcrumbItem,
  DesktopVideoItem,
  WorkspaceVideoContext,
} from "../types";
import {
  fetchWorkspace,
  fetchFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  fetchAssets,
  createAsset,
  updateAsset,
  deleteAsset,
  syncBunnyVideos,
  unlinkAssetFromLecture,
  bulkPlaceAssets,
  bulkUnlinkFolderPlacements,
  bulkDeleteAssets,
} from "../services/desktopWorkspace";
import {
  Folder,
  FolderPlus,
  RefreshCw,
  LayoutGrid,
  List,
  ChevronRight,
  HardDrive,
  CloudLightning,
  CheckCircle,
  AlertTriangle,
  UploadCloud,
  Trash2,
  X,
  Move,
} from "lucide-react";

export interface OperationFeedback {
  type: "success" | "error" | "warning" | "info";
  title: string;
  message: string;
  details?: string;
}

export interface CourseWorkspaceViewProps {
  session: DesktopSession | null;
  activeCourseId?: string | null;
  onSelectCourseId?: (courseId: string | null) => void;
  onSessionUpdate?: (updated: DesktopSession) => void;
  onNavigateVideos?: () => void;
  onNavigateHome?: () => void;
  onNavigateStudioWithVideo?: (ctx: WorkspaceVideoContext) => void;
}

export const CourseWorkspaceView: React.FC<CourseWorkspaceViewProps> = ({
  session,
  activeCourseId = null,
  onSelectCourseId,
  onSessionUpdate,
  onNavigateVideos: _onNavigateVideos,
  onNavigateHome,
  onNavigateStudioWithVideo,
}) => {
  // Check RBAC 4.0 Capability
  const canAccessWorkspace = Boolean(
    session?.capabilities?.["content.curriculum.view"] ||
    session?.capabilities?.["content.curriculum.video.browse"] ||
    session?.isSimulated
  );

  // Active Navigation & Filter State
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [_workspaceName, setWorkspaceName] = useState<string>("Master Course Library");
  const [isWorkspaceInitialized, setIsWorkspaceInitialized] = useState<boolean>(false);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [viewMode, setViewModeState] = useState<"grid" | "table">(() => {
    try {
      return (localStorage.getItem("edclipse_workspace_viewMode") as "grid" | "table") || "grid";
    } catch {
      return "grid";
    }
  });

  const setViewMode = (mode: "grid" | "table") => {
    setViewModeState(mode);
    try {
      localStorage.setItem("edclipse_workspace_viewMode", mode);
    } catch {}
  };

  const [page, setPage] = useState<number>(1);
  const itemsPerPage = 24;

  // Data State
  const [folderTree, setFolderTree] = useState<WorkspaceFolderItem[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<WorkspaceBreadcrumbItem[]>([]);
  const [assets, setAssets] = useState<UnifiedAssetItem[]>([]);
  const [totalAssets, setTotalAssets] = useState<number>(0);
  const [activeFolder, setActiveFolder] = useState<WorkspaceFolderItem | null>(null);
  const [childFolders, setChildFolders] = useState<WorkspaceFolderItem[]>([]);

  // Loading & Action State
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isSyncingBunny, setIsSyncingBunny] = useState<boolean>(false);
  const [syncResult, setSyncResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [operationFeedback, setOperationFeedback] = useState<OperationFeedback | null>(null);
  const [initRetryTrigger, setInitRetryTrigger] = useState<number>(0);

  // Stale-request prevention refs
  const initReqIdRef = useRef<number>(0);
  const treeReqIdRef = useRef<number>(0);
  const contentReqIdRef = useRef<number>(0);

  // Auto-dismiss transient feedback
  useEffect(() => {
    if (operationFeedback && (operationFeedback.type === "success" || operationFeedback.type === "info")) {
      const timer = setTimeout(() => {
        setOperationFeedback(null);
      }, 6000);
      return () => clearTimeout(timer);
    }
  }, [operationFeedback]);

  // Modal State
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState<boolean>(false);
  const [createFolderParentId, setCreateFolderParentId] = useState<string | null>(null);
  const [movingFolder, setMovingFolder] = useState<WorkspaceFolderItem | null>(null);
  const [selectedAssetForFolder, setSelectedAssetForFolder] = useState<UnifiedAssetItem | null>(null);
  const [inspectedAsset, setInspectedAsset] = useState<UnifiedAssetItem | null>(null);
  const [previewVideoItem, setPreviewVideoItem] = useState<DesktopVideoItem | null>(null);
  const [isResourceUploadOpen, setIsResourceUploadOpen] = useState<boolean>(false);
  const [isReconciliationOpen, setIsReconciliationOpen] = useState<boolean>(false);
  const [linkingAsset, setLinkingAsset] = useState<UnifiedAssetItem | null>(null);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [isBulkAddToFolderOpen, setIsBulkAddToFolderOpen] = useState<boolean>(false);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Callback and session refs to ensure stable effect execution
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const onSelectCourseIdRef = useRef(onSelectCourseId);
  useEffect(() => {
    onSelectCourseIdRef.current = onSelectCourseId;
  }, [onSelectCourseId]);

  const onSessionUpdateRef = useRef(onSessionUpdate);
  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate;
  }, [onSessionUpdate]);

  // Reset folder navigation, pagination, and asset selections only when the effective workspace actually changes
  useEffect(() => {
    setActiveFolderId(null);
    setPage(1);
    setSelectedAssetIds(new Set());
  }, [activeWorkspaceId]);

  // Discover and initialize Canonical or Scoped Workspace
  useEffect(() => {
    let isMounted = true;
    async function initWorkspace() {
      if (!sessionRef.current || !canAccessWorkspace) {
        setIsLoading(false);
        setIsWorkspaceInitialized(false);
        setActiveWorkspaceId(null);
        setWorkspaceName("Master Course Library");
        setFolderTree([]);
        setAssets([]);
        setChildFolders([]);
        return;
      }

      const currentSession = sessionRef.current;
      const reqId = ++initReqIdRef.current;
      // Invalidate previous workspace state during scope transitions
      setIsWorkspaceInitialized(false);
      setActiveWorkspaceId(null);
      setFolderTree([]);
      setAssets([]);
      setChildFolders([]);
      setIsLoading(true);
      setError(null);

      try {
        const wsRes = await fetchWorkspace(currentSession, activeCourseId, {
          onSessionUpdate: (updated) => onSessionUpdateRef.current?.(updated),
        });
        if (isMounted && reqId === initReqIdRef.current && wsRes?.workspace) {
          setActiveWorkspaceId(wsRes.workspace.id);
          if (wsRes.workspace.name) {
            setWorkspaceName(wsRes.workspace.name);
          } else {
            setWorkspaceName(activeCourseId ? "Scoped Course Workspace" : "Master Course Library");
          }
          setIsWorkspaceInitialized(true);
        }
      } catch (err: any) {
        console.warn("Workspace discovery fallback:", err);
        if (isMounted && reqId === initReqIdRef.current) {
          // If a scoped course failed, check if it's permanently gone (404/403) or transient
          if (activeCourseId) {
            const isGone = err?.status === 404 || err?.status === 403;
            setOperationFeedback({
              type: "warning",
              title: isGone ? "Course Workspace Unavailable" : "Course Workspace Connection Warning",
              message: isGone
                ? "Course workspace not found or not accessible. Reverting to Master Course Library."
                : "Could not reach the course workspace. Please check your connection and try again.",
              details: err.message,
            });

            // Revert to Master Library ONLY if the course is confirmed inaccessible/deleted
            if (isGone) {
              onSelectCourseIdRef.current?.(null);

              try {
                const fallbackWs = await fetchWorkspace(currentSession, null, {
                  onSessionUpdate: (updated) => onSessionUpdateRef.current?.(updated),
                });
                if (isMounted && reqId === initReqIdRef.current && fallbackWs?.workspace) {
                  setActiveWorkspaceId(fallbackWs.workspace.id);
                  setWorkspaceName(fallbackWs.workspace.name || "Master Course Library");
                  setIsWorkspaceInitialized(true);
                }
              } catch {}
            } else {
              // On transient failures for a scoped course, do not leak previous workspace state
              setActiveWorkspaceId(null);
              setFolderTree([]);
              setAssets([]);
              setChildFolders([]);
              setIsWorkspaceInitialized(false);
              return;
            }
          }
          setIsWorkspaceInitialized(true);
        }
      } finally {
        if (isMounted && reqId === initReqIdRef.current) {
          setIsLoading(false);
        }
      }
    }
    initWorkspace();
    return () => {
      isMounted = false;
    };
  }, [session?.user?.id, canAccessWorkspace, activeCourseId, initRetryTrigger]);

  // Load Folder Hierarchy & Tree
  const loadFolderTree = useCallback(async () => {
    if (!session || !canAccessWorkspace || !isWorkspaceInitialized) return;
    const reqId = ++treeReqIdRef.current;
    try {
      const res = await fetchFolders(session, null, activeWorkspaceId, { onSessionUpdate });
      if (reqId === treeReqIdRef.current && res && res.folders) {
        setFolderTree(res.folders);
      }
    } catch (err: any) {
      if (reqId === treeReqIdRef.current) {
        console.error("Failed to load folder tree:", err);
      }
    }
  }, [session, canAccessWorkspace, isWorkspaceInitialized, activeWorkspaceId, onSessionUpdate]);

  // Load Current View (Breadcrumbs, Child Folders, Assets)
  const loadWorkspaceContent = useCallback(async () => {
    if (!session || !canAccessWorkspace || !isWorkspaceInitialized) {
      if (!isWorkspaceInitialized && canAccessWorkspace) setIsLoading(true);
      else setIsLoading(false);
      return;
    }

    const reqId = ++contentReqIdRef.current;
    setIsLoading(true);
    setError(null);

    try {
      // 1. Fetch current folder details & breadcrumbs if in a folder
      if (activeFolderId) {
        const folderRes = await fetchFolders(session, activeFolderId, activeWorkspaceId, { onSessionUpdate });
        if (reqId !== contentReqIdRef.current) return;
        setActiveFolder(folderRes.parentFolder || null);
        setChildFolders(folderRes.folders || []);
        setBreadcrumbs(folderRes.breadcrumbs || []);
      } else {
        const rootRes = await fetchFolders(session, null, activeWorkspaceId, { onSessionUpdate });
        if (reqId !== contentReqIdRef.current) return;
        setActiveFolder(null);
        setBreadcrumbs([{ id: "root", name: "All Files", depth: 0 }]);
        setChildFolders(rootRes.folders || []);
      }

      // 2. Fetch assets for this folder / filter
      const assetRes = await fetchAssets(
        session,
        {
          workspaceId: activeWorkspaceId,
          folderId: activeFolderId,
          search: debouncedSearch || undefined,
          type: typeFilter !== "ALL" ? typeFilter : undefined,
          page,
          limit: itemsPerPage,
        },
        { onSessionUpdate }
      );

      if (reqId !== contentReqIdRef.current) return;

      const incomingAssets = assetRes?.items || (assetRes as any)?.assets || [];
      setAssets(incomingAssets);
      setTotalAssets(assetRes?.totalItems ?? (assetRes as any)?.totalCount ?? incomingAssets.length);
    } catch (err: any) {
      if (reqId === contentReqIdRef.current) {
        setError(err.message || "Failed to load workspace assets.");
      }
    } finally {
      if (reqId === contentReqIdRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [session, canAccessWorkspace, isWorkspaceInitialized, activeWorkspaceId, activeFolderId, debouncedSearch, typeFilter, page, onSessionUpdate]);

  // Initial and reactive load
  useEffect(() => {
    if (isWorkspaceInitialized) {
      loadFolderTree();
    }
  }, [isWorkspaceInitialized, loadFolderTree]);

  useEffect(() => {
    if (isWorkspaceInitialized) {
      loadWorkspaceContent();
    }
  }, [isWorkspaceInitialized, loadWorkspaceContent]);

  // Refresh handler
  const handleRefresh = () => {
    setIsRefreshing(true);
    loadFolderTree();
    loadWorkspaceContent();
  };

  // Sync Bunny Stream Videos
  const handleSyncBunny = async () => {
    if (!session) return;
    setIsSyncingBunny(true);
    setSyncResult(null);
    setError(null);

    try {
      let wsId = activeWorkspaceId;
      if (!wsId) {
        const wsRes = await fetchWorkspace(session, { onSessionUpdate });
        if (wsRes?.workspace?.id) {
          wsId = wsRes.workspace.id;
          setActiveWorkspaceId(wsId);
        }
      }

      const res = await syncBunnyVideos(
        session,
        {
          workspaceId: wsId,
          folderId: activeFolderId,
        },
        { onSessionUpdate }
      );
      const newItems = res.newCount !== undefined ? res.newCount : 0;
      const alreadyPresent = res.alreadyRegistered !== undefined ? res.alreadyRegistered : Math.max(0, res.syncedCount - newItems);
      setSyncResult(
        `Synced ${res.syncedCount} videos (${newItems} newly added to workspace, ${alreadyPresent} already registered)`
      );
      setTimeout(() => setSyncResult(null), 6000);
      setPage(1);

      // Force immediate reload of folder tree and workspace assets at page 1
      loadFolderTree();
      const assetRes = await fetchAssets(
        session,
        {
          workspaceId: wsId,
          folderId: activeFolderId,
          search: debouncedSearch || undefined,
          type: typeFilter !== "ALL" ? typeFilter : undefined,
          page: 1,
          limit: itemsPerPage,
        },
        { onSessionUpdate }
      );
      const incomingAssets = assetRes?.items || (assetRes as any)?.assets || [];
      setAssets(incomingAssets);
      setTotalAssets(assetRes?.totalItems ?? (assetRes as any)?.totalCount ?? incomingAssets.length);
    } catch (err: any) {
      setError(err.message || "Failed to synchronize Bunny Stream videos.");
    } finally {
      setIsSyncingBunny(false);
    }
  };

  // Folder Actions
  const handleCreateFolder = async (data: {
    name: string;
    parentId?: string | null;
    color?: string | null;
  }) => {
    if (!session) return;
    await createFolder(session, { ...data, workspaceId: activeWorkspaceId }, { onSessionUpdate });
    handleRefresh();
  };

  const handleRenameFolder = async (folder: WorkspaceFolderItem) => {
    const newName = window.prompt("Enter new folder name:", folder.name);
    if (!newName || !newName.trim() || newName.trim() === folder.name || !session) return;
    try {
      await updateFolder(session, folder.id, { name: newName.trim() }, { onSessionUpdate });
      handleRefresh();
    } catch (err: any) {
      alert(err.message || "Failed to rename folder.");
    }
  };

  const handleConfirmMoveFolder = async (folderId: string, targetParentId: string | null) => {
    if (!session) return;
    await updateFolder(session, folderId, { targetParentId }, { onSessionUpdate });
    handleRefresh();
  };

  const handleDeleteFolder = async (folder: WorkspaceFolderItem) => {
    if (!session) return;
    const confirm = window.confirm(
      `Are you sure you want to delete folder "${folder.name}"?\n\nZero-Duplication Safety: Contained assets will NOT be deleted from the workspace library, only their placement in this folder will be unlinked.`
    );
    if (!confirm) return;

    try {
      await deleteFolder(session, folder.id, { onSessionUpdate });
      if (activeFolderId === folder.id) {
        setActiveFolderId(null);
      }
      handleRefresh();
    } catch (err: any) {
      alert(err.message || "Failed to delete folder.");
    }
  };

  // Asset Actions
  const handleAddToFolder = async (assetId: string, folderId: string) => {
    if (!session) return;
    const asset = assets.find((a) => a.id === assetId) || inspectedAsset;
    if (!asset) return;

    await createAsset(session, {
      title: asset.title,
      assetType: asset.assetType,
      folderId,
      bunnyVideoId: asset.bunnyVideoId,
      bunnyStoragePath: asset.bunnyStoragePath,
      mimeType: asset.mimeType,
      byteSize: asset.byteSize,
      durationSeconds: asset.durationSeconds,
    }, { onSessionUpdate });

    handleRefresh();
  };

  const handleUnlinkAsset = async (asset: UnifiedAssetItem) => {
    if (!session || !activeFolderId) return;
    const confirm = window.confirm(
      `Remove "${asset.title}" from this folder?\n\nThe underlying asset will remain safely in the workspace library.`
    );
    if (!confirm) return;

    try {
      await deleteAsset(session, asset.id, activeFolderId, { onSessionUpdate });
      handleRefresh();
    } catch (err: any) {
      alert(err.message || "Failed to unlink asset from folder.");
    }
  };

  const handleUpdateAssetTitle = async (assetId: string, newTitle: string) => {
    if (!session) return;
    await updateAsset(session, assetId, { title: newTitle }, { onSessionUpdate });
    handleRefresh();
    if (inspectedAsset && inspectedAsset.id === assetId) {
      setInspectedAsset((prev) => prev ? { ...prev, title: newTitle } : null);
    }
  };

  const handleDeleteAssetGlobally = async (assetId: string) => {
    if (!session) return;
    await deleteAsset(session, assetId, null, { onSessionUpdate });
    handleRefresh();
    setInspectedAsset(null);
  };

  const handleUnlinkLecture = async (assetId: string, lectureId: string) => {
    if (!session) return;
    try {
      await unlinkAssetFromLecture(session, assetId, lectureId, { onSessionUpdate });
      handleRefresh();
      if (inspectedAsset && inspectedAsset.id === assetId) {
        setInspectedAsset({
          ...inspectedAsset,
          lectureAssociations: (inspectedAsset.lectureAssociations || []).filter(
            (l) => l.lectureId !== lectureId
          ),
        });
      }
    } catch (err: any) {
      alert(err.message || "Failed to unlink asset from lecture.");
    }
  };

  // Preview Video
  const handlePreviewAsset = (asset: UnifiedAssetItem) => {
    if (asset.assetType !== "VIDEO") return;
    const item: DesktopVideoItem = {
      id: asset.bunnyVideoId || asset.id,
      title: asset.title,
      dateUploaded: asset.createdAt,
      views: 0,
      length: asset.durationSeconds || 0,
      status: "READY",
      rawStatusCode: 4,
      thumbnailUrl: asset.thumbnailUrl || "",
      availableResolutions: [],
      width: 1920,
      height: 1080,
      storageSize: asset.byteSize,
      hasMP4Fallback: false,
      assignedLectures: (asset.lectureAssociations || []).map((l) => ({
        lectureId: l.lectureId,
        lectureTitle: l.lectureTitle || "",
        lectureStatus: "PUBLISHED",
        sectionId: "",
        sectionTitle: l.sectionTitle || "",
        courseId: "",
        courseTitle: l.courseTitle || "",
        courseSlug: l.courseSlug || "",
      })),
      isAssigned: (asset.lectureAssociations?.length || 0) > 0,
      assignedCount: asset.lectureAssociations?.length || 0,
    };
    setPreviewVideoItem(item);
  };

  const handleOpenInSubtitleStudio = (asset: UnifiedAssetItem) => {
    if (asset.assetType !== "VIDEO") return;
    const lectureAssoc = asset.lectureAssociations?.[0];
    const placement = asset.placements?.[0];
    const ctx: WorkspaceVideoContext = {
      assetId: asset.id,
      title: asset.title,
      bunnyVideoId: asset.bunnyVideoId,
      folderId: placement?.folderId || activeFolderId || null,
      folderName: placement?.folderName || activeFolder?.name || null,
      lectureId: lectureAssoc?.lectureId || null,
      lectureTitle: lectureAssoc?.lectureTitle || null,
      courseTitle: lectureAssoc?.courseTitle || null,
    };
    if (onNavigateStudioWithVideo) {
      onNavigateStudioWithVideo(ctx);
    }
  };

  // Multi-Select Operations
  const handleToggleSelectAsset = (assetId: string) => {
    setSelectedAssetIds((prev) => {
      const next = new Set(prev);
      if (next.has(assetId)) {
        next.delete(assetId);
      } else {
        next.add(assetId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (assets.length === 0) return;
    const allSelected = assets.every((a) => selectedAssetIds.has(a.id));
    if (allSelected) {
      setSelectedAssetIds((prev) => {
        const next = new Set(prev);
        assets.forEach((a) => next.delete(a.id));
        return next;
      });
    } else {
      setSelectedAssetIds((prev) => {
        const next = new Set(prev);
        assets.forEach((a) => next.add(a.id));
        return next;
      });
    }
  };

  const handleClearSelection = () => {
    setSelectedAssetIds(new Set());
  };

  const handleBulkAddToFolder = async (assetIds: string[], targetFolderId: string) => {
    if (!session) return;
    try {
      await bulkPlaceAssets(session, assetIds, targetFolderId, { onSessionUpdate });
      setOperationFeedback({
        type: "success",
        title: "Assets Placed Successfully",
        message: `Organized ${assetIds.length} asset(s) into target folder.`,
      });
      handleRefresh();
      setSelectedAssetIds(new Set());
    } catch (err: any) {
      setOperationFeedback({
        type: "error",
        title: "Batch Placement Failed",
        message: err.message || "Failed to place assets into folder.",
      });
    }
  };

  const handleBulkUnlinkFromFolder = async () => {
    if (!session || !activeFolderId || selectedAssetIds.size === 0) return;
    const confirm = window.confirm(
      `Remove ${selectedAssetIds.size} assets from this folder?\n\nThe underlying assets will remain safely in the master library.`
    );
    if (!confirm) return;

    try {
      await bulkUnlinkFolderPlacements(session, Array.from(selectedAssetIds), activeFolderId, { onSessionUpdate });
      setOperationFeedback({
        type: "success",
        title: "Folder Placements Removed",
        message: `Unlinked ${selectedAssetIds.size} asset(s) from current folder. Canonical assets remain intact in the library.`,
      });
      handleRefresh();
      setSelectedAssetIds(new Set());
    } catch (err: any) {
      setOperationFeedback({
        type: "error",
        title: "Folder Unlink Failed",
        message: err.message || "Failed to unlink assets from folder.",
      });
    }
  };

  const handleBulkDeleteGlobally = async () => {
    if (!session || selectedAssetIds.size === 0) return;
    const confirm = window.confirm(
      `PERMANENT REMOVAL WARNING:\n\nPermanently delete ${selectedAssetIds.size} selected assets from the workspace library?\n\nThis will remove folder placements and lecture links.`
    );
    if (!confirm) return;

    try {
      const res = await bulkDeleteAssets(session, Array.from(selectedAssetIds), { onSessionUpdate });
      const count = res.count !== undefined ? res.count : selectedAssetIds.size;
      setOperationFeedback({
        type: "success",
        title: "Assets Deleted Permanently",
        message: `Permanently removed ${count} asset(s) and cleared associated folder & lecture references.`,
      });
      handleRefresh();
      setSelectedAssetIds(new Set());
    } catch (err: any) {
      const isForbidden =
        err.status === 403 ||
        err.code === "INSUFFICIENT_PERMISSIONS" ||
        err.code === "FORBIDDEN";

      if (isForbidden) {
        setOperationFeedback({
          type: "error",
          title: "Batch Video Deletion Prohibited (Security Protection)",
          message:
            "One or more selected assets are videos which require the 'content.curriculum.video.delete_file' permission to delete.",
          details:
            "Zero assets were deleted. The entire batch was rejected atomically to protect curriculum videos from unauthorized deletion.",
        });
      } else {
        const errorDetail =
          typeof err.status === "number" && err.status > 0
            ? "The request returned an HTTP error response, but the deletion result is not confirmed. Refresh the workspace to verify which assets remain."
            : "The deletion result is unknown due to a network interruption or timeout. Refresh the workspace to verify which assets remain.";
        setOperationFeedback({
          type: "error",
          title: "Batch Deletion Failed",
          message: err.message || "Failed to delete assets globally.",
          details: errorDetail,
        });
      }
    }
  };

  // Permission Check
  if (!canAccessWorkspace) {
    return (
      <PermissionDeniedState
        requiredCapability="content.curriculum.view"
        moduleName="Course Workspace & Asset Library"
        onBack={onNavigateHome}
      />
    );
  }

  const ASSET_TYPE_FILTERS = [
    { label: "All Assets", value: "ALL" },
    { label: "Videos", value: "VIDEO" },
    { label: "Documents", value: "DOCUMENT" },
    { label: "Notes", value: "NOTE" },
    { label: "Images", value: "IMAGE" },
    { label: "Archives", value: "ARCHIVE" },
  ];

  const totalPages = Math.max(1, Math.ceil(totalAssets / itemsPerPage));

  return (
    <div className="flex h-[calc(100vh-56px)] bg-app text-content-primary overflow-hidden select-none">
      {/* Left Pane: Hierarchical Folder Tree */}
      <div className="w-64 shrink-0 h-full border-r border-border-base bg-surface">
        <FolderTreeView
          folders={folderTree}
          activeFolderId={activeFolderId}
          onSelectFolder={(id) => {
            setActiveFolderId(id);
            setPage(1);
          }}
          onCreateFolder={(parentId) => {
            setCreateFolderParentId(parentId);
            setIsCreateFolderOpen(true);
          }}
          onRenameFolder={handleRenameFolder}
          onMoveFolder={(f) => setMovingFolder(f)}
          onDeleteFolder={handleDeleteFolder}
          totalAssetsCount={totalAssets}
        />
      </div>

      {/* Right Pane: Asset Explorer & Workspace Management */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-app">
        {/* Top Header & Breadcrumb Row */}
        <div className="p-3.5 sm:p-4 border-b border-border-base bg-surface flex flex-wrap md:flex-nowrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {/* Scoped Course / Master Library Switcher */}
            <CourseWorkspaceSwitcher
              session={session}
              activeCourseId={activeCourseId || null}
              onSelectCourseId={(id) => {
                onSelectCourseId?.(id);
                setActiveFolderId(null);
                setPage(1);
              }}
              onSessionUpdate={onSessionUpdate}
            />

            <div className="h-4 w-px bg-border-base hidden sm:block shrink-0" />

            {/* Breadcrumb Navigation */}
            <div className="flex items-center gap-1.5 text-xs min-w-0 flex-1 overflow-x-auto py-0.5">
              <button
                onClick={() => {
                  setActiveFolderId(null);
                  setPage(1);
                }}
                className={`hover:text-brand transition-colors font-medium shrink-0 ${
                  activeFolderId === null ? "text-brand font-semibold" : "text-content-secondary"
                }`}
              >
                All Files (Root)
              </button>

              {breadcrumbs.filter((b) => b.id !== "root").map((crumb) => (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="w-3.5 h-3.5 text-content-muted shrink-0" />
                  <button
                    onClick={() => {
                      setActiveFolderId(crumb.id);
                      setPage(1);
                    }}
                    className={`hover:text-brand transition-colors truncate max-w-[180px] shrink-0 ${
                      activeFolderId === crumb.id ? "text-brand font-semibold" : "text-content-secondary"
                    }`}
                    title={crumb.name}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}

              {activeFolder && (
                <span className="text-content-muted font-mono text-[11px] ml-1 shrink-0">
                  ({activeFolder.itemCount || 0} items)
                </span>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Upload Resource Button (Bunny Storage) */}
            <Button
              size="sm"
              variant="primary"
              onClick={() => setIsResourceUploadOpen(true)}
              title="Upload educational resource (PDF, note, doc, archive, image) to Bunny Storage"
            >
              <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
              <span>Upload Resource</span>
            </Button>

            {/* Reconcile Standby Resources Wizard */}
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsReconciliationOpen(true)}
              className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
              title="Review and reconcile the 70 educational files staged in local standby"
            >
              <HardDrive className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
              <span>Standby Files (70 Staged)</span>
            </Button>

            {/* Sync Bunny Stream Videos Button */}
            <Button
              size="sm"
              variant="outline"
              onClick={handleSyncBunny}
              disabled={isSyncingBunny}
              title="Import all Bunny Stream videos into the workspace library"
            >
              <CloudLightning className={`w-3.5 h-3.5 mr-1.5 ${isSyncingBunny ? "animate-spin text-brand" : "text-amber-400"}`} />
              <span>{isSyncingBunny ? "Syncing Bunny..." : "Sync Bunny Stream"}</span>
            </Button>

            {/* New Folder / Subfolder Button */}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCreateFolderParentId(activeFolderId);
                setIsCreateFolderOpen(true);
              }}
              title={activeFolderId ? `Create a new subfolder inside ${activeFolder?.name || "current folder"}` : "Create a new folder in workspace root"}
            >
              <FolderPlus className="w-3.5 h-3.5 mr-1.5" />
              <span>{activeFolderId ? "New Subfolder" : "New Folder"}</span>
            </Button>

            {/* Refresh Button */}
            <Button
              size="sm"
              variant="ghost"
              onClick={handleRefresh}
              disabled={isRefreshing}
              title="Refresh workspace"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        {/* Sync Success Alert */}
        {syncResult && (
          <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2 shrink-0">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{syncResult}</span>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="px-4 py-2 bg-rose-500/10 border-b border-rose-500/20 text-rose-400 text-xs flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Dedicated In-View Operation Feedback Banner */}
        {operationFeedback && (
          <div
            className={`mx-4 mt-3 p-3.5 rounded-xl border flex items-start justify-between gap-3 shadow-sm transition-all animate-in fade-in slide-in-from-top-2 duration-150 shrink-0 ${
              operationFeedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                : operationFeedback.type === "warning"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
                : operationFeedback.type === "info"
                ? "bg-sky-500/10 border-sky-500/30 text-sky-900 dark:text-sky-200"
                : "bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200"
            }`}
            role="alert"
          >
            <div className="flex items-start gap-2.5">
              {operationFeedback.type === "success" && (
                <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              )}
              {operationFeedback.type === "warning" && (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              {operationFeedback.type === "info" && (
                <CloudLightning className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              )}
              {operationFeedback.type === "error" && (
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="text-xs space-y-0.5">
                <p className="font-semibold">{operationFeedback.title}</p>
                <p className="opacity-90">{operationFeedback.message}</p>
                {operationFeedback.details && (
                  <p className="text-[11px] font-mono mt-1 pt-1 border-t border-current/20 opacity-80">
                    {operationFeedback.details}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {operationFeedback.title === "Course Workspace Connection Warning" && (
                <button
                  onClick={() => {
                    setOperationFeedback(null);
                    setInitRetryTrigger((prev) => prev + 1);
                  }}
                  className="px-2 py-1 text-[11px] font-medium rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-900 dark:text-amber-100 transition-colors"
                >
                  Retry Connection
                </button>
              )}
              <button
                onClick={() => setOperationFeedback(null)}
                className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors shrink-0"
                title="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Toolbar: Search, Filters & View Mode */}
        <div className="p-4 border-b border-border-subtle bg-surface/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
            <SearchInput
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onClear={() => setSearchTerm("")}
              placeholder="Search assets by title or tag..."
              className="w-full text-xs"
            />
          </div>

          {/* Type Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto py-0.5">
            {ASSET_TYPE_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => {
                  setTypeFilter(f.value);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                  typeFilter === f.value
                    ? "bg-brand text-white shadow-xs"
                    : "bg-surface-elevated text-content-secondary hover:text-content-primary hover:bg-surface-subtle"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center rounded-lg border border-border-base p-0.5 bg-surface-elevated">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1 rounded-md transition-colors ${
                viewMode === "grid" ? "bg-surface text-brand shadow-xs" : "text-content-muted hover:text-content-primary"
              }`}
              title="Grid view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`p-1 rounded-md transition-colors ${
                viewMode === "table" ? "bg-surface text-brand shadow-xs" : "text-content-muted hover:text-content-primary"
              }`}
              title="Table view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Container */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Subfolders Section (if current folder has subfolders) */}
          {childFolders.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-content-muted">
                Folders ({childFolders.length})
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                {childFolders.map((subfolder) => (
                  <div
                    key={subfolder.id}
                    className="p-3 rounded-xl bg-surface border border-border-base hover:border-brand hover:shadow-xs transition-all flex flex-col justify-between group select-none relative"
                  >
                    <div
                      onClick={() => {
                        setActiveFolderId(subfolder.id);
                        setPage(1);
                      }}
                      className="cursor-pointer flex items-center gap-2.5 min-w-0"
                    >
                      <Folder
                        className="w-5 h-5 shrink-0 text-amber-400 group-hover:text-brand transition-colors"
                        style={subfolder.color ? { color: subfolder.color } : undefined}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-content-primary truncate group-hover:text-brand transition-colors" title={subfolder.name}>
                          {subfolder.name}
                        </p>
                        <p className="text-[10px] font-mono text-content-muted">
                          {subfolder.itemCount || 0} items
                        </p>
                      </div>
                    </div>

                    {/* Inline Subfolder Actions */}
                    <div className="flex items-center gap-1 mt-2 pt-1.5 border-t border-border-subtle opacity-0 group-hover:opacity-100 transition-opacity justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCreateFolderParentId(subfolder.id);
                          setIsCreateFolderOpen(true);
                        }}
                        className="p-1 rounded text-content-muted hover:text-brand hover:bg-surface-elevated transition-colors cursor-pointer"
                        title={`Add Subfolder inside ${subfolder.name}`}
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMovingFolder(subfolder);
                        }}
                        className="p-1 rounded text-content-muted hover:text-brand hover:bg-surface-elevated transition-colors cursor-pointer"
                        title={`Move ${subfolder.name}`}
                      >
                        <Move className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Assets Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-content-muted">
                  Assets ({totalAssets})
                </h4>
                {assets.length > 0 && (
                  <button
                    onClick={handleToggleSelectAll}
                    className="text-[11px] font-medium text-brand hover:underline cursor-pointer"
                  >
                    {assets.every((a) => selectedAssetIds.has(a.id)) ? "Deselect Page" : "Select Page"}
                  </button>
                )}
              </div>
              {totalAssets > 0 && (
                <span className="text-[11px] text-content-muted font-mono">
                  Page {page} of {totalPages}
                </span>
              )}
            </div>

            {/* Multi-Select Floating Bulk Action Bar */}
            {selectedAssetIds.size > 0 && (
              <div className="p-3 rounded-2xl bg-surface-elevated border border-brand/40 shadow-lg flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-brand text-white text-xs font-bold font-mono flex items-center justify-center">
                    {selectedAssetIds.size}
                  </span>
                  <span className="text-xs font-semibold text-content-primary">
                    {selectedAssetIds.size === 1 ? "1 asset selected" : `${selectedAssetIds.size} assets selected`}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsBulkAddToFolderOpen(true)}
                  >
                    <FolderPlus className="w-3.5 h-3.5 mr-1 text-brand" />
                    <span>Place in Folder...</span>
                  </Button>

                  {activeFolderId && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleBulkUnlinkFromFolder}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1 text-amber-400" />
                      <span>Unlink from Folder</span>
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleBulkDeleteGlobally}
                    className="text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-1 text-rose-400" />
                    <span>Delete Globally</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={handleClearSelection}
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    <span>Clear Selection</span>
                  </Button>
                </div>
              </div>
            )}

            {isLoading ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                {Array.from({ length: 12 }).map((_, i) => (
                  <Skeleton key={i} className="aspect-video w-full rounded-2xl" />
                ))}
              </div>
            ) : assets.length === 0 ? (
              <EmptyState
                icon={<HardDrive className="w-8 h-8 text-brand" />}
                title={
                  debouncedSearch
                    ? `No assets matching "${debouncedSearch}"`
                    : activeFolderId
                    ? "Folder is empty"
                    : "No assets in workspace"
                }
                description={
                  activeFolderId
                    ? "Place assets into this folder from the workspace library, upload materials, or create subfolders."
                    : "Sync your Bunny Stream videos into the workspace or create folders to organize your curriculum."
                }
                action={
                  <div className="flex items-center gap-2 flex-wrap justify-center">
                    {activeFolderId ? (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setCreateFolderParentId(activeFolderId);
                            setIsCreateFolderOpen(true);
                          }}
                        >
                          <FolderPlus className="w-3.5 h-3.5 mr-1.5" />
                          <span>Create Subfolder</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setIsResourceUploadOpen(true)}
                        >
                          <UploadCloud className="w-3.5 h-3.5 mr-1.5 text-brand" />
                          <span>Upload Resource</span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleSyncBunny}
                          disabled={isSyncingBunny}
                        >
                          <CloudLightning className="w-3.5 h-3.5 mr-1.5 text-amber-400" />
                          <span>Sync Bunny Videos Here</span>
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={handleSyncBunny}
                          disabled={isSyncingBunny}
                        >
                          <CloudLightning className={`w-3.5 h-3.5 mr-1.5 ${isSyncingBunny ? "animate-spin" : "text-amber-300"}`} />
                          <span>{isSyncingBunny ? "Syncing..." : "Sync Bunny Stream (143 Videos)"}</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCreateFolderParentId(null);
                            setIsCreateFolderOpen(true);
                          }}
                        >
                          <FolderPlus className="w-3.5 h-3.5 mr-1.5" />
                          <span>Create Root Folder</span>
                        </Button>
                      </>
                    )}
                  </div>
                }
              />
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
                {assets.map((asset) => (
                  <AssetCard
                    key={asset.id}
                    asset={asset}
                    currentFolderId={activeFolderId}
                    onPreview={handlePreviewAsset}
                    onOpenInSubtitleStudio={handleOpenInSubtitleStudio}
                    onInspect={(a) => setInspectedAsset(a)}
                    onAddToFolder={(a) => setSelectedAssetForFolder(a)}
                    onUnlink={handleUnlinkAsset}
                    isSelected={selectedAssetIds.has(asset.id)}
                    onToggleSelect={handleToggleSelectAsset}
                    hasActiveSelection={selectedAssetIds.size > 0}
                  />
                ))}
              </div>
            ) : (
              <AssetTableView
                assets={assets}
                currentFolderId={activeFolderId}
                onPreview={handlePreviewAsset}
                onOpenInSubtitleStudio={handleOpenInSubtitleStudio}
                onInspect={(a) => setInspectedAsset(a)}
                onAddToFolder={(a) => setSelectedAssetForFolder(a)}
                onUnlink={handleUnlinkAsset}
                selectedAssetIds={selectedAssetIds}
                onToggleSelectAsset={handleToggleSelectAsset}
                onToggleSelectAll={handleToggleSelectAll}
              />
            )}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-border-subtle">
              <span className="text-xs text-content-muted">
                Showing {(page - 1) * itemsPerPage + 1}–{Math.min(page * itemsPerPage, totalAssets)} of {totalAssets}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs font-mono text-content-secondary px-2">
                  {page} / {totalPages}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <CreateFolderModal
        isOpen={isCreateFolderOpen}
        onClose={() => setIsCreateFolderOpen(false)}
        onSubmit={handleCreateFolder}
        folders={folderTree}
        defaultParentId={createFolderParentId}
      />

      <MoveFolderModal
        isOpen={movingFolder !== null}
        onClose={() => setMovingFolder(null)}
        folder={movingFolder}
        folders={folderTree}
        onMove={handleConfirmMoveFolder}
      />

      <AddToFolderModal
        isOpen={selectedAssetForFolder !== null}
        onClose={() => setSelectedAssetForFolder(null)}
        asset={selectedAssetForFolder}
        folders={folderTree}
        onAddToFolder={handleAddToFolder}
      />

      <BulkAddToFolderModal
        isOpen={isBulkAddToFolderOpen}
        onClose={() => setIsBulkAddToFolderOpen(false)}
        assetIds={Array.from(selectedAssetIds)}
        folders={folderTree}
        onBulkAddToFolder={handleBulkAddToFolder}
      />

      <AssetInspectorModal
        isOpen={inspectedAsset !== null}
        onClose={() => setInspectedAsset(null)}
        asset={inspectedAsset}
        folders={folderTree}
        currentFolderId={activeFolderId}
        onPreview={handlePreviewAsset}
        onOpenInSubtitleStudio={handleOpenInSubtitleStudio}
        onUpdateTitle={handleUpdateAssetTitle}
        onAddToFolder={handleAddToFolder}
        onUnlinkPlacement={async (assetId, folderId) => {
          if (!session) return;
          await deleteAsset(session, assetId, folderId, { onSessionUpdate });
          handleRefresh();
          // Update inspected asset placements
          if (inspectedAsset) {
            setInspectedAsset({
              ...inspectedAsset,
              placements: (inspectedAsset.placements || []).filter((p) => p.folderId !== folderId),
            });
          }
        }}
        onDeleteAssetGlobally={handleDeleteAssetGlobally}
        onOpenLinkLecture={(asset) => setLinkingAsset(asset)}
        onUnlinkLecture={handleUnlinkLecture}
      />

      <LinkLectureModal
        isOpen={linkingAsset !== null}
        onClose={() => setLinkingAsset(null)}
        session={session}
        asset={linkingAsset}
        onLinkSuccess={() => {
          handleRefresh();
          setLinkingAsset(null);
        }}
      />

      <VideoPreviewModal
        video={previewVideoItem}
        isOpen={previewVideoItem !== null}
        onClose={() => setPreviewVideoItem(null)}
        session={session}
        onSessionUpdate={onSessionUpdate}
      />

      <ResourceUploadModal
        isOpen={isResourceUploadOpen}
        onClose={() => setIsResourceUploadOpen(false)}
        session={session}
        folders={folderTree}
        defaultFolderId={activeFolderId}
        onUploadSuccess={() => {
          handleRefresh();
        }}
      />

      <StandbyReconciliationModal
        isOpen={isReconciliationOpen}
        onClose={() => setIsReconciliationOpen(false)}
        session={session}
        courseTitle="Learn Ethical Hacking From Scratch"
      />
    </div>
  );
};
