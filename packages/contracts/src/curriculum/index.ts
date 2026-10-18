/**
 * Edclipse Contracts — Curriculum, Workspace & Assets
 * Canonical curriculum trees, workspace folder structures, and asset library contracts.
 */

export interface TagData {
  id: string;
  name: string;
  slug: string;
  color?: string | null;
  courseCount?: number;
}

export type AssetType =
  | "VIDEO"
  | "DOCUMENT"
  | "NOTE"
  | "IMAGE"
  | "AUDIO"
  | "ARCHIVE"
  | "OTHER";

export type StorageProvider =
  | "BUNNY_STREAM"
  | "BUNNY_STORAGE"
  | "LOCAL_CACHE"
  | "EXTERNAL";

export interface WorkspaceFolderItem {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  materializedPath: string;
  depth: number;
  color?: string | null;
  icon?: string | null;
  courseId?: string | null;
  course?: {
    id: string;
    title: string;
    slug: string;
  } | null;
  itemCount?: number;
  subfolderCount?: number;
  createdAt: string;
  updatedAt: string;
  children?: WorkspaceFolderItem[];
}

export interface WorkspaceItem {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  rootFolders?: WorkspaceFolderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AssetPlacementItem {
  id: string;
  folderId: string;
  folderName?: string;
  folderPath?: string;
  sortOrder: number;
  createdAt: string;
}

export interface LectureAssociationItem {
  id: string;
  lectureId: string;
  lectureTitle?: string;
  sectionTitle?: string;
  courseTitle?: string;
  courseSlug?: string;
  relationshipType: "PRIMARY_VIDEO" | "SUPPLEMENTARY_RESOURCE" | "DOWNLOADABLE_ASSET" | "NOTE";
  createdAt: string;
}

export interface CourseAssociationItem {
  id: string;
  courseId: string;
  courseTitle?: string;
  relationshipType: string;
  createdAt: string;
}

export interface UnifiedAssetItem {
  id: string;
  title: string;
  slug: string;
  assetType: AssetType;
  storageProvider: StorageProvider;
  bunnyVideoId?: string | null;
  bunnyStoragePath?: string | null;
  mimeType?: string | null;
  byteSize: number;
  durationSeconds?: number | null;
  thumbnailUrl?: string | null;
  playbackUrl?: string | null;
  downloadUrl?: string | null;
  version: number;
  tags: string[];
  metadata?: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
  placements?: AssetPlacementItem[];
  lectureAssociations?: LectureAssociationItem[];
  courseAssociations?: CourseAssociationItem[];
  placementCount?: number;
}

export interface WorkspaceAssetsResponse {
  success: boolean;
  folderId?: string | null;
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  items: UnifiedAssetItem[];
  error?: string;
}

export interface WorkspaceBreadcrumbItem {
  id: string;
  name: string;
  depth: number;
}

export interface CurriculumLectureItem {
  id: string;
  title: string;
  sortOrder: number;
  bunnyVideoId?: string | null;
  videoUrl?: string | null;
  hasVideo: boolean;
  duration?: number;
  associationsCount: number;
  status?: "DRAFT" | "PUBLISHED";
}

export interface CurriculumSectionItem {
  id: string;
  title: string;
  sortOrder: number;
  status?: "DRAFT" | "PUBLISHED";
  lectures: CurriculumLectureItem[];
}

export interface CurriculumCourseItem {
  id: string;
  title: string;
  slug: string;
  status?: "DRAFT" | "PUBLISHED";
  description?: string | null;
  sections: CurriculumSectionItem[];
  resources?: any[];
}

export interface WorkspaceVideoContext {
  assetId: string;
  title: string;
  bunnyVideoId?: string | null;
  folderId?: string | null;
  folderName?: string | null;
  lectureId?: string | null;
  lectureTitle?: string | null;
  courseTitle?: string | null;
}

export interface ScannedResourceItem {
  name: string;
  relative_path: string;
  absolute_path: string;
  file_size_bytes: number;
  extension: string;
  resource_type: "PDF" | "NOTE" | "DOCUMENT" | "ARCHIVE" | "IMAGE" | "SUBTITLE" | "CODE" | "LINK" | "OTHER";
}

export interface ScannedLectureItem {
  name: string;
  clean_title: string;
  lecture_index: number;
  relative_path: string;
  absolute_path: string;
  file_size_bytes: number;
  duration_seconds?: number | null;
  extension: string;
  resources: ScannedResourceItem[];
  status?: "pending" | "matched" | "uploading" | "completed" | "error" | "skipped";
  excluded?: boolean;
  matchedBunnyVideoId?: string | null;
  matchClassification?: "VERIFIED" | "PROBABLE" | "CONFLICT" | "UNMATCHED";
  matchReason?: string;
  matchedBunnyTitle?: string;
  matchedBunnyDuration?: number;
  uploadProgress?: number;
  error?: string | null;
}

export interface ScannedSectionItem {
  name: string;
  clean_title: string;
  section_index: number;
  relative_path: string;
  absolute_path: string;
  excluded?: boolean;
  lectures: ScannedLectureItem[];
  section_resources: ScannedResourceItem[];
}

export interface ScannedCoursePackage {
  root_path: string;
  course_title: string;
  sections: ScannedSectionItem[];
  total_sections: number;
  total_lectures: number;
  total_resources: number;
  total_size_bytes: number;
  total_duration_seconds: number;
  warnings: string[];
}

export interface CourseImportJobProgress {
  stage: "SCANNING" | "DEDUPLICATING" | "UPLOADING_VIDEOS" | "CREATING_CURRICULUM" | "MIRRORING_WORKSPACE" | "COMPLETED" | "ERROR";
  currentStep: number;
  totalSteps: number;
  currentMessage: string;
  uploadedVideosCount: number;
  totalVideosCount: number;
  percent: number;
}
