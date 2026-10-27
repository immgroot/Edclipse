"use client";

import React, { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  Edit,
  Trash2,
  Copy,
  FolderTree,
  Video,
  GripVertical,
  ChevronDown,
  ChevronRight,
  MoveRight,
  ExternalLink,
  Layers,
  Sparkles,
  Clock,
  CheckCircle2,
  Paperclip,
  Upload,
  FileText,
  FileCode,
  File,
  AlertCircle,
  Check,
  RefreshCw,
  Lock,
  Film,
  Play,
  Pause,
  X,
  Unlink,
  Link2,
  Eye,
  AlertTriangle,
  FolderPlus,
  Languages,
  Globe,
  EyeOff,
  ShieldAlert,
  ShieldCheck,
  CheckSquare,
  Loader2,
} from "lucide-react";
import { DragDropList, DragHandle } from "@/components/admin/DragDropList";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { VideoProvider } from "@/lib/types";
import { formatDuration, formatTime, parseTimeToSeconds, cn } from "@/lib/utils";
import {
  uploadToBunnyTus,
  validateVideoFile,
  BunnyTusUploadController,
  BunnyTusUploadProgress,
  formatSpeed,
  formatTimeRemaining,
  formatFileSize,
  MAX_UPLOAD_SIZE_BYTES,
} from "@/lib/bunny-tus-client";
import { BunnyVideoPickerModal, BunnyVideoItem } from "@/components/admin/BunnyVideoPickerModal";
import { BunnyBulkImportModal } from "@/components/admin/BunnyBulkImportModal";
import { LectureSubtitlesModal } from "@/components/admin/LectureSubtitlesModal";
import { extractBunnyVideoId } from "@/lib/video-providers";

export interface AttachmentItem {
  id: string;
  lectureId: string;
  title: string;
  fileUrl: string;
  fileType: string;
  fileSize?: string | null;
  createdAt?: string;
}

interface LectureData {
  id: string;
  sectionId: string;
  title: string;
  description?: string | null;
  videoProvider: VideoProvider;
  videoUrl: string;
  bunnyVideoId?: string | null;
  bunnyLibraryId?: string | null;
  duration: number;
  thumbnailUrl?: string | null;
  sortOrder: number;
  status: "DRAFT" | "PUBLISHED";
  attachments?: AttachmentItem[];
}

interface SectionData {
  id: string;
  courseId: string;
  title: string;
  description?: string | null;
  sortOrder: number;
  status: "DRAFT" | "PUBLISHED";
  lectures: LectureData[];
}

interface CourseOption {
  id: string;
  title: string;
  slug: string;
}

export default function AdminContentPage() {
  const searchParams = useSearchParams();
  const { success, error } = useToast();
  const { hasPermission } = useAdminPermissions();

  const canCreateSection = hasPermission("content.curriculum.sections.create");
  const canEditSection = hasPermission("content.curriculum.sections.edit");
  const canDeleteSection = hasPermission("content.curriculum.sections.delete");
  const canReorderSections = hasPermission("content.curriculum.sections.reorder");
  const canCreateLecture = hasPermission("content.curriculum.lectures.create");
  const canEditLecture = hasPermission("content.curriculum.lectures.edit");
  const canDeleteLecture = hasPermission("content.curriculum.lectures.delete");
  const canReorderLectures = hasPermission("content.curriculum.lectures.reorder");
  const canMoveLecture = hasPermission("content.curriculum.lectures.move");
  const canUploadAttachment = hasPermission("content.curriculum.attachments.upload");
  const canDeleteAttachment = hasPermission("content.curriculum.attachments.delete");
  const canManageResources = canUploadAttachment || canDeleteAttachment;
  const canPublishCourse = hasPermission("content.courses.publish");

  // Bunny Stream Video Capabilities (RBAC 4.0)
  const canBrowseBunny = hasPermission("content.curriculum.video.browse");
  const canLinkBunny = hasPermission("content.curriculum.video.link");
  const canReplaceBunny = hasPermission("content.curriculum.video.replace");
  const canUploadBunny = hasPermission("content.curriculum.video.upload");
  const canBulkImportBunny = hasPermission("content.curriculum.video.bulk_import");
  const canManageSubtitles = hasPermission("content.curriculum.subtitles.manage");

  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [sections, setSections] = useState<SectionData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSectionsLoading, setIsSectionsLoading] = useState(false);

  // Subtitle Management Modal state
  const [subtitleModalLecture, setSubtitleModalLecture] = useState<LectureData | null>(null);

  // Bulk Import Modal state
  const [isBulkImportModalOpen, setIsBulkImportModalOpen] = useState(false);
  const [bulkImportTargetSectionId, setBulkImportTargetSectionId] = useState<string | null>(null);

  // Collapse / expand states for sections
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // Section Modal
  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<SectionData | null>(null);
  const [sectionTitle, setSectionTitle] = useState("");
  const [sectionDescription, setSectionDescription] = useState("");
  const [sectionStatus, setSectionStatus] = useState<"DRAFT" | "PUBLISHED">("PUBLISHED");

  // Lecture Modal
  const [isLectureModalOpen, setIsLectureModalOpen] = useState(false);
  const [targetSectionId, setTargetSectionId] = useState("");
  const [editingLecture, setEditingLecture] = useState<LectureData | null>(null);
  const [lectureTitle, setLectureTitle] = useState("");
  const [lectureDescription, setLectureDescription] = useState("");
  const [lectureProvider, setLectureProvider] = useState<VideoProvider>("bunny");
  const [lectureUrl, setLectureUrl] = useState("");
  const [lectureBunnyVideoId, setLectureBunnyVideoId] = useState<string | null>(null);
  const [lectureBunnyLibraryId, setLectureBunnyLibraryId] = useState<string | null>(null);
  const [lectureDurationStr, setLectureDurationStr] = useState("");
  const [lectureThumbnailUrl, setLectureThumbnailUrl] = useState("");
  const [lectureStatus, setLectureStatus] = useState<"DRAFT" | "PUBLISHED">("PUBLISHED");
  const [isSavingLecture, setIsSavingLecture] = useState(false);

  // Bunny Stream states
  const [isBunnyConfigured, setIsBunnyConfigured] = useState(false);
  const [configuredBunnyLibraryId, setConfiguredBunnyLibraryId] = useState<string | null>(null);
  const [isBunnyPickerOpen, setIsBunnyPickerOpen] = useState(false);
  const [bunnyUploadProgress, setBunnyUploadProgress] = useState<number | null>(null);
  const [bunnyUploadState, setBunnyUploadState] = useState<
    "idle" | "validating" | "uploading" | "paused" | "transfer_complete" | "processing" | "ready" | "failed"
  >("idle");
  const [bunnyUploadSpeed, setBunnyUploadSpeed] = useState<string>("--");
  const [bunnyUploadEta, setBunnyUploadEta] = useState<string>("--");
  const [bunnyUploadFileName, setBunnyUploadFileName] = useState<string>("");
  const [bunnyUploadFileSize, setBunnyUploadFileSize] = useState<number>(0);
  const [bunnyUploadError, setBunnyUploadError] = useState<string | null>(null);
  const uploadControllerRef = React.useRef<BunnyTusUploadController | null>(null);
  const uploadPollingTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  // Staff Video Preview Modal State
  const [staffPreviewModalOpen, setStaffPreviewModalOpen] = useState(false);
  const [staffPreviewEmbedUrl, setStaffPreviewEmbedUrl] = useState<string | null>(null);
  const [staffPreviewTitle, setStaffPreviewTitle] = useState("");
  const [isStaffPreviewLoading, setIsStaffPreviewLoading] = useState(false);
  const [staffPreviewError, setStaffPreviewError] = useState<string | null>(null);

  // Manage Attachments Modal State
  const [attachmentLecture, setAttachmentLecture] = useState<LectureData | null>(null);
  const [attachmentsList, setAttachmentsList] = useState<AttachmentItem[]>([]);
  const [isLoadingAttachments, setIsLoadingAttachments] = useState(false);
  const [attachmentMode, setAttachmentMode] = useState<"upload" | "url">("upload");
  const [newAttachmentTitle, setNewAttachmentTitle] = useState("");
  const [newAttachmentUrl, setNewAttachmentUrl] = useState("");
  const [newAttachmentType, setNewAttachmentType] = useState("pdf");
  const [newAttachmentFile, setNewAttachmentFile] = useState<File | null>(null);
  const [isSubmittingAttachment, setIsSubmittingAttachment] = useState(false);

  // Move Lecture Modal
  const [moveLectureTarget, setMoveLectureTarget] = useState<LectureData | null>(null);
  const [destinationSectionId, setDestinationSectionId] = useState("");

  // Delete Confirmations
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<SectionData | null>(null);
  const [deleteLectureTarget, setDeleteLectureTarget] = useState<LectureData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Server-Enforced Duplicate Video Assignment Warning Confirmation Dialog State
  const [duplicateConflictDialog, setDuplicateConflictDialog] = useState<{
    isOpen: boolean;
    conflicts: Array<{
      lectureId: string;
      lectureTitle: string;
      sectionTitle: string;
      courseTitle: string;
    }>;
    videoTitle?: string;
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    conflicts: [],
    onConfirm: async () => {},
  });

  // Bulk Publishing & Multi-Selection States (Phase 1)
  const [selectedLectureIds, setSelectedLectureIds] = useState<Set<string>>(new Set());
  const [bulkModal, setBulkModal] = useState<{
    isOpen: boolean;
    mode: "SELECTED_PUBLISH" | "SELECTED_UNPUBLISH" | "SECTION_PUBLISH" | "SECTION_UNPUBLISH" | "COURSE_PUBLISH" | "COURSE_UNPUBLISH";
    sectionId?: string;
    sectionTitle?: string;
    readyCount?: number;
    unreadyCount?: number;
    unreadyTitles?: string[];
  } | null>(null);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState<boolean>(false);
  const [readinessModalOpen, setReadinessModalOpen] = useState<boolean>(false);
  const [readinessReport, setReadinessReport] = useState<any | null>(null);
  const [isLoadingReadiness, setIsLoadingReadiness] = useState<boolean>(false);

  // Load course list
  useEffect(() => {
    async function loadCourses() {
      try {
        const res = await fetch("/api/admin/courses");
        if (res.ok) {
          const data = await res.json();
          const list = data.courses || [];
          setCourses(list);

          const paramCourseId = searchParams.get("courseId");
          if (paramCourseId && list.some((c: any) => c.id === paramCourseId)) {
            setSelectedCourseId(paramCourseId);
          } else if (list.length > 0) {
            setSelectedCourseId(list[0].id);
          }
        }
      } catch {
        error("Failed to load courses");
      } finally {
        setIsLoading(false);
      }
    }
    async function checkBunny() {
      try {
        const res = await fetch("/api/admin/videos/bunny");
        if (res.ok) {
          const data = await res.json();
          setIsBunnyConfigured(Boolean(data.isConfigured));
          if (data.libraryId) {
            setConfiguredBunnyLibraryId(data.libraryId);
          }
        }
      } catch {
        setIsBunnyConfigured(false);
      }
    }
    loadCourses();
    checkBunny();
  }, [searchParams]);

  // Load curriculum sections and lectures with scroll and expansion state preservation
  const loadCurriculum = async (
    courseId: string,
    options?: { silent?: boolean; targetSectionId?: string }
  ) => {
    if (!courseId) return;
    const isSilent = options?.silent ?? false;
    try {
      if (!isSilent) {
        setIsSectionsLoading(true);
      }
      const res = await fetch(`/api/admin/courses/${courseId}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const secs: SectionData[] = data.course?.sections || [];
        setSections(secs);

        // Preserve current expanded state across updates
        setExpandedSections((prev) => {
          const next: Record<string, boolean> = { ...prev };
          secs.forEach((s) => {
            if (next[s.id] === undefined) {
              next[s.id] = true;
            }
          });
          // Ensure target section is expanded
          if (options?.targetSectionId) {
            next[options.targetSectionId] = true;
          }
          return next;
        });

        // Keep target section in viewport
        if (options?.targetSectionId) {
          setTimeout(() => {
            const el = document.getElementById(`admin-section-${options.targetSectionId}`);
            if (el) {
              el.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }
          }, 60);
        }
      }
    } catch {
      error("Failed to load course curriculum");
    } finally {
      if (!isSilent) {
        setIsSectionsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      loadCurriculum(selectedCourseId);
    }
  }, [selectedCourseId]);

  const toggleSection = (id: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  // Selection Handlers (Multi-Lecture Selection - Phase 1)
  const toggleSelectLecture = (id: string) => {
    setSelectedLectureIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectSection = (sectionId: string) => {
    const section = sections.find((s) => s.id === sectionId);
    if (!section) return;
    const secLectureIds = section.lectures?.map((l) => l.id) || [];
    const allSelected = secLectureIds.every((id) => selectedLectureIds.has(id));

    setSelectedLectureIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        secLectureIds.forEach((id) => next.delete(id));
      } else {
        secLectureIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const selectAllLectures = () => {
    const allIds = sections.flatMap((s) => s.lectures?.map((l) => l.id) || []);
    setSelectedLectureIds(new Set(allIds));
  };

  const clearSelection = () => {
    setSelectedLectureIds(new Set());
  };

  // Status Toggles with Validation Gates
  const handleToggleLectureStatus = async (lectureId: string, currentStatus: "DRAFT" | "PUBLISHED") => {
    const nextStatus = currentStatus === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    const lecture = sections.flatMap((s) => s.lectures).find((l) => l.id === lectureId);

    if (nextStatus === "PUBLISHED" && lecture) {
      if (!lecture.bunnyVideoId && !lecture.videoUrl) {
        error(`Cannot publish "${lecture.title}": No video source assigned.`);
        return;
      }
    }

    try {
      const res = await fetch(`/api/admin/lectures/${lectureId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        success(`Lecture updated to ${nextStatus}`);
        setSections((prev) =>
          prev.map((s) => ({
            ...s,
            lectures: s.lectures.map((l) => (l.id === lectureId ? { ...l, status: nextStatus } : l)),
          }))
        );
      } else {
        const d = await res.json().catch(() => ({}));
        error(d.error || "Failed to update lecture status");
      }
    } catch {
      error("Network error updating lecture status");
    }
  };

  const handleToggleSectionStatus = async (sectionId: string, currentStatus: "DRAFT" | "PUBLISHED") => {
    const nextStatus = currentStatus === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    try {
      const res = await fetch(`/api/admin/sections/${sectionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        success(`Section updated to ${nextStatus}`);
        setSections((prev) =>
          prev.map((s) => (s.id === sectionId ? { ...s, status: nextStatus } : s))
        );
      } else {
        const d = await res.json().catch(() => ({}));
        error(d.error || "Failed to update section status");
      }
    } catch {
      error("Network error updating section status");
    }
  };

  // Bulk Publishing Preparation & Execution
  const prepareBulkPublishSelected = () => {
    if (selectedLectureIds.size === 0) return;
    const allLecs = sections.flatMap((s) => s.lectures).filter((l) => selectedLectureIds.has(l.id));
    const ready = allLecs.filter((l) => l.bunnyVideoId || l.videoUrl);
    const unready = allLecs.filter((l) => !l.bunnyVideoId && !l.videoUrl);

    setBulkModal({
      isOpen: true,
      mode: "SELECTED_PUBLISH",
      readyCount: ready.length,
      unreadyCount: unready.length,
      unreadyTitles: unready.map((l) => l.title),
    });
  };

  const prepareBulkUnpublishSelected = () => {
    if (selectedLectureIds.size === 0) return;
    setBulkModal({
      isOpen: true,
      mode: "SELECTED_UNPUBLISH",
    });
  };

  const prepareBulkPublishSection = (sectionId: string, sectionTitle: string) => {
    const section = sections.find((s) => s.id === sectionId);
    if (!section) return;
    const ready = section.lectures.filter((l) => l.bunnyVideoId || l.videoUrl);
    const unready = section.lectures.filter((l) => !l.bunnyVideoId && !l.videoUrl);

    setBulkModal({
      isOpen: true,
      mode: "SECTION_PUBLISH",
      sectionId,
      sectionTitle,
      readyCount: ready.length,
      unreadyCount: unready.length,
      unreadyTitles: unready.map((l) => l.title),
    });
  };

  const prepareBulkUnpublishSection = (sectionId: string, sectionTitle: string) => {
    setBulkModal({
      isOpen: true,
      mode: "SECTION_UNPUBLISH",
      sectionId,
      sectionTitle,
    });
  };

  const prepareBulkPublishCourse = () => {
    if (!selectedCourseId) return;
    const allLecs = sections.flatMap((s) => s.lectures);
    const ready = allLecs.filter((l) => l.bunnyVideoId || l.videoUrl);
    const unready = allLecs.filter((l) => !l.bunnyVideoId && !l.videoUrl);

    setBulkModal({
      isOpen: true,
      mode: "COURSE_PUBLISH",
      readyCount: ready.length,
      unreadyCount: unready.length,
      unreadyTitles: unready.map((l) => l.title),
    });
  };

  const prepareBulkUnpublishCourse = () => {
    if (!selectedCourseId) return;
    setBulkModal({
      isOpen: true,
      mode: "COURSE_UNPUBLISH",
    });
  };

  const executeBulkAction = async () => {
    if (!bulkModal || !selectedCourseId) return;
    setIsBulkSubmitting(true);
    try {
      let payload: any = {};
      if (bulkModal.mode === "SELECTED_PUBLISH") {
        payload = {
          action: "PUBLISH_LECTURES",
          lectureIds: Array.from(selectedLectureIds),
          allowPartial: true,
        };
      } else if (bulkModal.mode === "SELECTED_UNPUBLISH") {
        payload = {
          action: "UNPUBLISH_LECTURES",
          lectureIds: Array.from(selectedLectureIds),
        };
      } else if (bulkModal.mode === "SECTION_PUBLISH") {
        payload = {
          action: "SET_SECTION_STATUS",
          sectionId: bulkModal.sectionId,
          status: "PUBLISHED",
          cascadeLectures: true,
        };
      } else if (bulkModal.mode === "SECTION_UNPUBLISH") {
        payload = {
          action: "SET_SECTION_STATUS",
          sectionId: bulkModal.sectionId,
          status: "DRAFT",
          cascadeLectures: true,
        };
      } else if (bulkModal.mode === "COURSE_PUBLISH") {
        payload = {
          action: "BULK_PUBLISH_COURSE",
          courseId: selectedCourseId,
          publishSections: true,
          publishReadyLectures: true,
        };
      } else if (bulkModal.mode === "COURSE_UNPUBLISH") {
        payload = {
          action: "BULK_UNPUBLISH_COURSE",
          courseId: selectedCourseId,
          unpublishSections: true,
          unpublishLectures: true,
        };
      }

      const res = await fetch("/api/admin/curriculum/bulk-publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success("Bulk operation executed successfully");
        setBulkModal(null);
        clearSelection();
        await loadCurriculum(selectedCourseId, { silent: true });
      } else {
        error(data.error || data.message || "Bulk operation failed");
      }
    } catch {
      error("Network error executing bulk operation");
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  const handleFetchReadiness = async () => {
    if (!selectedCourseId) return;
    setIsLoadingReadiness(true);
    try {
      const res = await fetch(`/api/admin/curriculum/bulk-publish?courseId=${selectedCourseId}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setReadinessReport(data.report);
        setReadinessModalOpen(true);
      } else {
        error(data.error || "Failed to load readiness report");
      }
    } catch {
      error("Network error loading readiness report");
    } finally {
      setIsLoadingReadiness(false);
    }
  };

  // Section CRUD operations
  const handleOpenAddSection = () => {
    setEditingSection(null);
    setSectionTitle("");
    setSectionDescription("");
    setSectionStatus("PUBLISHED");
    setIsSectionModalOpen(true);
  };

  const handleOpenEditSection = (section: SectionData) => {
    setEditingSection(section);
    setSectionTitle(section.title);
    setSectionDescription(section.description || "");
    setSectionStatus(section.status);
    setIsSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionTitle.trim()) return;

    try {
      const url = editingSection
        ? `/api/admin/sections/${editingSection.id}`
        : "/api/admin/sections";
      const method = editingSection ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: selectedCourseId,
          title: sectionTitle.trim(),
          description: sectionDescription.trim() || null,
          status: sectionStatus,
        }),
      });

      if (res.ok) {
        success(editingSection ? "Section updated" : "Section created");
        setIsSectionModalOpen(false);
        const data = await res.json();
        const secId = editingSection ? editingSection.id : data.section?.id;
        await loadCurriculum(selectedCourseId, { silent: true, targetSectionId: secId });
      } else {
        error("Failed to save section");
      }
    } catch {
      error("Error saving section");
    }
  };

  const handleDeleteSection = async () => {
    if (!deleteSectionTarget) return;
    try {
      setIsDeleting(true);
      const res = await fetch(`/api/admin/sections/${deleteSectionTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        success("Section deleted");
        setDeleteSectionTarget(null);
        await loadCurriculum(selectedCourseId, { silent: true });
      } else {
        error("Failed to delete section");
      }
    } catch {
      error("Error deleting section");
    } finally {
      setIsDeleting(false);
    }
  };

  // Section Drag and Drop Reordering
  const handleReorderSections = async (newSections: SectionData[]) => {
    setSections(newSections);
    try {
      const res = await fetch("/api/admin/sections/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionIds: newSections.map((s) => s.id),
        }),
      });
      if (res.ok) {
        success("Sections reordered");
      } else {
        error("Failed to save section order");
        await loadCurriculum(selectedCourseId);
      }
    } catch {
      error("Network error reordering sections");
      await loadCurriculum(selectedCourseId);
    }
  };

  // Encoding status polling with bounded exponential backoff
  const startEncodingStatusPolling = (videoId: string) => {
    if (uploadPollingTimerRef.current) {
      clearTimeout(uploadPollingTimerRef.current);
      uploadPollingTimerRef.current = null;
    }

    const startTime = Date.now();
    const maxDurationMs = 15 * 60 * 1000; // 15 minutes ceiling

    const poll = async () => {
      const elapsed = Date.now() - startTime;
      if (elapsed > maxDurationMs) {
        return;
      }

      try {
        const res = await fetch(`/api/admin/videos/bunny?videoId=${encodeURIComponent(videoId)}`);
        if (res.ok) {
          const data = await res.json();
          if (data.status === "READY") {
            setBunnyUploadState("ready");
            if (data.video?.duration && !lectureDurationStr) {
              setLectureDurationStr(formatTime(data.video.duration));
            }
            if (data.video?.thumbnailUrl && !lectureThumbnailUrl) {
              setLectureThumbnailUrl(data.video.thumbnailUrl);
            }
            success("Bunny video processing complete!");
            return;
          } else if (data.status === "FAILED") {
            setBunnyUploadState("failed");
            setBunnyUploadError("Bunny video encoding failed.");
            error("Bunny video encoding failed.");
            return;
          }
        }
      } catch {
        // ignore transient network errors
      }

      // Exponential backoff: 3s (<30s), 5s (30s-150s), 10s (>150s)
      const nextInterval = elapsed < 30000 ? 3000 : elapsed < 150000 ? 5000 : 10000;
      uploadPollingTimerRef.current = setTimeout(poll, nextInterval);
    };

    uploadPollingTimerRef.current = setTimeout(poll, 3000);
  };

  // Direct browser-to-Bunny resumable TUS upload with progress tracking
  const handleBunnyFileUpload = async (file: File) => {
    if (!file) return;

    // Validate size and format
    const validation = validateVideoFile(file);
    if (!validation.valid) {
      error(validation.error || "Invalid video file.");
      return;
    }

    if (!canUploadBunny) {
      error("Access denied. You lack permission: content.curriculum.video.upload.");
      return;
    }

    const cleanTitle = lectureTitle.trim() || file.name.replace(/\.[^/.]+$/, "");
    if (!lectureTitle.trim()) {
      setLectureTitle(cleanTitle);
    }

    setBunnyUploadState("uploading");
    setBunnyUploadProgress(0);
    setBunnyUploadSpeed("--");
    setBunnyUploadEta("--");
    setBunnyUploadFileName(file.name);
    setBunnyUploadFileSize(file.size);
    setBunnyUploadError(null);

    try {
      // 1. Authorize upload via server endpoint (strictly pins library & logs audit event)
      const initRes = await fetch("/api/admin/videos/bunny", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          libraryId: configuredBunnyLibraryId || undefined,
          fileSizeBytes: file.size,
          fileName: file.name,
        }),
      });

      if (!initRes.ok) {
        const data = await initRes.json().catch(() => ({}));
        throw new Error(data.error || "Failed to initialize Bunny upload.");
      }

      const { videoId, libraryId, signature, expiration, endpoint } = await initRes.json();

      // Immediately persist identifiers in state so they are not lost
      setLectureBunnyVideoId(videoId);
      setLectureBunnyLibraryId(String(libraryId));
      setLectureUrl(`https://player.mediadelivery.net/embed/${libraryId}/${videoId}`);

      // 2. Perform resumable TUS upload
      const controller = new BunnyTusUploadController();
      uploadControllerRef.current = controller;

      try {
        await controller.start({
          file,
          endpoint: endpoint || "https://video.bunnycdn.com/tusupload",
          libraryId: String(libraryId),
          videoId,
          signature,
          expiration,
          title: cleanTitle,
          onProgress: (p) => {
            setBunnyUploadProgress(p.percentage);
            if (p.speedFormatted) setBunnyUploadSpeed(p.speedFormatted);
            if (p.timeRemainingFormatted) setBunnyUploadEta(p.timeRemainingFormatted);
            if (p.state === "transfer_complete") {
              setBunnyUploadState("transfer_complete");
            }
          },
        });

        // Upload complete
        setBunnyUploadProgress(100);
        setBunnyUploadSpeed("--");
        setBunnyUploadEta("--");
        setBunnyUploadState("processing");

        // Notify backend of upload completion
        try {
          await fetch("/api/admin/videos/bunny", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              videoId,
              libraryId,
              uploadStatus: "completed",
            }),
          });
        } catch {
          // non-blocking notification
        }

        success("Video bytes transferred! Bunny Stream is now transcoding in background.");
        startEncodingStatusPolling(videoId);
      } catch (tusErr: any) {
        if (tusErr.message === "UPLOAD_PAUSED") {
          setBunnyUploadState("paused");
          return;
        }
        if (tusErr.message === "UPLOAD_CANCELLED") {
          setBunnyUploadState("idle");
          return;
        }
        throw tusErr;
      }
    } catch (err: any) {
      setBunnyUploadState("failed");
      setBunnyUploadError(err.message || "Failed to upload video to Bunny.");
      error(err.message || "Failed to upload video to Bunny.");
    }
  };

  const handlePauseBunnyUpload = () => {
    if (uploadControllerRef.current) {
      uploadControllerRef.current.pause();
      setBunnyUploadState("paused");
    }
  };

  const handleResumeBunnyUpload = async () => {
    if (!uploadControllerRef.current) return;
    setBunnyUploadState("uploading");
    try {
      await uploadControllerRef.current.resume();
      setBunnyUploadProgress(100);
      setBunnyUploadSpeed("--");
      setBunnyUploadEta("--");
      setBunnyUploadState("processing");

      if (lectureBunnyVideoId) {
        try {
          await fetch("/api/admin/videos/bunny", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              videoId: lectureBunnyVideoId,
              libraryId: lectureBunnyLibraryId || configuredBunnyLibraryId,
              uploadStatus: "completed",
            }),
          });
        } catch {}
        startEncodingStatusPolling(lectureBunnyVideoId);
      }
    } catch (err: any) {
      if (err.message === "UPLOAD_PAUSED") {
        setBunnyUploadState("paused");
        return;
      }
      if (err.message === "UPLOAD_CANCELLED") {
        setBunnyUploadState("idle");
        return;
      }
      setBunnyUploadState("failed");
      setBunnyUploadError(err.message || "Failed to resume upload.");
      error(err.message || "Failed to resume upload.");
    }
  };

  const handleCancelBunnyUpload = () => {
    if (uploadControllerRef.current) {
      uploadControllerRef.current.cancel();
      uploadControllerRef.current = null;
    }
    if (uploadPollingTimerRef.current) {
      clearTimeout(uploadPollingTimerRef.current);
      uploadPollingTimerRef.current = null;
    }
    // Cancel NEVER deletes Bunny assets automatically (per Phase 3.1C-2 spec)
    setBunnyUploadState("idle");
    setBunnyUploadProgress(null);
    setBunnyUploadSpeed("--");
    setBunnyUploadEta("--");
    setBunnyUploadFileName("");
    setBunnyUploadFileSize(0);
    setBunnyUploadError(null);
  };

  // Lecture CRUD operations
  const handleOpenAddLecture = (sectionId: string) => {
    if (uploadControllerRef.current) {
      uploadControllerRef.current.cancel();
      uploadControllerRef.current = null;
    }
    if (uploadPollingTimerRef.current) {
      clearTimeout(uploadPollingTimerRef.current);
      uploadPollingTimerRef.current = null;
    }
    setTargetSectionId(sectionId);
    setEditingLecture(null);
    setLectureTitle("");
    setLectureDescription("");
    setLectureProvider("bunny");
    setLectureUrl("");
    setLectureBunnyVideoId(null);
    setLectureBunnyLibraryId(null);
    setLectureDurationStr("");
    setLectureThumbnailUrl("");
    setLectureStatus("PUBLISHED");
    setBunnyUploadProgress(null);
    setBunnyUploadSpeed("--");
    setBunnyUploadEta("--");
    setBunnyUploadFileName("");
    setBunnyUploadFileSize(0);
    setBunnyUploadError(null);
    setBunnyUploadState("idle");
    // Explicitly guarantee the working section is expanded in client state
    setExpandedSections((prev) => ({ ...prev, [sectionId]: true }));
    setIsLectureModalOpen(true);
  };

  const handleOpenEditLecture = (lecture: LectureData) => {
    if (uploadControllerRef.current) {
      uploadControllerRef.current.cancel();
      uploadControllerRef.current = null;
    }
    if (uploadPollingTimerRef.current) {
      clearTimeout(uploadPollingTimerRef.current);
      uploadPollingTimerRef.current = null;
    }
    setTargetSectionId(lecture.sectionId);
    setEditingLecture(lecture);
    setLectureTitle(lecture.title);
    setLectureDescription(lecture.description || "");
    setLectureProvider(lecture.videoProvider);
    setLectureUrl(lecture.videoUrl);

    // Resolve Bunny video GUID from database field or legacy videoUrl
    const extracted = extractBunnyVideoId(lecture.bunnyVideoId || lecture.videoUrl);
    const initialGuid = lecture.bunnyVideoId || extracted?.videoId || null;
    const initialLibId = lecture.bunnyLibraryId || extracted?.libraryId || configuredBunnyLibraryId || null;
    setLectureBunnyVideoId(initialGuid);
    setLectureBunnyLibraryId(initialLibId);

    setLectureDurationStr(formatTime(lecture.duration));
    setLectureThumbnailUrl(lecture.thumbnailUrl || "");
    setLectureStatus(lecture.status);
    setBunnyUploadProgress(null);
    setBunnyUploadSpeed("--");
    setBunnyUploadEta("--");
    setBunnyUploadFileName("");
    setBunnyUploadFileSize(0);
    setBunnyUploadError(null);
    setBunnyUploadState(lecture.videoUrl || initialGuid ? "ready" : "idle");
    setIsLectureModalOpen(true);
  };

  const handleDuplicateLecture = async (lecture: LectureData, options?: { allowDuplicate?: boolean }) => {
    try {
      const res = await fetch("/api/admin/lectures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: lecture.sectionId,
          title: `${lecture.title} (Copy)`,
          description: lecture.description,
          videoProvider: lecture.videoProvider,
          videoUrl: lecture.videoUrl,
          bunnyVideoId: lecture.bunnyVideoId || undefined,
          bunnyLibraryId: lecture.bunnyLibraryId || undefined,
          duration: lecture.duration,
          thumbnailUrl: lecture.thumbnailUrl,
          status: "DRAFT",
          allowDuplicate: Boolean(options?.allowDuplicate),
        }),
      });

      if (res.ok) {
        success("Lecture duplicated as draft");
        setDuplicateConflictDialog((prev) => ({ ...prev, isOpen: false }));
        await loadCurriculum(selectedCourseId, {
          silent: true,
          targetSectionId: lecture.sectionId,
        });
      } else {
        const data = await res.json();
        if (res.status === 409 && data.isDuplicate) {
          setDuplicateConflictDialog({
            isOpen: true,
            conflicts: data.conflicts || [],
            videoTitle: lecture.title,
            onConfirm: async () => {
              await handleDuplicateLecture(lecture, { allowDuplicate: true });
            },
          });
          return;
        }
        error(data.error || "Failed to duplicate lecture");
      }
    } catch {
      error("Error duplicating lecture");
    }
  };

  // Video Selection from Bunny Library Picker
  const handleSelectBunnyVideo = (video: BunnyVideoItem) => {
    setLectureBunnyVideoId(video.id);
    setLectureBunnyLibraryId(configuredBunnyLibraryId || null);
    setLectureUrl(`/api/video/${video.id}`);
    setLectureProvider("bunny");
    setBunnyUploadState("ready");

    // Auto-fill duration if available
    if (video.length > 0) {
      setLectureDurationStr(formatTime(video.length));
    }

    // Auto-fill title ONLY if currently empty (clean video filename extension)
    const cleanTitle = (video.title || "").replace(/\.(mp4|mov|avi|mkv|webm)$/i, "").trim();
    if (!lectureTitle.trim() && cleanTitle) {
      setLectureTitle(cleanTitle);
    }

    // Auto-fill thumbnail ONLY if currently empty
    if (!lectureThumbnailUrl.trim() && video.thumbnailUrl) {
      setLectureThumbnailUrl(video.thumbnailUrl);
    }

    success("Video selected and attached to lecture.");
  };

  // Unlink Attached Bunny Video
  const handleUnlinkBunnyVideo = () => {
    if (!canReplaceBunny) {
      error("Access denied. You lack permission: content.curriculum.video.replace to unlink video assets.");
      return;
    }
    setLectureBunnyVideoId(null);
    setLectureBunnyLibraryId(null);
    setLectureUrl("");
    setBunnyUploadState("idle");
    success("Video unlinked from lecture.");
  };

  // Staff Video Preview Generator
  const handleOpenStaffPreview = async (videoId: string, title?: string) => {
    if (!canBrowseBunny) {
      error("Access denied. You lack permission: content.curriculum.video.browse to preview video assets.");
      return;
    }
    setStaffPreviewTitle(title || lectureTitle || "Lecture Video Preview");
    setStaffPreviewEmbedUrl(null);
    setStaffPreviewError(null);
    setIsStaffPreviewLoading(true);
    setStaffPreviewModalOpen(true);

    try {
      const res = await fetch(`/api/admin/videos/bunny/preview?videoId=${encodeURIComponent(videoId)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate staff preview token.");
      }
      setStaffPreviewEmbedUrl(data.embedUrl);
    } catch (err: any) {
      console.error("Staff preview error:", err);
      setStaffPreviewError(err.message || "Unable to load preview player.");
    } finally {
      setIsStaffPreviewLoading(false);
    }
  };

  const handleSaveLecture = async (e?: React.FormEvent, options?: { allowDuplicate?: boolean }) => {
    if (e) e.preventDefault();
    if (!lectureTitle.trim() || (!lectureUrl.trim() && !lectureBunnyVideoId)) return;

    try {
      setIsSavingLecture(true);
      const durationSeconds = parseTimeToSeconds(lectureDurationStr);
      const url = editingLecture
        ? `/api/admin/lectures/${editingLecture.id}`
        : "/api/admin/lectures";
      const method = editingLecture ? "PUT" : "POST";

      const finalVideoUrl = lectureUrl.trim() || (lectureBunnyVideoId ? `/api/video/${lectureBunnyVideoId}` : "");

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: targetSectionId,
          title: lectureTitle.trim(),
          description: lectureDescription.trim() || null,
          videoProvider: lectureProvider,
          videoUrl: finalVideoUrl,
          bunnyVideoId: lectureBunnyVideoId || undefined,
          bunnyLibraryId: lectureBunnyLibraryId || undefined,
          duration: durationSeconds,
          thumbnailUrl: lectureThumbnailUrl.trim() || null,
          status: lectureStatus,
          allowDuplicate: Boolean(options?.allowDuplicate),
        }),
      });

      if (res.ok) {
        success(editingLecture ? "Lecture updated" : "Lecture created successfully");
        setIsLectureModalOpen(false);
        setDuplicateConflictDialog((prev) => ({ ...prev, isOpen: false }));
        // Silently reload without unmounting DOM or resetting scroll
        await loadCurriculum(selectedCourseId, {
          silent: true,
          targetSectionId,
        });
      } else {
        const data = await res.json();
        if (res.status === 409 && data.isDuplicate) {
          setDuplicateConflictDialog({
            isOpen: true,
            conflicts: data.conflicts || [],
            videoTitle: lectureTitle,
            onConfirm: async () => {
              await handleSaveLecture(undefined, { allowDuplicate: true });
            },
          });
          return;
        }
        error(data.error || "Failed to save lecture");
      }
    } catch {
      error("Error saving lecture");
    } finally {
      setIsSavingLecture(false);
    }
  };

  const handleDeleteLecture = async () => {
    if (!deleteLectureTarget) return;
    const secId = deleteLectureTarget.sectionId;
    try {
      setIsDeleting(true);
      const res = await fetch(`/api/admin/lectures/${deleteLectureTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        success("Lecture deleted");
        setDeleteLectureTarget(null);
        await loadCurriculum(selectedCourseId, {
          silent: true,
          targetSectionId: secId,
        });
      } else {
        error("Failed to delete lecture");
      }
    } catch {
      error("Error deleting lecture");
    } finally {
      setIsDeleting(false);
    }
  };

  // Lecture Reordering within a section
  const handleReorderLectures = async (sectionId: string, newLectures: LectureData[]) => {
    // Optimistically update local state
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, lectures: newLectures } : s))
    );

    try {
      const res = await fetch("/api/admin/lectures/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId,
          lectureIds: newLectures.map((l) => l.id),
        }),
      });

      if (res.ok) {
        success("Lectures reordered");
      } else {
        error("Failed to save lecture order");
        await loadCurriculum(selectedCourseId, { silent: true, targetSectionId: sectionId });
      }
    } catch {
      error("Network error reordering lectures");
      await loadCurriculum(selectedCourseId, { silent: true, targetSectionId: sectionId });
    }
  };

  // Move lecture to another section
  const handleMoveLecture = async () => {
    if (!moveLectureTarget || !destinationSectionId) return;

    try {
      const res = await fetch(`/api/admin/lectures/${moveLectureTarget.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: destinationSectionId,
        }),
      });

      if (res.ok) {
        success("Lecture moved to new section");
        const dest = destinationSectionId;
        setMoveLectureTarget(null);
        setDestinationSectionId("");
        await loadCurriculum(selectedCourseId, { silent: true, targetSectionId: dest });
      } else {
        error("Failed to move lecture");
      }
    } catch {
      error("Error moving lecture");
    }
  };

  // Attachment Management Handlers
  const handleOpenAttachments = async (lecture: LectureData) => {
    setAttachmentLecture(lecture);
    setNewAttachmentTitle("");
    setNewAttachmentUrl("");
    setNewAttachmentFile(null);
    setNewAttachmentType("pdf");
    setAttachmentMode("upload");
    try {
      setIsLoadingAttachments(true);
      const res = await fetch(`/api/admin/lectures/${lecture.id}/attachments`);
      if (res.ok) {
        const data = await res.json();
        setAttachmentsList(data.attachments || []);
      }
    } catch {
      error("Failed to load attachments");
    } finally {
      setIsLoadingAttachments(false);
    }
  };

  const handleCreateAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attachmentLecture) return;

    try {
      setIsSubmittingAttachment(true);
      let res: Response;

      if (attachmentMode === "upload") {
        if (!newAttachmentFile) {
          error("Please select a file to upload");
          setIsSubmittingAttachment(false);
          return;
        }

        const formData = new FormData();
        formData.append("file", newAttachmentFile);
        formData.append("title", newAttachmentTitle.trim() || newAttachmentFile.name);

        res = await fetch(`/api/admin/lectures/${attachmentLecture.id}/attachments`, {
          method: "POST",
          body: formData,
        });
      } else {
        if (!newAttachmentTitle.trim() || !newAttachmentUrl.trim()) {
          error("Title and URL are required");
          setIsSubmittingAttachment(false);
          return;
        }

        res = await fetch(`/api/admin/lectures/${attachmentLecture.id}/attachments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: newAttachmentTitle.trim(),
            fileUrl: newAttachmentUrl.trim(),
            fileType: newAttachmentType,
          }),
        });
      }

      if (res.ok) {
        const data = await res.json();
        success("Attachment added successfully");
        setAttachmentsList((prev) => [data.attachment, ...prev]);
        setNewAttachmentTitle("");
        setNewAttachmentUrl("");
        setNewAttachmentFile(null);
        await loadCurriculum(selectedCourseId, {
          silent: true,
          targetSectionId: attachmentLecture.sectionId,
        });
      } else {
        const data = await res.json();
        error(data.error || "Failed to add attachment");
      }
    } catch {
      error("Error creating attachment");
    } finally {
      setIsSubmittingAttachment(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!attachmentLecture) return;
    try {
      const res = await fetch(`/api/admin/attachments/${attachmentId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        success("Attachment deleted");
        setAttachmentsList((prev) => prev.filter((a) => a.id !== attachmentId));
        await loadCurriculum(selectedCourseId, {
          silent: true,
          targetSectionId: attachmentLecture.sectionId,
        });
      } else {
        error("Failed to delete attachment");
      }
    } catch {
      error("Error deleting attachment");
    }
  };

  const totalLecturesCount = sections.reduce((acc, s) => acc + (s.lectures?.length || 0), 0);
  const publishedLecturesCount = sections.reduce(
    (acc, s) => acc + (s.lectures?.filter((l) => l.status === "PUBLISHED").length || 0),
    0
  );
  const draftLecturesCount = totalLecturesCount - publishedLecturesCount;
  const lecturesWithVideoCount = sections.reduce(
    (acc, s) => acc + (s.lectures?.filter((l) => Boolean(l.bunnyVideoId || l.videoUrl)).length || 0),
    0
  );

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Course Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b dark:border-[#272732] border-stone-200">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2.5">
            <FolderTree className="w-6 h-6 text-amber-400" />
            <span>Curriculum & Content Manager</span>
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Fast syllabus editor with drag-and-drop ordering and instant lecture creation.
          </p>
        </div>

        {/* Course Dropdown Selector */}
        <div className="flex items-center gap-3">
          <label className="text-xs font-mono text-stone-500 dark:text-stone-400 uppercase shrink-0">
            Course:
          </label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-xs font-medium text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          {canCreateSection && (
            <button
              onClick={handleOpenAddSection}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-600/20 transition-all shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Section</span>
            </button>
          )}

          {canBulkImportBunny && (
            <button
              type="button"
              onClick={() => {
                setBulkImportTargetSectionId(null);
                setIsBulkImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-amber-400 font-semibold text-xs rounded-xl transition-all shrink-0 cursor-pointer shadow-sm"
              title="Bulk import Bunny videos into this course"
            >
              <FolderPlus className="w-4 h-4 text-amber-500" />
              <span>Bulk Import Videos</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {isSectionsLoading ? (
        <div className="text-center py-20 text-xs text-stone-400 dark:text-stone-500 font-mono">
          Loading curriculum...
        </div>
      ) : sections.length === 0 ? (
        <div className="text-center py-16 dark:bg-[#12121a] bg-white border border-dashed dark:border-[#272732] border-stone-200 rounded-2xl p-8 space-y-3">
          <FolderTree className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-medium text-stone-700 dark:text-stone-300">
            No sections in this course yet.
          </h3>
          <p className="text-xs text-stone-400 dark:text-stone-500 max-w-sm mx-auto">
            Click &quot;Add Section&quot; to begin building your curriculum.
          </p>
          {canCreateSection && (
            <button
              onClick={handleOpenAddSection}
              className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Section</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Bulk Operations Toolbar */}
          <div className="p-3 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-stone-700 dark:text-stone-300">Curriculum Stats:</span>
              <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/40 text-emerald-400 font-mono text-[10px]">
                {publishedLecturesCount} / {totalLecturesCount} Published
              </span>
              {draftLecturesCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/40 text-amber-400 font-mono text-[10px]">
                  {draftLecturesCount} Draft
                </span>
              )}
              <span className="text-stone-400 dark:text-stone-500 font-mono text-[11px]">
                • {lecturesWithVideoCount} with video
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {selectedLectureIds.size > 0 ? (
                <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-lg">
                  <span className="font-bold text-amber-400 text-xs">
                    {selectedLectureIds.size} selected
                  </span>
                  {canPublishCourse && (
                    <button
                      type="button"
                      onClick={prepareBulkPublishSelected}
                      className="px-2.5 py-1 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Publish Selected</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={prepareBulkUnpublishSelected}
                    className="px-2.5 py-1 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 font-medium rounded text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Unpublish Selected</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="text-[11px] text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 px-1 py-0.5"
                  >
                    Deselect
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={selectAllLectures}
                    className="px-2.5 py-1 dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-300/60 text-stone-700 dark:text-stone-300 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Select All ({totalLecturesCount})</span>
                  </button>
                  {canPublishCourse && (
                    <button
                      type="button"
                      onClick={prepareBulkPublishCourse}
                      className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-950/70 border border-emerald-600/40 text-emerald-300 rounded-lg text-xs flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Bulk Publish Course</span>
                    </button>
                  )}
                  {canPublishCourse && (
                    <button
                      type="button"
                      onClick={prepareBulkUnpublishCourse}
                      className="px-2.5 py-1 dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-300/60 text-stone-500 dark:text-stone-400 hover:text-amber-400 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Unpublish All</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleFetchReadiness}
                    disabled={isLoadingReadiness}
                    className="px-2.5 py-1 dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-300/60 text-stone-700 dark:text-stone-300 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                    title="Audit course publication readiness"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                    <span>Readiness Audit</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Drag-and-drop Sortable Sections List */}
          <DragDropList
            items={sections}
            onReorder={canReorderSections ? handleReorderSections : () => {}}
            renderItem={(section, sectionHandleProps, sIdx) => {
              const isExpanded = expandedSections[section.id] !== false;
              const totalLectures = section.lectures?.length || 0;
              const totalSecDuration =
                section.lectures?.reduce((acc, l) => acc + (l.duration || 0), 0) || 0;
              const isSectionAllSelected =
                section.lectures?.length > 0 &&
                section.lectures.every((l) => selectedLectureIds.has(l.id));

              return (
                <div
                  key={section.id}
                  id={`admin-section-${section.id}`}
                  className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl overflow-hidden shadow-lg scroll-mt-24"
                >
                  {/* Section Header */}
                  <div className="p-4 dark:bg-[#12121a] bg-white border-b dark:border-[#272732] border-stone-200 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* Section Checkbox */}
                      <input
                        type="checkbox"
                        checked={isSectionAllSelected}
                        onChange={(e) => {
                          e.stopPropagation();
                          toggleSelectSection(section.id);
                        }}
                        className="w-4 h-4 rounded text-amber-500 dark:border-[#272732] border-stone-300 dark:bg-[#181824] bg-stone-50 cursor-pointer shrink-0"
                        title="Select/deselect all lectures in this section"
                      />

                      {/* Section Drag Handle */}
                      {canReorderSections ? (
                        <DragHandle {...sectionHandleProps} />
                      ) : (
                        <div className="w-4 shrink-0" />
                      )}

                      <button
                        type="button"
                        onClick={() => toggleSection(section.id)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1 group"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-stone-500 dark:text-stone-400 group-hover:text-stone-800 dark:text-stone-200" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-stone-500 dark:text-stone-400 group-hover:text-stone-800 dark:text-stone-200" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-amber-400 uppercase tracking-wider font-semibold">
                              Section {sIdx + 1}
                            </span>
                            <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                              {section.title}
                            </h3>
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleSectionStatus(section.id, section.status);
                              }}
                              className={`text-[9px] font-mono px-1.5 py-0.2 rounded border cursor-pointer transition-colors ${
                                section.status === "PUBLISHED"
                                  ? "bg-emerald-950/40 border-emerald-800/40 text-emerald-400 hover:bg-emerald-900/60"
                                  : "dark:bg-[#181824] bg-stone-100 dark:border-[#272732] border-stone-300 text-stone-500 dark:text-stone-400 hover:bg-zinc-700"
                              }`}
                              title="Click to toggle section status between DRAFT and PUBLISHED"
                            >
                              {section.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-stone-400 dark:text-stone-500 font-mono mt-0.5">
                            {totalLectures} lectures • {formatDuration(totalSecDuration)}
                          </div>
                        </div>
                      </button>
                    </div>

                    {/* Section Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      {canPublishCourse && (
                        <button
                          type="button"
                          onClick={() => prepareBulkPublishSection(section.id, section.title)}
                          className="px-2 py-1 text-xs font-medium text-emerald-300 bg-emerald-950/40 border border-emerald-600/30 hover:bg-emerald-950/70 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                          title="Publish section and all ready lectures"
                        >
                          <Globe className="w-3 h-3" />
                          <span className="hidden sm:inline">Publish Section</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => prepareBulkUnpublishSection(section.id, section.title)}
                        className="px-2 py-1 text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-amber-400 dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-300/60 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                        title="Revert section and all lectures to draft"
                      >
                        <EyeOff className="w-3 h-3" />
                        <span className="hidden sm:inline">Draft</span>
                      </button>

                      {canCreateLecture && (
                        <button
                          onClick={() => handleOpenAddLecture(section.id)}
                          className="px-2.5 py-1 text-xs font-medium text-amber-300 bg-amber-950/40 border border-amber-600/30 hover:bg-amber-950/70 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Add Lecture</span>
                        </button>
                      )}

                    {canBulkImportBunny && (
                      <button
                        type="button"
                        onClick={() => {
                          setBulkImportTargetSectionId(section.id);
                          setIsBulkImportModalOpen(true);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-amber-300/90 dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-300/60 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                        title="Bulk import Bunny videos into this section"
                      >
                        <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden sm:inline">+ Bulk Import</span>
                      </button>
                    )}

                    {canEditSection && (
                      <button
                        onClick={() => handleOpenEditSection(section)}
                        className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#181824] rounded-lg transition-colors cursor-pointer"
                        title="Edit Section Title"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                    )}

                    {canDeleteSection && (
                      <button
                        onClick={() => setDeleteSectionTarget(section)}
                        className="p-1.5 text-stone-400 dark:text-stone-500 hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-[#181824] rounded-lg transition-colors cursor-pointer"
                        title="Delete Section"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Section Lectures Body */}
                {isExpanded && (
                  <div className="p-3 dark:bg-[#181824] bg-stone-50/40">
                    {section.lectures.length === 0 ? (
                      <div className="text-center py-6 text-xs text-stone-400 dark:text-stone-500">
                        No lectures in this section.{" "}
                        {canCreateLecture && (
                          <button
                            onClick={() => handleOpenAddLecture(section.id)}
                            className="text-amber-400 hover:underline ml-1 cursor-pointer"
                          >
                            + Add a lecture
                          </button>
                        )}
                      </div>
                    ) : (
                      /* Drag-and-drop Sortable Lectures List */
                      <DragDropList
                        items={section.lectures}
                        onReorder={
                          canReorderLectures
                            ? (newLectures) => handleReorderLectures(section.id, newLectures)
                            : () => {}
                        }
                        renderItem={(lecture, lectureHandleProps) => (
                          <div
                            key={lecture.id}
                            className="p-3 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300 rounded-lg flex items-center justify-between gap-3 group transition-colors"
                          >
                            {/* Left: Drag handle + Checkbox + Details */}
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {canReorderLectures ? (
                                <DragHandle {...lectureHandleProps} />
                              ) : (
                                <div className="w-4 shrink-0" />
                              )}

                              <input
                                type="checkbox"
                                checked={selectedLectureIds.has(lecture.id)}
                                onChange={() => toggleSelectLecture(lecture.id)}
                                className="w-3.5 h-3.5 rounded dark:bg-[#181824] bg-stone-50 border-zinc-750 text-amber-500 focus:ring-0 focus:ring-offset-0 cursor-pointer shrink-0"
                                title="Select lecture for bulk actions"
                              />

                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-stone-800 dark:text-stone-200 truncate group-hover:text-white">
                                    {lecture.title}
                                  </span>

                                  {canPublishCourse ? (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleLectureStatus(lecture.id, lecture.status)}
                                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded border transition-colors cursor-pointer flex items-center gap-1 ${
                                        lecture.status === "PUBLISHED"
                                          ? "bg-emerald-950/40 border-emerald-800/40 text-emerald-400 hover:bg-emerald-900/50"
                                          : "dark:bg-[#181824] bg-stone-100 dark:border-[#272732] border-stone-300 text-stone-500 dark:text-stone-400 hover:bg-zinc-700 hover:text-stone-800 dark:text-stone-200"
                                      }`}
                                      title={`Click to ${lecture.status === "PUBLISHED" ? "unpublish" : "publish"} this lecture`}
                                    >
                                      {lecture.status === "PUBLISHED" ? (
                                        <CheckCircle2 className="w-2.5 h-2.5 text-emerald-400" />
                                      ) : (
                                        <EyeOff className="w-2.5 h-2.5 text-stone-500 dark:text-stone-400" />
                                      )}
                                      <span>{lecture.status}</span>
                                    </button>
                                  ) : (
                                    <span
                                      className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                                        lecture.status === "PUBLISHED"
                                          ? "bg-emerald-950/40 border-emerald-800/40 text-emerald-400"
                                          : "dark:bg-[#181824] bg-stone-100 dark:border-[#272732] border-stone-300 text-stone-500 dark:text-stone-400"
                                      }`}
                                    >
                                      {lecture.status}
                                    </span>
                                  )}

                                  <span className="text-[10px] font-mono text-stone-400 dark:text-stone-500 uppercase dark:bg-[#181824] bg-stone-50 px-1.5 py-0.2 rounded border border-zinc-850">
                                    {lecture.videoProvider}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-zinc-600" />
                                    {formatTime(lecture.duration)}
                                  </span>
                                  <span>•</span>
                                  <span className="truncate max-w-xs text-stone-500 dark:text-stone-400">
                                    {lecture.videoUrl || "No video URL"}
                                  </span>
                                </div>

                                {/* Video Source Provider Readiness Badges */}
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  {(Boolean((lecture as any).bunnyVideoId || lecture.videoProvider === "bunny" || (lecture.videoUrl && (lecture.videoUrl.includes("mediadelivery.net") || lecture.videoUrl.includes("b-cdn.net"))))) ? (
                                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-violet-950/60 border border-violet-800/40 text-violet-300">
                                      Bunny: Ready
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 text-stone-400 dark:text-stone-500">
                                      Bunny: None
                                    </span>
                                  )}

                                  {(!Boolean((lecture as any).bunnyVideoId || lecture.videoProvider === "bunny" || (lecture.videoUrl && (lecture.videoUrl.includes("mediadelivery.net") || lecture.videoUrl.includes("b-cdn.net"))))) && (
                                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-rose-950/70 border border-rose-800/60 text-rose-300 flex items-center gap-1">
                                      <AlertCircle className="w-2.5 h-2.5" />
                                      <span>Awaiting Bunny Ingest</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right: Actions */}
                            <div className="flex items-center gap-1.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                              {canManageResources ? (
                                <button
                                  onClick={() => handleOpenAttachments(lecture)}
                                  className={`p-1.5 rounded transition-colors flex items-center gap-1 cursor-pointer ${
                                    (lecture.attachments?.length || 0) > 0
                                      ? "text-violet-400 hover:text-violet-300 bg-violet-950/40 border border-violet-800/40"
                                      : "text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:text-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100"
                                  }`}
                                  title={`Manage Attachments (${lecture.attachments?.length || 0})`}
                                >
                                  <Paperclip className="w-3.5 h-3.5" />
                                  {(lecture.attachments?.length || 0) > 0 && (
                                    <span className="text-[10px] font-mono font-semibold">
                                      {lecture.attachments?.length}
                                    </span>
                                  )}
                                </button>
                              ) : (
                                <div
                                  className="p-1.5 text-zinc-600 rounded cursor-not-allowed opacity-40"
                                  title="Resource management restricted (content.curriculum.attachments.upload / delete required)"
                                >
                                  <Paperclip className="w-3.5 h-3.5" />
                                </div>
                              )}

                              {canEditLecture && (
                                <button
                                  onClick={() => handleOpenEditLecture(lecture)}
                                  className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:text-stone-100 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                  title="Edit Lecture"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Manage Captions & Subtitles */}
                              {(Boolean((lecture as any).bunnyVideoId || lecture.videoProvider === "bunny" || (lecture.videoUrl && (lecture.videoUrl.includes("mediadelivery.net") || lecture.videoUrl.includes("b-cdn.net"))))) && (
                                <button
                                  type="button"
                                  onClick={() => setSubtitleModalLecture(lecture)}
                                  className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-amber-300 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                  title="Manage Video Captions & Subtitles"
                                >
                                  <Languages className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canMoveLecture && (
                                <button
                                  onClick={() => {
                                    setMoveLectureTarget(lecture);
                                    setDestinationSectionId(section.id);
                                  }}
                                  className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-amber-300 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                  title="Move to another section"
                                >
                                  <MoveRight className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canCreateLecture && (
                                <button
                                  onClick={() => handleDuplicateLecture(lecture)}
                                  className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-violet-300 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                  title="Duplicate Lecture"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canDeleteLecture && (
                                <button
                                  onClick={() => setDeleteLectureTarget(lecture)}
                                  className="p-1.5 text-stone-400 dark:text-stone-500 hover:text-rose-400 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors cursor-pointer"
                                  title="Delete Lecture"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          }}
        />
        </div>
      )}

      {/* Add / Edit Section Modal */}
      <Modal
        isOpen={isSectionModalOpen}
        onClose={() => setIsSectionModalOpen(false)}
        title={editingSection ? "Edit Section" : "Add Section"}
        description="Organize your course into logical sections."
      >
        <form onSubmit={handleSaveSection} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Section Title *
            </label>
            <input
              type="text"
              required
              value={sectionTitle}
              onChange={(e) => setSectionTitle(e.target.value)}
              placeholder="e.g. Setting up a Hacking Lab"
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Description (Optional)
            </label>
            <textarea
              rows={2}
              value={sectionDescription}
              onChange={(e) => setSectionDescription(e.target.value)}
              placeholder="Brief section scope..."
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Status
            </label>
            <div className="flex items-center gap-4 pt-1">
              {(["PUBLISHED", "DRAFT"] as const).map((st) => (
                <label key={st} className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="radio"
                    name="sectionStatus"
                    checked={sectionStatus === st}
                    onChange={() => setSectionStatus(st)}
                    className="accent-amber-500"
                  />
                  <span className="text-stone-700 dark:text-stone-300">{st}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t dark:border-[#272732] border-stone-200">
            <button
              type="button"
              onClick={() => setIsSectionModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-[#181824] rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg"
            >
              Save Section
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Lecture Modal */}
      <Modal
        isOpen={isLectureModalOpen}
        onClose={() => setIsLectureModalOpen(false)}
        title={editingLecture ? "Edit Lecture" : "Add Lecture"}
        description="Add lecture title, video provider, and streaming link."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveLecture} className="space-y-4">
          {/* Video & Caption Status Overview Panel */}
          <div className="p-3.5 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-stone-500 dark:text-stone-400 font-mono uppercase text-[10px] tracking-wider">Video Status</span>
              <div className="flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${
                  bunnyUploadState === "uploading"
                    ? "bg-violet-400 animate-ping"
                    : bunnyUploadState === "paused"
                    ? "bg-amber-400"
                    : bunnyUploadState === "transfer_complete"
                    ? "bg-blue-400 animate-pulse"
                    : bunnyUploadState === "processing"
                    ? "bg-amber-400 animate-pulse"
                    : bunnyUploadState === "ready" || lectureUrl
                    ? "bg-emerald-400"
                    : bunnyUploadState === "failed"
                    ? "bg-rose-500"
                    : "bg-zinc-600"
                }`} />
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {bunnyUploadState === "uploading"
                    ? `Uploading TUS (${bunnyUploadProgress || 0}%)`
                    : bunnyUploadState === "paused"
                    ? `Upload Paused (${bunnyUploadProgress || 0}%)`
                    : bunnyUploadState === "transfer_complete"
                    ? "Transfer Complete"
                    : bunnyUploadState === "processing"
                    ? "Bunny Transcoding / Processing..."
                    : bunnyUploadState === "ready" || lectureUrl
                    ? "Ready ✓"
                    : bunnyUploadState === "failed"
                    ? "Upload Failed"
                    : "No Video Attached"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t dark:border-[#272732] border-stone-200 text-[11px]">
              <div>
                <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase font-mono">Provider</span>
                <span className="font-medium text-stone-700 dark:text-stone-300 capitalize">{lectureProvider.replace("-", " ")}</span>
              </div>
              <div>
                <span className="text-stone-400 dark:text-stone-500 block text-[10px] uppercase font-mono">Captions / Subtitles</span>
                <span className="font-medium text-stone-700 dark:text-stone-300">
                  {editingLecture?.attachments?.some(
                    (a) =>
                      (a.fileType || "").toLowerCase() === "vtt" ||
                      (a.fileType || "").toLowerCase() === "srt" ||
                      a.title.endsWith(".vtt") ||
                      a.title.endsWith(".srt")
                  )
                    ? "WebVTT Track Attached"
                    : "None Attached (Add in Materials)"}
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Lecture Title *
            </label>
            <input
              type="text"
              required
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              placeholder="e.g. Installing Kali Linux as a VM on Windows"
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Video Provider *
              </label>
              <select
                value={lectureProvider}
                onChange={(e) => setLectureProvider(e.target.value as VideoProvider)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
              >
                <option value="bunny">Bunny Stream CDN (Primary)</option>
                <option value="direct">Direct MP4 / CDN URL</option>
                <option value="r2">Cloudflare R2</option>
                <option value="youtube">YouTube (Unlisted)</option>
                <option value="vimeo">Vimeo (Private)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Duration (mm:ss or seconds)
              </label>
              <input
                type="text"
                value={lectureDurationStr}
                onChange={(e) => setLectureDurationStr(e.target.value)}
                placeholder="e.g. 09:16 or 556"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
              />
            </div>
          </div>

          {/* Provider-Specific Video Attachment Area */}
          {lectureProvider === "bunny" ? (
            <div className="space-y-3">
              {!isBunnyConfigured ? (
                <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-800/40 space-y-2">
                  <div className="flex items-center gap-2 text-amber-400 font-semibold text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Bunny Stream is not configured</span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                    To enable direct video uploads and automated HLS streaming, set{" "}
                    <code className="text-amber-300 font-mono">BUNNY_STREAM_LIBRARY_ID</code> and{" "}
                    <code className="text-amber-300 font-mono">BUNNY_STREAM_API_KEY</code> in your environment variables.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Attached Video Card if video is attached */}
                  {lectureBunnyVideoId ? (
                    <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-50 border border-emerald-500/40 space-y-3 shadow-sm">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                          <span className="font-semibold text-emerald-300 uppercase tracking-wide text-[11px]">
                            Bunny Video Attached
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400 dark:bg-[#12121a] bg-stone-50 px-2 py-0.5 rounded border dark:border-[#272732] border-stone-200">
                          GUID: {lectureBunnyVideoId}
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between pt-1">
                        <div className="flex items-center gap-3">
                          {lectureThumbnailUrl ? (
                            <img
                              src={lectureThumbnailUrl}
                              alt="Thumbnail"
                              className="w-20 h-12 object-cover rounded-lg border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-stone-50 shrink-0"
                            />
                          ) : (
                            <div className="w-20 h-12 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 flex items-center justify-center text-zinc-600 shrink-0">
                              <Film className="w-5 h-5" />
                            </div>
                          )}
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 line-clamp-1">
                              {lectureTitle || "Attached Video Asset"}
                            </p>
                            <p className="text-[10px] text-stone-500 dark:text-stone-400 font-mono">
                              /api/video/{lectureBunnyVideoId}
                              {lectureDurationStr && ` • ${lectureDurationStr}`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                          {/* Preview Video Action */}
                          <button
                            type="button"
                            onClick={() => handleOpenStaffPreview(lectureBunnyVideoId)}
                            className="px-2.5 py-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-800 dark:text-stone-200 text-xs font-semibold flex items-center gap-1.5 border dark:border-[#272732] border-stone-200 transition-colors"
                            title="Preview attached video"
                          >
                            <Play className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                            <span>Preview</span>
                          </button>

                          {/* Replace Video Action */}
                          <button
                            type="button"
                            disabled={!canReplaceBunny}
                            onClick={() => setIsBunnyPickerOpen(true)}
                            className="px-2.5 py-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed text-stone-800 dark:text-stone-200 text-xs font-semibold flex items-center gap-1.5 border dark:border-[#272732] border-stone-200 transition-colors"
                            title={
                              canReplaceBunny
                                ? "Replace with another library video"
                                : "Permission required: content.curriculum.video.replace"
                            }
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                            <span>Replace</span>
                          </button>

                          {/* Unlink Video Action */}
                          <button
                            type="button"
                            disabled={!canReplaceBunny}
                            onClick={handleUnlinkBunnyVideo}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 disabled:opacity-40 disabled:cursor-not-allowed text-rose-300 text-xs font-semibold flex items-center gap-1.5 border border-rose-800/40 transition-colors"
                            title={
                              canReplaceBunny
                                ? "Unlink video from this lecture"
                                : "Permission required: content.curriculum.video.replace"
                            }
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>Unlink</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Primary Action when NO video attached: Browse Library */
                    <div className="flex items-center justify-between p-4 rounded-xl bg-gradient-to-r from-amber-500/10 via-zinc-900 to-zinc-900 border border-amber-500/30">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-stone-100">
                          <Film className="w-4 h-4 text-amber-400" />
                          <span>Bunny Stream Video Library</span>
                        </div>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400">
                          Browse videos in your Bunny Stream library, preview, and attach with one click.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!canBrowseBunny}
                        onClick={() => setIsBunnyPickerOpen(true)}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 shrink-0 shadow-sm"
                        title={
                          canBrowseBunny
                            ? "Browse Bunny Stream library"
                            : "Permission required: content.curriculum.video.browse"
                        }
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>Browse Library</span>
                      </button>
                    </div>
                  )}

                  {/* Upload State Cards */}
                  {bunnyUploadState === "uploading" || bunnyUploadState === "paused" ? (
                    <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-50 border border-violet-500/40 space-y-3">
                      <div className="flex items-center justify-between text-xs font-medium text-stone-700 dark:text-stone-300">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              "w-2 h-2 rounded-full",
                              bunnyUploadState === "uploading" ? "bg-violet-400 animate-ping" : "bg-amber-400"
                            )}
                          />
                          <span className="font-semibold text-stone-800 dark:text-stone-200">
                            {bunnyUploadState === "uploading" ? "Uploading via Resumable TUS..." : "Upload Paused"}
                          </span>
                        </div>
                        <span className="font-mono text-violet-400 font-semibold">{bunnyUploadProgress || 0}%</span>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full h-2 dark:bg-[#181824] bg-stone-100 rounded-full overflow-hidden">
                        <div
                          className={cn(
                            "h-full transition-all duration-200",
                            bunnyUploadState === "uploading" ? "bg-violet-500" : "bg-amber-500"
                          )}
                          style={{ width: `${bunnyUploadProgress || 0}%` }}
                        />
                      </div>

                      {/* Transfer Stats: File, Speed, ETA */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                        <span className="truncate max-w-[200px]" title={bunnyUploadFileName}>
                          {bunnyUploadFileName || "video.mp4"} ({formatFileSize(bunnyUploadFileSize)})
                        </span>
                        <div className="flex items-center gap-3">
                          <span>Speed: {bunnyUploadSpeed}</span>
                          <span>ETA: {bunnyUploadEta}</span>
                        </div>
                      </div>

                      {/* Pause / Resume / Cancel Controls */}
                      <div className="flex items-center justify-end gap-2 pt-1 border-t dark:border-[#272732] border-stone-200">
                        {bunnyUploadState === "uploading" ? (
                          <button
                            type="button"
                            onClick={handlePauseBunnyUpload}
                            className="px-2.5 py-1 rounded-md dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 text-xs font-medium flex items-center gap-1 border dark:border-[#272732] border-stone-200 transition-colors"
                          >
                            <Pause className="w-3 h-3 text-amber-400" />
                            <span>Pause</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={handleResumeBunnyUpload}
                            className="px-2.5 py-1 rounded-md dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 text-xs font-medium flex items-center gap-1 border dark:border-[#272732] border-stone-200 transition-colors"
                          >
                            <Play className="w-3 h-3 text-emerald-400" />
                            <span>Resume</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleCancelBunnyUpload}
                          className="px-2.5 py-1 rounded-md bg-rose-950/30 hover:bg-rose-900/50 text-rose-300 text-xs font-medium flex items-center gap-1 border border-rose-800/40 transition-colors"
                        >
                          <X className="w-3 h-3" />
                          <span>Cancel Upload</span>
                        </button>
                      </div>

                      <p className="text-[10px] text-stone-400 dark:text-stone-500 font-mono text-center">
                        Chunked 5 MB resumable transfer direct to Bunny Stream edge with presigned SHA-256 token
                      </p>
                    </div>
                  ) : bunnyUploadState === "transfer_complete" ? (
                    <div className="p-4 rounded-xl bg-blue-950/20 border border-blue-500/40 flex items-center justify-center gap-2 text-xs text-blue-300 font-medium">
                      <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
                      <span>Video bytes transferred to Bunny Stream! Finalizing file ingest...</span>
                    </div>
                  ) : bunnyUploadState === "processing" ? (
                    <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/40 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                        <Clock className="w-4 h-4 text-amber-400 animate-pulse shrink-0" />
                        <span>Bunny Stream is transcoding and optimizing video into multi-bitrate HLS/DASH...</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 dark:bg-[#181824] bg-stone-100 p-2.5 rounded-lg border border-amber-500/20">
                        <span>
                          <strong>Continue in Background:</strong> You can save this lecture now. Bunny will finish encoding automatically.
                        </span>
                        {lectureBunnyVideoId && (
                          <button
                            type="button"
                            onClick={() => handleOpenStaffPreview(lectureBunnyVideoId)}
                            className="ml-2 px-2 py-1 rounded dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 text-xs font-medium shrink-0 border dark:border-[#272732] border-stone-200"
                          >
                            Check Preview
                          </button>
                        )}
                      </div>
                    </div>
                  ) : bunnyUploadState === "failed" ? (
                    <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/40 space-y-2">
                      <div className="flex items-center justify-between text-xs font-medium text-rose-300">
                        <div className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span>Upload Failed</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBunnyUploadState("idle")}
                          className="text-[11px] text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 underline"
                        >
                          Dismiss
                        </button>
                      </div>
                      <p className="text-[11px] text-rose-400/90 font-mono">
                        {bunnyUploadError || "An error occurred during video upload."}
                      </p>
                    </div>
                  ) : !lectureBunnyVideoId ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase">
                        <span>Or Upload New Video File</span>
                        {!canUploadBunny && (
                          <span className="text-[10px] text-rose-400 font-normal lowercase">
                            (upload capability restricted)
                          </span>
                        )}
                      </div>
                      <div
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (!canUploadBunny) {
                            error("Access denied. You lack permission: content.curriculum.video.upload.");
                            return;
                          }
                          if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                            handleBunnyFileUpload(e.dataTransfer.files[0]);
                          }
                        }}
                        className={cn(
                          "p-5 border-2 border-dashed rounded-xl dark:bg-[#181824] bg-stone-100 text-center space-y-2 transition-colors",
                          canUploadBunny
                            ? "dark:border-[#272732] border-stone-300 hover:border-violet-500/80 cursor-pointer"
                            : "dark:border-[#272732] border-stone-200 opacity-60 cursor-not-allowed"
                        )}
                        onClick={() => {
                          if (!canUploadBunny) {
                            error("Access denied. You lack permission: content.curriculum.video.upload.");
                            return;
                          }
                          const fileInput = document.getElementById("bunny-file-input") as HTMLInputElement;
                          if (fileInput) fileInput.click();
                        }}
                      >
                        <Upload className="w-6 h-6 text-stone-400 dark:text-stone-500 mx-auto" />
                        <p className="text-xs font-medium text-stone-800 dark:text-stone-200">
                          Drop video here or click to choose
                        </p>
                        <p className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">
                          Direct browser-to-Bunny resumable TUS upload • Up to 10 GB
                        </p>
                        <input
                          id="bunny-file-input"
                          type="file"
                          accept="video/*"
                          disabled={!canUploadBunny}
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              handleBunnyFileUpload(e.target.files[0]);
                            }
                          }}
                        />
                      </div>
                    </div>
                  ) : null}

                  {/* Manual Video URL or GUID (Advanced/Fallback input) */}
                  <details className="group pt-1">
                    <summary className="text-[11px] text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300 cursor-pointer select-none font-mono flex items-center gap-1">
                      <span>Advanced: Manual Video URL or GUID</span>
                    </summary>
                    <div className="pt-2">
                      <input
                        type="text"
                        value={lectureUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setLectureUrl(val);
                          const extracted = extractBunnyVideoId(val);
                          if (extracted?.videoId) {
                            setLectureBunnyVideoId(extracted.videoId);
                            if (extracted.libraryId) {
                              setLectureBunnyLibraryId(extracted.libraryId);
                            }
                          } else if (!val.trim()) {
                            setLectureBunnyVideoId(null);
                          }
                        }}
                        placeholder="https://player.mediadelivery.net/embed/123456/abcdef-guid or GUID"
                        className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
                      />
                    </div>
                  </details>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Video Stream URL *
              </label>
              <input
                type="text"
                required
                value={lectureUrl}
                onChange={(e) => setLectureUrl(e.target.value)}
                placeholder="https://your-bucket.r2.cloudflarestorage.com/video.mp4"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
              />
            </div>
          )}

          {/* Missing Video Stream Warning */}
          {!lectureUrl.trim() && (
            <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-600/40 flex items-start gap-2.5 text-xs text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                <strong>Notice:</strong> This lecture does not currently have a playable video stream configured. If published, students will see the clean &quot;Video unavailable&quot; state with a Contact Support action.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Description / Study Notes
            </label>
            <textarea
              rows={3}
              value={lectureDescription}
              onChange={(e) => setLectureDescription(e.target.value)}
              placeholder="Lecture overview, terminal commands, or resources mentioned..."
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Thumbnail URL (Optional)
              </label>
              <input
                type="url"
                value={lectureThumbnailUrl}
                onChange={(e) => setLectureThumbnailUrl(e.target.value)}
                placeholder="https://example.com/poster.jpg"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Publish Status
              </label>
              <div className="flex items-center gap-4 pt-2">
                {(["PUBLISHED", "DRAFT"] as const).map((st) => (
                  <label key={st} className="flex items-center gap-2 cursor-pointer text-xs">
                    <input
                      type="radio"
                      name="lectureStatus"
                      checked={lectureStatus === st}
                      onChange={() => setLectureStatus(st)}
                      className="accent-amber-500"
                    />
                    <span className="text-stone-700 dark:text-stone-300">{st}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Manage Attachments Link if Editing */}
          {editingLecture && (
            <div className="p-3 dark:bg-[#181824] bg-stone-50/70 border dark:border-[#272732] border-stone-200 rounded-lg flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-violet-400" />
                <span className="text-xs text-stone-700 dark:text-stone-300 font-medium">
                  Study Materials ({editingLecture.attachments?.length || 0} attached)
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleOpenAttachments(editingLecture)}
                className="px-3 py-1.5 text-xs font-semibold text-violet-300 bg-violet-950/50 border border-violet-800/50 hover:bg-violet-900/50 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <span>Manage Attachments</span>
              </button>
            </div>
          )}

          {/* Manage Subtitles & Captions Link if Editing */}
          {editingLecture && (Boolean(editingLecture.bunnyVideoId || editingLecture.videoProvider === "bunny" || lectureBunnyVideoId)) && (
            <div className="p-3 dark:bg-[#181824] bg-stone-50/70 border dark:border-[#272732] border-stone-200 rounded-lg flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-amber-400" />
                <span className="text-xs text-stone-700 dark:text-stone-300 font-medium">
                  Video Captions & Subtitles
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubtitleModalLecture({
                  ...editingLecture,
                  bunnyVideoId: lectureBunnyVideoId || editingLecture.bunnyVideoId,
                })}
                className="px-3 py-1.5 text-xs font-semibold text-amber-300 bg-amber-950/50 border border-amber-800/50 hover:bg-amber-900/50 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <span>Manage Subtitles</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t dark:border-[#272732] border-stone-200">
            <button
              type="button"
              onClick={() => setIsLectureModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-[#181824] rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingLecture}
              className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg flex items-center gap-2"
            >
              {isSavingLecture ? "Saving..." : "Save Lecture"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Move Lecture to Another Section Modal */}
      <Modal
        isOpen={Boolean(moveLectureTarget)}
        onClose={() => setMoveLectureTarget(null)}
        title="Move Lecture to Section"
        description={`Move "${moveLectureTarget?.title}" to another section.`}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
              Destination Section
            </label>
            <select
              value={destinationSectionId}
              onChange={(e) => setDestinationSectionId(e.target.value)}
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500"
            >
              {sections.map((s, idx) => (
                <option key={s.id} value={s.id}>
                  Section {idx + 1}: {s.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t dark:border-[#272732] border-stone-200">
            <button
              onClick={() => setMoveLectureTarget(null)}
              className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-[#181824] rounded-lg"
            >
              Cancel
            </button>
            <button
              onClick={handleMoveLecture}
              className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg"
            >
              Move Lecture
            </button>
          </div>
        </div>
      </Modal>

      {/* Manage Lecture Attachments Modal */}
      <Modal
        isOpen={Boolean(attachmentLecture)}
        onClose={() => setAttachmentLecture(null)}
        title="Lecture Attachments"
        description={`Manage study files and resources for "${attachmentLecture?.title}".`}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-6">
          {/* List of Existing Attachments */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase tracking-wider">
              Current Attachments ({attachmentsList.length})
            </h4>

            {isLoadingAttachments ? (
              <div className="py-6 text-center text-xs font-mono text-stone-400 dark:text-stone-500">
                Loading attachments...
              </div>
            ) : attachmentsList.length === 0 ? (
              <div className="py-6 px-4 dark:bg-[#181824]/50 bg-stone-100/50 border border-dashed dark:border-[#272732] border-stone-200 rounded-xl text-center text-xs text-stone-400 dark:text-stone-500">
                No attachments added yet. Use the form below to attach study notes, PDFs, code, or slides.
              </div>
            ) : (
              <div className="divide-y dark:divide-[#272732] divide-stone-200 border dark:border-[#272732] border-stone-200 rounded-xl dark:bg-[#181824] bg-stone-50/40 overflow-hidden max-h-48 overflow-y-auto">
                {attachmentsList.map((att) => (
                  <div
                    key={att.id}
                    className="p-3 flex items-center justify-between gap-3 dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 text-violet-400 border dark:border-[#272732] border-stone-200 shrink-0">
                        {att.fileType === "pdf" ? (
                          <FileText className="w-4 h-4 text-rose-400" />
                        ) : ["txt", "markdown", "code"].includes(att.fileType) ? (
                          <FileCode className="w-4 h-4 text-amber-400" />
                        ) : (
                          <File className="w-4 h-4 text-violet-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-stone-800 dark:text-stone-200 truncate">
                          {att.title}
                        </p>
                        <div className="flex items-center gap-2 text-[10px] text-stone-400 dark:text-stone-500 font-mono">
                          <span className="uppercase">{att.fileType}</span>
                          {att.fileSize && <span>• {att.fileSize}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`/api/attachments/${att.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors"
                        title="Preview attachment"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {canDeleteAttachment ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteAttachment(att.id)}
                          className="p-1 text-stone-400 dark:text-stone-500 hover:text-rose-400 hover:dark:bg-[#181824] hover:bg-stone-100 rounded transition-colors"
                          title="Delete attachment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="p-1 text-zinc-700 cursor-not-allowed opacity-40" title="Delete restricted">
                          <Trash2 className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add New Attachment Form */}
          <form
            onSubmit={handleCreateAttachment}
            className="p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b dark:border-[#272732] border-stone-200">
              <h4 className="text-xs font-semibold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
                Add New Attachment
              </h4>

              {/* Upload vs URL Tabs */}
              <div className="flex items-center gap-1 dark:bg-[#12121a] bg-stone-50 p-0.5 rounded-lg border dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={() => setAttachmentMode("upload")}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    attachmentMode === "upload"
                      ? "bg-violet-600 text-white font-bold"
                      : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                  }`}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setAttachmentMode("url")}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                    attachmentMode === "url"
                      ? "bg-violet-600 text-white font-bold"
                      : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                  }`}
                >
                  External / Drive URL
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Attachment Title *
              </label>
              <input
                type="text"
                required
                value={newAttachmentTitle}
                onChange={(e) => setNewAttachmentTitle(e.target.value)}
                placeholder="e.g. Chapter 16 Cheatsheet.pdf"
                className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
              />
            </div>

            {attachmentMode === "upload" ? (
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Choose File *
                </label>
                <input
                  type="file"
                  required
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setNewAttachmentFile(f);
                    if (f && !newAttachmentTitle) {
                      setNewAttachmentTitle(f.name);
                    }
                  }}
                  className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2 text-xs text-stone-500 dark:text-stone-400 file:mr-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:dark:bg-[#181824] bg-stone-100 file:text-stone-800 dark:text-stone-200 hover:file:bg-zinc-700 cursor-pointer"
                />
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                  Supports PDF, TXT, Markdown (.md), DOC, Code, ZIP, images, etc.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    File URL or Google Drive Link *
                  </label>
                  <input
                    type="text"
                    required
                    value={newAttachmentUrl}
                    onChange={(e) => setNewAttachmentUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... or direct file link"
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    File Type
                  </label>
                  <select
                    value={newAttachmentType}
                    onChange={(e) => setNewAttachmentType(e.target.value)}
                    className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                  >
                    <option value="pdf">PDF Document (.pdf)</option>
                    <option value="txt">Text File (.txt)</option>
                    <option value="markdown">Markdown (.md)</option>
                    <option value="code">Code / Script</option>
                    <option value="doc">Word Document (.docx)</option>
                    <option value="zip">ZIP / Archive</option>
                    <option value="link">Reference Link</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={isSubmittingAttachment || !canUploadAttachment}
                title={!canUploadAttachment ? "Upload restricted (content.curriculum.attachments.upload required)" : undefined}
                className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isSubmittingAttachment ? "Adding..." : "Add Attachment"}</span>
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Delete Section Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteSectionTarget)}
        onClose={() => setDeleteSectionTarget(null)}
        onConfirm={handleDeleteSection}
        title="Delete Section?"
        description={`Are you sure you want to delete "${deleteSectionTarget?.title}"?`}
        itemsList={[
          `All ${deleteSectionTarget?.lectures.length || 0} lectures in this section`,
          "All video links and student progress records in this section",
        ]}
        confirmLabel="Delete Section"
        isLoading={isDeleting}
      />

      {/* Delete Lecture Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteLectureTarget)}
        onClose={() => setDeleteLectureTarget(null)}
        onConfirm={handleDeleteLecture}
        title="Delete Lecture?"
        description={`Are you sure you want to delete "${deleteLectureTarget?.title}"?`}
        confirmLabel="Delete Lecture"
        isLoading={isDeleting}
      />

      {/* Bunny Stream Video Picker Modal */}
      <BunnyVideoPickerModal
        isOpen={isBunnyPickerOpen}
        onClose={() => setIsBunnyPickerOpen(false)}
        onSelectVideo={handleSelectBunnyVideo}
        currentVideoId={lectureBunnyVideoId}
        canLink={canLinkBunny}
        canReplace={canReplaceBunny}
      />

      {/* Bunny Stream Bulk Video Import Modal */}
      <BunnyBulkImportModal
        isOpen={isBulkImportModalOpen}
        onClose={() => {
          setIsBulkImportModalOpen(false);
          setBulkImportTargetSectionId(null);
        }}
        courses={courses}
        sections={sections.map((s) => ({
          id: s.id,
          title: s.title,
          courseId: selectedCourseId,
          sortOrder: s.sortOrder,
        }))}
        preselectedCourseId={selectedCourseId}
        preselectedSectionId={bulkImportTargetSectionId}
        canReplace={canReplaceBunny}
        onImportSuccess={(count) => {
          success(`Successfully imported ${count} lecture(s) into curriculum.`);
          if (selectedCourseId) {
            loadCurriculum(selectedCourseId, { silent: true });
          }
        }}
      />

      {/* Staff Video Preview Modal */}
      {staffPreviewModalOpen && (
        <Modal
          isOpen={staffPreviewModalOpen}
          onClose={() => setStaffPreviewModalOpen(false)}
          title={`Staff Preview: ${staffPreviewTitle}`}
          description="Secure signed embed player (session expires in 5 minutes)"
          maxWidth="max-w-4xl"
        >
          <div className="space-y-4">
            <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border dark:border-[#272732] border-stone-200 flex items-center justify-center">
              {isStaffPreviewLoading ? (
                <div className="flex flex-col items-center gap-2 text-stone-500 dark:text-stone-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
                  <span className="text-xs font-mono">Generating secure signed embed URL...</span>
                </div>
              ) : staffPreviewError ? (
                <div className="p-6 text-center space-y-2">
                  <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
                  <p className="text-xs text-rose-300">{staffPreviewError}</p>
                </div>
              ) : staffPreviewEmbedUrl ? (
                <iframe
                  src={staffPreviewEmbedUrl}
                  title={staffPreviewTitle}
                  className="w-full h-full border-0"
                  allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
                  allowFullScreen
                />
              ) : null}
            </div>
            <div className="flex items-center justify-between pt-2 border-t dark:border-[#272732] border-stone-200">
              <span className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">
                Staff Preview • Zero student enrollment or public exposure
              </span>
              <button
                type="button"
                onClick={() => setStaffPreviewModalOpen(false)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Server-Enforced Duplicate Video Assignment Warning Confirmation Dialog */}
      {duplicateConflictDialog.isOpen && (
        <Modal
          isOpen={duplicateConflictDialog.isOpen}
          onClose={() => setDuplicateConflictDialog((prev) => ({ ...prev, isOpen: false }))}
          title="Duplicate Video Assignment Warning"
          description="This Bunny Stream video is already assigned to another lecture."
          maxWidth="max-w-lg"
        >
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-600/40 space-y-2">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Video Already in Use</span>
              </div>
              <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                {duplicateConflictDialog.videoTitle && (
                  <>
                    <strong>&quot;{duplicateConflictDialog.videoTitle}&quot;</strong> is currently attached to:
                  </>
                )}
              </p>
              <ul className="list-disc list-inside text-xs text-amber-200/90 pl-1 space-y-1">
                {duplicateConflictDialog.conflicts.map((c, i) => (
                  <li key={i}>
                    Course: <strong>{c.courseTitle}</strong> → Section: {c.sectionTitle} →{" "}
                    Lecture: <strong>{c.lectureTitle}</strong>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 pt-1">
                Attaching the same video to multiple lectures is permitted, but ensure this is intentional before proceeding.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setDuplicateConflictDialog((prev) => ({ ...prev, isOpen: false }))}
                className="px-4 py-2 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-xs font-medium text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={duplicateConflictDialog.onConfirm}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Attach Video</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Lecture Subtitles & Captions Modal */}
      {subtitleModalLecture && (
        <LectureSubtitlesModal
          isOpen={Boolean(subtitleModalLecture)}
          onClose={() => setSubtitleModalLecture(null)}
          lectureId={subtitleModalLecture.id}
          lectureTitle={subtitleModalLecture.title}
          bunnyVideoId={subtitleModalLecture.bunnyVideoId}
          canManageSubtitles={canManageSubtitles}
        />
      )}

      {/* Bulk Publish / Unpublish Confirmation Modal */}
      {bulkModal?.isOpen && (
        <Modal
          isOpen={bulkModal.isOpen}
          onClose={() => !isBulkSubmitting && setBulkModal(null)}
          title={
            bulkModal.mode === "SELECTED_PUBLISH"
              ? `Publish ${selectedLectureIds.size} Selected Lecture${selectedLectureIds.size > 1 ? "s" : ""}`
              : bulkModal.mode === "SELECTED_UNPUBLISH"
              ? `Unpublish ${selectedLectureIds.size} Selected Lecture${selectedLectureIds.size > 1 ? "s" : ""}`
              : bulkModal.mode === "SECTION_PUBLISH"
              ? `Publish Section: ${bulkModal.sectionTitle || ""}`
              : bulkModal.mode === "SECTION_UNPUBLISH"
              ? `Unpublish Section: ${bulkModal.sectionTitle || ""}`
              : bulkModal.mode === "COURSE_PUBLISH"
              ? "Bulk Publish Entire Course"
              : "Bulk Unpublish Entire Course"
          }
          description="Review video readiness and confirm the status change."
        >
          <div className="space-y-4">
            {bulkModal.mode.includes("PUBLISH") && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800/40 text-emerald-400">
                  <span className="font-bold text-base block">{bulkModal.readyCount ?? selectedLectureIds.size}</span>
                  <span className="text-[10px] text-stone-500 dark:text-stone-400">Ready to Publish (Video Verified)</span>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-800/40 text-amber-400">
                  <span className="font-bold text-base block">{bulkModal.unreadyCount ?? 0}</span>
                  <span className="text-[10px] text-stone-500 dark:text-stone-400">Kept in Draft (Missing Video)</span>
                </div>
              </div>
            )}

            {bulkModal.unreadyCount && bulkModal.unreadyCount > 0 ? (
              <div className="p-3 bg-amber-950/40 border border-amber-800/40 rounded-lg space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {bulkModal.unreadyCount} lecture{bulkModal.unreadyCount > 1 ? "s" : ""} without video will be skipped (kept as Draft)
                  </span>
                </div>
                {bulkModal.unreadyTitles && bulkModal.unreadyTitles.length > 0 && (
                  <ul className="text-[11px] text-amber-200/80 list-disc list-inside space-y-0.5 max-h-32 overflow-y-auto pl-1">
                    {bulkModal.unreadyTitles.map((t, idx) => (
                      <li key={idx} className="truncate">{t}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            <p className="text-xs text-stone-700 dark:text-stone-300">
              {bulkModal.mode.includes("PUBLISH")
                ? `Ready lectures (${bulkModal.readyCount ?? selectedLectureIds.size}) will immediately become visible to enrolled students.`
                : "Lectures will be marked as DRAFT and hidden from enrolled students."}
            </p>

            <div className="flex items-center justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                disabled={isBulkSubmitting}
                onClick={() => setBulkModal(null)}
                className="px-4 py-2 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-xs font-medium text-stone-700 dark:text-stone-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBulkSubmitting}
                onClick={executeBulkAction}
                className={`px-4 py-2 font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  bulkModal.mode.includes("UNPUBLISH")
                    ? "bg-rose-600 hover:bg-rose-500 text-white"
                    : "bg-emerald-600 hover:bg-emerald-500 text-white"
                }`}
              >
                {isBulkSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : bulkModal.mode.includes("UNPUBLISH") ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isBulkSubmitting
                    ? "Processing..."
                    : bulkModal.mode.includes("UNPUBLISH")
                    ? "Confirm Unpublish"
                    : "Confirm & Publish"}
                </span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Live Course Readiness Audit Report Modal */}
      {readinessModalOpen && readinessReport && (
        <Modal
          isOpen={readinessModalOpen}
          onClose={() => setReadinessModalOpen(false)}
          title={`Readiness Report: ${readinessReport.courseTitle || "Course Audit"}`}
          description={`Status: ${readinessReport.isReadyForPublish ? "READY TO PUBLISH" : "NOT READY"} • Blockers: ${readinessReport.blockersCount ?? 0} • Warnings: ${readinessReport.warningsCount ?? 0}`}
        >
          <div className="space-y-4">
            {/* Summary counters */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center">
                <span className="text-[10px] uppercase font-mono text-stone-400 dark:text-stone-500 block">Blockers</span>
                <span className={`text-base font-semibold ${(readinessReport.blockersCount || 0) > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                  {readinessReport.blockersCount ?? 0}
                </span>
              </div>
              <div className="p-2.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center">
                <span className="text-[10px] uppercase font-mono text-stone-400 dark:text-stone-500 block">Warnings</span>
                <span className={`text-base font-semibold ${(readinessReport.warningsCount || 0) > 0 ? "text-amber-400" : "text-stone-500 dark:text-stone-400"}`}>
                  {readinessReport.warningsCount ?? 0}
                </span>
              </div>
              <div className="p-2.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center">
                <span className="text-[10px] uppercase font-mono text-stone-400 dark:text-stone-500 block">Information</span>
                <span className="text-base font-semibold text-stone-700 dark:text-stone-300">
                  {readinessReport.infosCount ?? 0}
                </span>
              </div>
            </div>

            {/* Issues list */}
            {readinessReport.issues && readinessReport.issues.length > 0 ? (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {readinessReport.issues.map((issue: any, idx: number) => (
                  <div
                    key={idx}
                    className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                      issue.severity === "BLOCKER"
                        ? "bg-rose-950/30 border-rose-800/40 text-rose-300"
                        : issue.severity === "WARNING"
                        ? "bg-amber-950/30 border-amber-800/40 text-amber-300"
                        : "dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {issue.severity === "BLOCKER" ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : issue.severity === "WARNING" ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 shrink-0" />
                      )}
                      <span>{issue.message}</span>
                    </div>
                    {issue.recommendation && (
                      <p className="text-[11px] opacity-80 pl-5">{issue.recommendation}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3 bg-emerald-950/40 border border-emerald-800/40 rounded-lg flex items-center gap-2 text-xs text-emerald-300 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>No issues detected. This course satisfies all pre-publication readiness checks.</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setReadinessModalOpen(false)}
                className="px-4 py-2 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-xs font-medium text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
              >
                Close
              </button>
              {canPublishCourse && (
                <button
                  type="button"
                  onClick={() => {
                    setReadinessModalOpen(false);
                    prepareBulkPublishCourse();
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Proceed to Publish</span>
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
