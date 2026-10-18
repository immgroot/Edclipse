/**
 * Edclipse 7.0 — Desktop Control Center Core Type Definitions
 */

export interface HardwareInfo {
  os: string;
  python_version: string;
  ctranslate2_version: string;
  cpu_model: string;
  cpu_logical_cores: number;
  supported_cpu_types: string[];
  gpu_detected: boolean;
  gpu_name: string | null;
  gpu_vram_total_mb: number;
  gpu_vram_free_mb: number;
  gpu_driver_version: string | null;
  gpu_cuda_version: string | null;
  supported_cuda_types: string[];
  gpu_compatible: boolean;
  gpu_verified: boolean;
}

export interface WhisperModelItem {
  name: string;
  size_mb: number;
  actual_size_mb: number;
  vram_req_mb: number;
  speed: string;
  description: string;
  is_installed: boolean;
}

export interface SubtitleCue {
  id: string;
  startTime: number;
  endTime: number;
  startTimeStr: string;
  endTimeStr: string;
  text: string;
}

export interface TranscribeRequest {
  job_id: string;
  input_path: string;
  model: string;
  device: "auto" | "cuda" | "cpu";
  compute_type: string;
  language: string;
  cpu_threads: number;
}

export interface TranscribeProgressEvent {
  type: "progress";
  job_id: string;
  stage: "READY" | "EXTRACTING_AUDIO" | "LOADING_MODEL" | "TRANSCRIBING" | "FORMATTING" | "COMPLETED" | "CANCELLED" | "FAILED";
  progress_pct: number;
  elapsed_seconds?: number;
  message?: string;
  latest_text?: string;
  segments_count?: number;
  metadata?: any;
}

export interface TranscribeResult {
  job_id: string;
  status: "COMPLETED" | "CANCELLED" | "FAILED";
  elapsed_seconds?: number;
  detected_language?: string;
  language_probability?: number;
  duration_seconds?: number;
  segments_count?: number;
  segments?: SubtitleCue[];
  vtt_content?: string;
  srt_content?: string;
  error?: string;
  message?: string;
}

export interface AppSettings {
  default_model: string;
  default_device: string;
  default_compute_type: string;
  cpu_thread_limit: number;
  default_export_format: "vtt" | "srt";
  theme: "dark" | "light" | "system";
  enable_gpu: boolean;
  auto_scroll_cues: boolean;
  environment?: "production" | "development";
  server_url_override?: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  filename: string;
  file_size_mb: number;
  duration_seconds: number;
  model_used: string;
  device_used: string;
  language_detected: string;
  segment_count: number;
  elapsed_seconds: number;
  export_vtt_path?: string;
  export_srt_path?: string;
}

export type SubtitleJobStage =
  | "QUEUED"
  | "PREPARING"
  | "TRANSCRIBING"
  | "REVIEWING"
  | "UPLOADING"
  | "COMPLETED"
  | "FAILED"
  | "PAUSED"
  | "CANCELLED";

export interface SubtitleBatchJob {
  id: string;
  courseId: string;
  courseTitle: string;
  sectionId: string;
  sectionTitle: string;
  lectureId: string;
  lectureTitle: string;
  bunnyVideoId?: string | null;
  videoDuration: number;
  sourcePath?: string | null;
  sourceStatus: "LOCAL_FOUND" | "SOURCE_UNAVAILABLE" | "REMOTE_ATTACHED";
  existingSubtitles: Array<{
    source: "bunny" | "workspace" | "local";
    srclang: string;
    label: string;
    urlOrPath?: string;
  }>;
  stage: SubtitleJobStage;
  progressPct: number;
  message?: string;
  elapsedSeconds?: number;
  latestSnippet?: string;
  model: string;
  device: "auto" | "cuda" | "cpu";
  language: string;
  detectedLanguage?: string;
  detectedProb?: number;
  cues?: SubtitleCue[];
  vttContent?: string;
  srtContent?: string;
  error?: string;
  approved?: boolean;
  publishedToBunny?: boolean;
  savedToWorkspace?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubtitleQueueSummary {
  totalJobs: number;
  completedCount: number;
  failedCount: number;
  queuedCount: number;
  reviewingCount: number;
  activeJobId: string | null;
  isPaused: boolean;
  elapsedSecondsTotal: number;
  estimatedRemainingSeconds: number;
}

export type ActiveView =
  | "overview"
  | "activity"
  | "studio"
  | "queue"
  | "models"
  | "history"
  | "videos"
  | "workspace"
  | "curriculum"
  | "importer"
  | "students"
  | "payments"
  | "support"
  | "access-matrix"
  | "health"
  | "auth"
  | "audit"
  | "hardware"
  | "settings"
  | "roadmap"
  | "about";

export type DesktopAuthState =
  | "SIGNED_OUT"
  | "AUTHORIZING"
  | "AUTHENTICATED"
  | "SESSION_EXPIRED"
  | "DEVICE_REVOKED";

export interface StaffProfile {
  id: string;
  name: string;
  email: string | null;
  role: string;
  branchCode?: string | null;
  isSuperAdmin: boolean;
}

export interface DesktopDeviceInfo {
  id: string;
  label: string;
  status: "ACTIVE" | "REVOKED";
  registeredAt: string;
  lastSeenAt: string;
}

export interface DesktopSession {
  user: StaffProfile;
  device: DesktopDeviceInfo;
  capabilities: Record<string, boolean>;
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix timestamp in ms
  isSimulated?: boolean;
  environment?: "production" | "development";
}

export interface LoopbackCallbackResult {
  port: number;
  code: string;
  state: string;
}

export type VideoProcessingStatus = "UPLOADING" | "PROCESSING" | "READY" | "FAILED";

export interface VideoLectureAssignment {
  lectureId: string;
  lectureTitle: string;
  lectureStatus: string;
  sectionId: string;
  sectionTitle: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
}

export interface DesktopVideoItem {
  id: string; // Bunny GUID
  title: string;
  dateUploaded: string;
  views: number;
  length: number; // duration in seconds
  status: VideoProcessingStatus;
  rawStatusCode: number;
  thumbnailUrl: string;
  previewAnimationUrl?: string;
  availableResolutions: string[];
  width: number;
  height: number;
  storageSize: number;
  hasMP4Fallback: boolean;
  collectionId?: string | null;
  assignedLectures: VideoLectureAssignment[];
  isAssigned: boolean;
  assignedCount: number;
}

export interface DesktopVideoLibraryResponse {
  success: boolean;
  libraryId?: string;
  totalItems: number;
  currentPage: number;
  itemsPerPage: number;
  items: DesktopVideoItem[];
  error?: string;
  code?: string;
  isConfigured?: boolean;
}

export interface DesktopVideoStatusResponse {
  success: boolean;
  videoId: string;
  libraryId?: string;
  status: VideoProcessingStatus;
  rawStatusCode: number;
  title?: string;
  storageSize?: number;
  duration?: number;
  views?: number;
  error?: string;
  code?: string;
}

export interface DesktopVideoDetailsResponse {
  success: boolean;
  video: DesktopVideoItem;
  error?: string;
  code?: string;
}

export interface DesktopVideoPreviewResponse {
  success: boolean;
  videoId: string;
  libraryId: string;
  embedUrl: string;
  expires: number;
  error?: string;
  code?: string;
}

export interface VideoLibraryFilterOptions {
  page?: number;
  itemsPerPage?: number;
  search?: string;
  status?: "ALL" | "READY" | "PROCESSING" | "UPLOADING" | "FAILED" | "ASSIGNED" | "UNASSIGNED";
  collection?: string;
  orderBy?: string;
}

export interface DesktopVideoUploadTicket {
  success: boolean;
  videoId: string;
  libraryId: string;
  signature: string;
  expiration: number;
  endpoint: string;
  chunkSize: number;
  maxUploadSizeBytes: number;
  isRefreshed?: boolean;
  error?: string;
  code?: string;
}

export interface DesktopVideoUploadCompletion {
  success: boolean;
  videoId: string;
  status: string;
  verifiedStatus?: VideoProcessingStatus;
  storageSize?: number;
  duration?: number;
  alreadyRecorded?: boolean;
  error?: string;
  code?: string;
}

export type UploadProgressState =
  | "idle"
  | "preparing"
  | "uploading"
  | "paused"
  | "resuming"
  | "verifying"
  | "completed"
  | "failed";

export interface DesktopUploadProgress {
  state: UploadProgressState;
  percentage: number;
  bytesUploaded: number;
  totalBytes: number;
  speedBytesPerSecond?: number;
  speedFormatted?: string;
  timeRemainingSeconds?: number;
  timeRemainingFormatted?: string;
  chunkIndex?: number;
  totalChunks?: number;
  error?: string;
}

export interface UploadHistoryEntry {
  id: string;
  videoId: string;
  title: string;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
  status: "completed" | "failed" | "cancelled";
  storageSize?: number;
  duration?: number;
}

// ============================================================================
// PHASE D3.4 — COURSE WORKSPACE & UNIFIED ASSET LIBRARY TYPES
// ============================================================================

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
  // Upload & matching state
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

export type QueueItemStatus =
  | "STANDBY"
  | "UPLOADING"
  | "PROCESSING"
  | "COMPLETED"
  | "PAUSED"
  | "FAILED"
  | "CANCELLED";

export interface ImporterQueueItem {
  id: string; // Unique queue item GUID
  courseTitle: string;
  sectionTitle: string;
  lectureTitle: string;
  lectureIndex: number;
  sectionIndex: number;
  filePath: string;
  fileSizeBytes: number;
  fileMtimeMs?: number;
  // Bunny Stream metadata (No JWTs or secrets!)
  bunnyVideoId?: string | null;
  uploadEndpoint?: string | null;
  bytesUploaded: number;
  progressPct: number;
  status: QueueItemStatus;
  retryCount: number;
  maxRetries: number;
  error?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  updatedAt: string;
}

export interface ImporterQueueState {
  version: number;
  userId: string;
  updatedAt: string;
  items: ImporterQueueItem[];
}
