/**
 * Edclipse Contracts — Video CDN, Direct TUS Upload & Persistent Queue
 * Canonical types for Bunny Stream library, TUS upload tickets, and upload queue management.
 */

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
