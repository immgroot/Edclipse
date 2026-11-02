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
  task?: "transcribe" | "translate";
}

export interface TranslateCuesRequest {
  job_id: string;
  cues: SubtitleCue[];
  source_language: string;
  target_language: string;
  model?: string;
  device?: "auto" | "cuda" | "cpu";
}

export type TranslateStage =
  | "READY"
  | "INITIALIZING_TRANSLATOR"
  | "TRANSLATING_CUES"
  | "PACKAGING_OUTPUT"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED";

export interface TranslateProgressEvent {
  type: "progress";
  job_id: string;
  stage: TranslateStage;
  progress_pct: number;
  elapsed_seconds?: number;
  message?: string;
  latest_translated_text?: string;
  cues_translated?: number;
  total_cues?: number;
}

export interface TranslateCuesResult {
  job_id: string;
  status: "COMPLETED" | "CANCELLED" | "FAILED";
  source_language: string;
  target_language: string;
  cues?: SubtitleCue[];
  vtt_content?: string;
  srt_content?: string;
  elapsed_seconds?: number;
  error?: string;
  message?: string;
}

export interface BunnyCaptionTrackItem {
  srclang: string;
  label: string;
  captionsFile?: string;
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
  | "reconciliation"
  | "dlq"
  | "support"
  | "access-matrix"
  | "health"
  | "auth"
  | "audit"
  | "hardware"
  | "settings"
  | "roadmap"
  | "about";

// ============================================================================
// RE-EXPORTS FROM @edclipse/contracts (CANONICAL SHARED CONTRACT LAYER)
// ============================================================================

export type {
  // Auth & Desktop Sessions
  DesktopAuthState,
  StaffProfile,
  DesktopDeviceInfo,
  DesktopSession,
  LoopbackCallbackResult,
  AdminPortalKey,
  DesktopSsoTicketPayload,
  SsoRedemptionRequest,
  SsoRedemptionResponse,
  DesktopTelemetryEventType,
  DesktopTelemetryEvent,
  DesktopEventStreamStatus,

  // RBAC Roles & Capabilities
  UserRole,
  PlatformStaffRole,
  CanonicalStaffRole,
  CapabilityType,
  PresentationPolicy,
  CapabilitySensitivity,
  CapabilityDefinition,
  StaffDirectoryItemDTO,
  StaffOverrideDTO,
  StaffTemporaryGrantDTO,
  DesktopDeviceItemDTO,
  EffectiveCapabilityItemDTO,
  StaffAccessProfileDTO,
  DesktopStaffDirectoryResponse,
  DesktopStaffDetailResponse,
  DesktopDevicesResponse,
  StaffDirectoryFilterParams,
  DesktopDevicesFilterParams,

  // Video CDN & Upload Tickets
  VideoProcessingStatus,
  VideoLectureAssignment,
  DesktopVideoItem,
  DesktopVideoLibraryResponse,
  DesktopVideoStatusResponse,
  DesktopVideoDetailsResponse,
  DesktopVideoPreviewResponse,
  VideoLibraryFilterOptions,
  DesktopVideoUploadTicket,
  DesktopVideoUploadCompletion,
  UploadProgressState,
  DesktopUploadProgress,
  UploadHistoryEntry,
  QueueItemStatus,
  ImporterQueueItem,
  ImporterQueueState,

  // Course Workspace & Asset Library
  TagData,
  AssetType,
  StorageProvider,
  WorkspaceFolderItem,
  WorkspaceItem,
  AssetPlacementItem,
  LectureAssociationItem,
  CourseAssociationItem,
  UnifiedAssetItem,
  WorkspaceAssetsResponse,
  WorkspaceBreadcrumbItem,
  WorkspaceVideoContext,

  // Curriculum & Smart Importer
  CurriculumLectureItem,
  CurriculumSectionItem,
  CurriculumCourseItem,
  ScannedResourceItem,
  ScannedLectureItem,
  ScannedSectionItem,
  ScannedCoursePackage,
  CourseImportJobProgress,

  // Support Desk & Payments DTOs (Phases 2.2 / 2.4)
  SupportCategory,
  SupportStatus,
  SupportPriority,
  SupportSlaStatus,
  SupportSlaDisplayStatus,
  SupportSenderType,
  SupportAttachmentDTO,
  SupportMessageDTO,
  SupportTicketSummaryDTO,
  SupportQueueCounts,
  SupportTicketPagination,
  SupportTicketFilterParams,
  StaffMemberOptionDTO,
  SupportTicketDetailDTO,
  SupportTicketDetailResponse,
  SupportReplyRequest,
  SupportStatusUpdateRequest,
  SupportActionResponse,
  SupportTicketListResponse,
  PaymentMethod,
  PaymentProvider,
  OrderStatus,
  OrderPurpose,
  PaymentAttemptStatus,
  BankAccountRecordDTO,
  PaymentLedgerRecordDTO,
  PaymentAttemptDTO,
  PaymentLedgerOrderDTO,
  FinancialCurrencyTotalsDTO,
  PaymentLedgerSummaryDTO,
  PaymentLedgerFilterParams,
  DesktopPaymentOrdersResponse,
  PaymentOrderDetailResponse,
  WireTransferQueueItemDTO,
  WireQueueResponse,
  DesktopBankAccountsResponse,

  // Common API Envelopes
  ApiResponse,
  ApiErrorResponse,
  PaginatedResult,

  // Phase 4.2: Bank Reconciliation & DLQ DTOs
  ReconciliationBatchSummaryDTO,
  ReconciliationLineDTO,
  PaymentDeadLetterJobDTO,
  StatementUploadPreviewDTO,
  ReconciliationApprovalRequestDTO,

  // Security Audit Log Explorer (Phase 2.7)
  AuditCategory,
  AuditLogSeverity,
  AuditCategoryDef,
  AuditLogActorDTO,
  AuditLogTargetResourceDTO,
  AuditLogDeviceDTO,
  AuditLogTargetUserDTO,
  AuditLogItemDTO,
  AuditLogDetailDTO,
  DesktopAuditLogsPagination,
  DesktopAuditLogsResponse,
  DesktopAuditLogDetailResponse,
  AuditLogFilterParams,
} from "@edclipse/contracts";

export {
  isPlatformStaffRole,
  isSuperAdmin,
  isStaffBearingAccount,
  STAFF_ROLE_SET,
  SUPPORTED_BANK_CURRENCIES,
  CANONICAL_AUDIT_CATEGORIES,
} from "@edclipse/contracts";

