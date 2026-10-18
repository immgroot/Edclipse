import React, { useState, useEffect, useMemo } from "react";
import {
  BookOpen,
  FolderTree,
  Film,
  FileText,
  ChevronRight,
  ChevronDown,
  Layers,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Subtitles,
  Sliders,
  HardDrive,
  Link2,
  FolderInput,
  Plus,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  Move,
  Unlink,
  AlertTriangle,
  CheckSquare,
  Globe,
  EyeOff,
  ShieldAlert,
} from "lucide-react";
import {
  DesktopSession,
  CurriculumCourseItem,
  CurriculumLectureItem,
  WorkspaceVideoContext,
  HardwareInfo,
  WhisperModelItem,
} from "../types";
import {
  fetchCurriculumCourses,
  fetchCourseCurriculum,
  mutateCurriculum,
  setSectionStatus,
  setLectureStatus,
  bulkSetLectureStatus,
  bulkPublishCourse,
  bulkUnpublishCourse,
  checkCourseReadiness,
} from "../services/desktopWorkspace";
import { formatBytes, formatDuration } from "../services/tauri";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { SearchInput } from "../components/ui/SearchInput";
import { Modal } from "../components/ui/Modal";
import { CurriculumSubtitlesTab } from "../components/curriculum/CurriculumSubtitlesTab";

export type CourseTab =
  | "OVERVIEW"
  | "CURRICULUM"
  | "FILES & RESOURCES"
  | "SUBTITLES"
  | "ACCESS & PUBLISH"
  | "SETTINGS";

interface CurriculumEditorViewProps {
  session: DesktopSession | null;
  hardware?: HardwareInfo | null;
  models?: WhisperModelItem[];
  onSessionUpdate?: (updated: DesktopSession) => void;
  onNavigateStudioWithVideo?: (context: WorkspaceVideoContext) => void;
  onNavigateWorkspace?: (courseId?: string) => void;
  onNavigateImporter?: () => void;
  onNavigateVideos?: () => void;
}

interface DetailedResourceItem {
  id: string;
  associationId?: string;
  title: string;
  type: string;
  provider?: string;
  providerRef?: string;
  fileName?: string;
  fileSize?: number;
  role?: string;
  parentType?: "COURSE" | "SECTION" | "LECTURE";
  parentId?: string;
  parentTitle?: string;
}

const FALLBACK_SAMPLE_COURSES: CurriculumCourseItem[] = [
  {
    id: "course_ethical_hacking",
    title: "Learn Ethical Hacking From Scratch",
    slug: "learn-ethical-hacking-from-scratch",
    sections: [
      {
        id: "sec_01",
        title: "01 - Course Introduction",
        sortOrder: 1,
        lectures: [
          {
            id: "lec_01_01",
            title: "Teaser - Hacking Windows 11 & Accessing the Webcam",
            sortOrder: 1,
            bunnyVideoId: "9b936528-76fa-49d6-b8cb-46fe0aa4c379",
            hasVideo: true,
            associationsCount: 1,
          },
          {
            id: "lec_01_02",
            title: "Course Introduction & Overview",
            sortOrder: 2,
            bunnyVideoId: "b3394622-0941-4545-9854-e91097fa323f",
            hasVideo: true,
            associationsCount: 1,
          },
          {
            id: "lec_01_03",
            title: "What Is Hacking & Why Learn It",
            sortOrder: 3,
            bunnyVideoId: "3dfca6a5-be6c-4809-a7e8-a15d7e57c6ba",
            hasVideo: true,
            associationsCount: 1,
          },
        ],
      },
      {
        id: "sec_02",
        title: "02 - Setting up a Hacking Lab",
        sortOrder: 2,
        lectures: [
          {
            id: "lec_02_01",
            title: "Lab Overview & Required Software",
            sortOrder: 1,
            bunnyVideoId: "e44d33a1-1209-411b-871f-e8b22a6f1d22",
            hasVideo: true,
            associationsCount: 1,
          },
          {
            id: "lec_02_02",
            title: "Installing VirtualBox & Kali Linux",
            sortOrder: 2,
            bunnyVideoId: "77aa1129-b001-4478-9002-c119934fa981",
            hasVideo: true,
            associationsCount: 1,
          },
        ],
      },
    ],
  },
];

export const CurriculumEditorView: React.FC<CurriculumEditorViewProps> = ({
  session,
  hardware,
  models = [],
  onSessionUpdate,
  onNavigateStudioWithVideo,
  onNavigateWorkspace,
  onNavigateImporter,
  onNavigateVideos: _onNavigateVideos,
}) => {
  const [courses, setCourses] = useState<CurriculumCourseItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CourseTab>("OVERVIEW");

  // Detailed Course data
  const [detailedCourse, setDetailedCourse] = useState<any | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState<boolean>(false);

  // Section and Lecture expansion
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});

  // Curriculum Search Filter
  const [curriculumSearch, setCurriculumSearch] = useState<string>("");

  // Modals & Action States
  // 1. Create Section
  const [isAddSectionOpen, setIsAddSectionOpen] = useState<boolean>(false);
  const [newSectionTitle, setNewSectionTitle] = useState<string>("");
  const [isCreatingSection, setIsCreatingSection] = useState<boolean>(false);

  // 2. Rename Section
  const [renamingSection, setRenamingSection] = useState<{ id: string; title: string } | null>(null);
  const [renamingSectionTitle, setRenamingSectionTitle] = useState<string>("");
  const [isRenamingSection, setIsRenamingSection] = useState<boolean>(false);

  // 3. Delete Section
  const [deletingSection, setDeletingSection] = useState<{ id: string; title: string } | null>(null);
  const [isDeletingSection, setIsDeletingSection] = useState<boolean>(false);

  // 4. Create Lecture
  const [addLectureSectionId, setAddLectureSectionId] = useState<string | null>(null);
  const [newLectureTitle, setNewLectureTitle] = useState<string>("");
  const [newLectureBunnyId, setNewLectureBunnyId] = useState<string>("");
  const [isCreatingLecture, setIsCreatingLecture] = useState<boolean>(false);

  // 5. Rename Lecture
  const [renamingLecture, setRenamingLecture] = useState<{ id: string; title: string } | null>(null);
  const [renamingLectureTitle, setRenamingLectureTitle] = useState<string>("");
  const [isRenamingLecture, setIsRenamingLecture] = useState<boolean>(false);

  // 6. Delete Lecture
  const [deletingLecture, setDeletingLecture] = useState<{ id: string; title: string } | null>(null);
  const [isDeletingLecture, setIsDeletingLecture] = useState<boolean>(false);

  // 7. Move Lecture
  const [movingLecture, setMovingLecture] = useState<CurriculumLectureItem | null>(null);
  const [movingTargetSectionId, setMovingTargetSectionId] = useState<string>("");
  const [isMovingLecture, setIsMovingLecture] = useState<boolean>(false);

  // 8. Link / Unlink Video
  const [linkingLecture, setLinkingLecture] = useState<CurriculumLectureItem | null>(null);
  const [linkingBunnyId, setLinkingBunnyId] = useState<string>("");
  const [isLinking, setIsLinking] = useState<boolean>(false);

  // 9. Move Resource
  const [movingResource, setMovingResource] = useState<DetailedResourceItem | null>(null);
  const [resourceTargetType, setResourceTargetType] = useState<"COURSE" | "SECTION" | "LECTURE">("COURSE");
  const [resourceTargetId, setResourceTargetId] = useState<string>("");
  const [isMovingResource, setIsMovingResource] = useState<boolean>(false);

  // 10. Settings Edit
  const [editTitle, setEditTitle] = useState<string>("");
  const [editDescription, setEditDescription] = useState<string>("");
  const [isSavingSettings, setIsSavingSettings] = useState<boolean>(false);

  // 11. Status Toggle
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  // 12. Multi-lecture Selection & Bulk Publishing State (Phase 1)
  const [selectedLectureIds, setSelectedLectureIds] = useState<Set<string>>(new Set());
  const [isBulkProcessing, setIsBulkProcessing] = useState<boolean>(false);
  const [bulkConfirmModal, setBulkConfirmModal] = useState<{
    isOpen: boolean;
    mode: "SELECTED_PUBLISH" | "SELECTED_UNPUBLISH" | "SECTION_PUBLISH" | "SECTION_UNPUBLISH" | "COURSE_PUBLISH" | "COURSE_UNPUBLISH";
    sectionId?: string;
    sectionTitle?: string;
    readyCount?: number;
    unreadyCount?: number;
    unreadyTitles?: string[];
  } | null>(null);

  // 13. Preflight Readiness Report State
  const [readinessReport, setReadinessReport] = useState<any | null>(null);
  const [isLoadingReadiness, setIsLoadingReadiness] = useState<boolean>(false);

  // Load courses
  const loadCourses = async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (session && !session.isSimulated) {
        const res = await fetchCurriculumCourses(session);
        if (res && res.courses && res.courses.length > 0) {
          setCourses(res.courses);
          return;
        }
      }
      setCourses(FALLBACK_SAMPLE_COURSES);
    } catch (_err: any) {
      setCourses(FALLBACK_SAMPLE_COURSES);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
  }, [session]);

  // Load detailed course data when selectedCourseId changes
  const loadCourseDetails = async (courseId: string) => {
    setIsLoadingDetails(true);
    try {
      if (session && !session.isSimulated) {
        const res = await fetchCourseCurriculum(session, courseId);
        if (res && res.course) {
          setDetailedCourse(res.course);
          setEditTitle(res.course.title || "");
          setEditDescription(res.course.description || "");
          return;
        }
      }
      const fallback =
        courses.find((c) => c.id === courseId) ||
        FALLBACK_SAMPLE_COURSES.find((c) => c.id === courseId);
      if (fallback) {
        setDetailedCourse({
          ...fallback,
          description:
            "Comprehensive ethical hacking course covering practical network, web, and client-side penetration testing.",
          status: "DRAFT",
          resources: [
            {
              id: "res_01",
              title: "Network_Security_Checklist.pdf",
              type: "PDF",
              fileSize: 4200000,
              parentType: "COURSE",
              parentTitle: fallback.title,
            },
            {
              id: "res_02",
              title: "VirtualBox_Kali_Setup_Guide.pdf",
              type: "PDF",
              fileSize: 2800000,
              parentType: "LECTURE",
              parentId: "lec_02_02",
              parentTitle: "02 - Setting up a Hacking Lab / Installing VirtualBox & Kali Linux",
            },
          ],
        });
        setEditTitle(fallback.title);
        setEditDescription(
          "Comprehensive ethical hacking course covering practical network, web, and client-side penetration testing."
        );
      }
    } catch (_err: any) {
      // Fallback
    } finally {
      setIsLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (selectedCourseId) {
      loadCourseDetails(selectedCourseId);
    } else {
      setDetailedCourse(null);
    }
  }, [selectedCourseId]);

  const selectedCourse = useMemo<CurriculumCourseItem | null>(() => {
    const fromList = courses.find((c) => c.id === selectedCourseId) || null;
    if (!fromList) return null;
    if (detailedCourse && detailedCourse.id === selectedCourseId) {
      return {
        ...fromList,
        ...detailedCourse,
        sections: (detailedCourse.sections || fromList.sections) as CurriculumCourseItem["sections"],
      } as CurriculumCourseItem;
    }
    return fromList;
  }, [courses, selectedCourseId, detailedCourse]);

  const showNotification = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const toggleSection = (secId: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [secId]: !prev[secId],
    }));
  };

  const expandAllSections = (expand: boolean) => {
    if (!selectedCourse) return;
    const update: Record<string, boolean> = {};
    selectedCourse.sections.forEach((s) => {
      update[s.id] = expand;
    });
    setExpandedSections(update);
  };

  // =========================================================================
  // MUTATION HANDLERS
  // =========================================================================

  // 1. Create Section
  const handleCreateSection = async () => {
    if (!selectedCourseId || !newSectionTitle.trim() || !session) return;
    setIsCreatingSection(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "CREATE_SECTION",
          courseId: selectedCourseId,
          title: newSectionTitle.trim(),
        });
      }
      showNotification(`Section "${newSectionTitle.trim()}" created successfully.`);
      setNewSectionTitle("");
      setIsAddSectionOpen(false);
      await loadCourses();
      await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to create section.");
    } finally {
      setIsCreatingSection(false);
    }
  };

  // 2. Rename Section
  const handleRenameSection = async () => {
    if (!renamingSection || !renamingSectionTitle.trim() || !session) return;
    setIsRenamingSection(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "RENAME_SECTION",
          sectionId: renamingSection.id,
          title: renamingSectionTitle.trim(),
        });
      }
      showNotification(`Section renamed to "${renamingSectionTitle.trim()}".`);
      setRenamingSection(null);
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to rename section.");
    } finally {
      setIsRenamingSection(false);
    }
  };

  // 3. Move Section (Reorder)
  const handleMoveSection = async (sectionId: string, direction: "UP" | "DOWN") => {
    if (!selectedCourse || !session) return;
    const currentSections = [...selectedCourse.sections];
    const index = currentSections.findIndex((s) => s.id === sectionId);
    if (index === -1) return;
    if (direction === "UP" && index === 0) return;
    if (direction === "DOWN" && index === currentSections.length - 1) return;

    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    const temp = currentSections[index];
    currentSections[index] = currentSections[targetIndex];
    currentSections[targetIndex] = temp;

    const sectionIds = currentSections.map((s) => s.id);

    // Optimistic UI update
    setCourses((prev) =>
      prev.map((c) => (c.id === selectedCourse.id ? { ...c, sections: currentSections } : c))
    );

    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "REORDER_SECTIONS",
          sectionIds,
        });
      }
      showNotification("Section order updated.");
    } catch (err: any) {
      setError(err.message || "Failed to reorder sections.");
      await loadCourses();
    }
  };

  // 4. Delete Section
  const handleDeleteSection = async () => {
    if (!deletingSection || !session) return;
    setIsDeletingSection(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "DELETE_SECTION",
          sectionId: deletingSection.id,
        });
      }
      showNotification(`Section "${deletingSection.title}" deleted.`);
      setDeletingSection(null);
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to delete section.");
    } finally {
      setIsDeletingSection(false);
    }
  };

  // 5. Create Lecture
  const handleCreateLecture = async () => {
    if (!addLectureSectionId || !newLectureTitle.trim() || !session) return;
    setIsCreatingLecture(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "CREATE_LECTURE",
          sectionId: addLectureSectionId,
          title: newLectureTitle.trim(),
          bunnyVideoId: newLectureBunnyId.trim() || undefined,
        });
      }
      showNotification(`Lecture "${newLectureTitle.trim()}" added.`);
      setNewLectureTitle("");
      setNewLectureBunnyId("");
      setAddLectureSectionId(null);
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to create lecture.");
    } finally {
      setIsCreatingLecture(false);
    }
  };

  // 6. Rename Lecture
  const handleRenameLecture = async () => {
    if (!renamingLecture || !renamingLectureTitle.trim() || !session) return;
    setIsRenamingLecture(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "RENAME_LECTURE",
          lectureId: renamingLecture.id,
          title: renamingLectureTitle.trim(),
        });
      }
      showNotification(`Lecture renamed to "${renamingLectureTitle.trim()}".`);
      setRenamingLecture(null);
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to rename lecture.");
    } finally {
      setIsRenamingLecture(false);
    }
  };

  // 7. Move Lecture within section (Reorder)
  const handleMoveLectureOrder = async (sectionId: string, lectureId: string, direction: "UP" | "DOWN") => {
    if (!selectedCourse || !session) return;
    const section = selectedCourse.sections.find((s) => s.id === sectionId);
    if (!section) return;

    const currentLectures = [...section.lectures];
    const index = currentLectures.findIndex((l) => l.id === lectureId);
    if (index === -1) return;
    if (direction === "UP" && index === 0) return;
    if (direction === "DOWN" && index === currentLectures.length - 1) return;

    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    const temp = currentLectures[index];
    currentLectures[index] = currentLectures[targetIndex];
    currentLectures[targetIndex] = temp;

    const lectureIds = currentLectures.map((l) => l.id);

    // Optimistic UI update
    setCourses((prev) =>
      prev.map((c) =>
        c.id === selectedCourse.id
          ? {
              ...c,
              sections: c.sections.map((s) => (s.id === sectionId ? { ...s, lectures: currentLectures } : s)),
            }
          : c
      )
    );

    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "REORDER_LECTURES",
          lectureIds,
        });
      }
      showNotification("Lecture order updated.");
    } catch (err: any) {
      setError(err.message || "Failed to reorder lectures.");
      await loadCourses();
    }
  };

  // 8. Move Lecture to Another Section
  const handleMoveLectureToSection = async () => {
    if (!movingLecture || !movingTargetSectionId || !session) return;
    setIsMovingLecture(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "MOVE_LECTURE",
          lectureId: movingLecture.id,
          targetSectionId: movingTargetSectionId,
        });
      }
      showNotification(`Lecture "${movingLecture.title}" moved to target section.`);
      setMovingLecture(null);
      setMovingTargetSectionId("");
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to move lecture.");
    } finally {
      setIsMovingLecture(false);
    }
  };

  // 9. Delete Lecture
  const handleDeleteLecture = async () => {
    if (!deletingLecture || !session) return;
    setIsDeletingLecture(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "DELETE_LECTURE",
          lectureId: deletingLecture.id,
        });
      }
      showNotification(`Lecture "${deletingLecture.title}" deleted.`);
      setDeletingLecture(null);
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to delete lecture.");
    } finally {
      setIsDeletingLecture(false);
    }
  };

  // 10. Link Video
  const handleSaveVideoLink = async () => {
    if (!linkingLecture || !session) return;
    setIsLinking(true);
    setError(null);
    try {
      const vid = linkingBunnyId.trim();
      if (!session.isSimulated) {
        if (vid) {
          await mutateCurriculum(session, {
            action: "LINK_VIDEO",
            lectureId: linkingLecture.id,
            bunnyVideoId: vid,
          });
        } else {
          await mutateCurriculum(session, {
            action: "UNLINK_VIDEO",
            lectureId: linkingLecture.id,
          });
        }
      }

      showNotification(vid ? `Video linked to "${linkingLecture.title}".` : `Video unlinked.`);
      setLinkingLecture(null);
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to update video link.");
    } finally {
      setIsLinking(false);
    }
  };

  // 11. Unlink Video
  const handleUnlinkVideo = async (lectureId: string) => {
    if (!session) return;
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "UNLINK_VIDEO",
          lectureId,
        });
      }
      showNotification("Video unlinked from lecture.");
      await loadCourses();
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to unlink video.");
    }
  };

  // 12. Move Resource
  const handleMoveResource = async () => {
    if (!movingResource || !session) return;
    setIsMovingResource(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "MOVE_RESOURCE",
          assetId: movingResource.id,
          targetType: resourceTargetType,
          targetId: resourceTargetType === "COURSE" ? undefined : resourceTargetId,
        });
      }
      showNotification(`Resource reassigned to ${resourceTargetType}.`);
      setMovingResource(null);
      if (selectedCourseId) await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to reassign resource.");
    } finally {
      setIsMovingResource(false);
    }
  };

  // 13. Save Course Metadata (Settings)
  const handleSaveSettings = async () => {
    if (!selectedCourseId || !editTitle.trim() || !session) return;
    setIsSavingSettings(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "RENAME_COURSE",
          courseId: selectedCourseId,
          title: editTitle.trim(),
          description: editDescription.trim(),
        });
      }
      showNotification("Course settings updated successfully.");
      await loadCourses();
      await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to save course settings.");
    } finally {
      setIsSavingSettings(false);
    }
  };

  // 14. Update Status (Publish / Draft)
  const handleToggleCourseStatus = async (targetStatus: "DRAFT" | "PUBLISHED") => {
    if (!selectedCourseId || !session) return;
    setIsUpdatingStatus(true);
    setError(null);
    try {
      if (!session.isSimulated) {
        await mutateCurriculum(session, {
          action: "SET_COURSE_STATUS",
          courseId: selectedCourseId,
          status: targetStatus,
        });
      }
      showNotification(`Course status changed to ${targetStatus}.`);
      await loadCourses();
      await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Failed to change course status.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // 15. Selection Handlers (Multi-Lecture Selection)
  const toggleSelectLecture = (id: string) => {
    setSelectedLectureIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectSection = (sectionId: string) => {
    const section = selectedCourse?.sections.find((s) => s.id === sectionId);
    if (!section) return;
    const allSectionIds = section.lectures.map((l) => l.id);
    const allSelected = allSectionIds.every((id) => selectedLectureIds.has(id));

    setSelectedLectureIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        allSectionIds.forEach((id) => next.delete(id));
      } else {
        allSectionIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const selectAllLectures = () => {
    if (!selectedCourse) return;
    const allIds = selectedCourse.sections.flatMap((s) => s.lectures.map((l) => l.id));
    setSelectedLectureIds(new Set(allIds));
  };

  const clearSelection = () => {
    setSelectedLectureIds(new Set());
  };

  // 16. Lecture & Section Status Toggles with Video Pre-flight Guard
  const handleToggleLectureStatus = async (lectureId: string, currentStatus?: string) => {
    if (!session) return;
    const isCurrentlyPublished = currentStatus === "PUBLISHED";
    const nextStatus = isCurrentlyPublished ? "DRAFT" : "PUBLISHED";

    if (nextStatus === "PUBLISHED") {
      const lecture = selectedCourse?.sections.flatMap((s) => s.lectures).find((l) => l.id === lectureId);
      if (lecture && !lecture.hasVideo && !lecture.bunnyVideoId) {
        setError(`Cannot publish "${lecture.title}": No video source assigned.`);
        return;
      }
    }

    try {
      if (!session.isSimulated) {
        await setLectureStatus(session, { lectureId, status: nextStatus });
      }
      setCourses((prev) =>
        prev.map((c) =>
          c.id === selectedCourseId
            ? {
                ...c,
                sections: c.sections.map((s) => ({
                  ...s,
                  lectures: s.lectures.map((l) => (l.id === lectureId ? { ...l, status: nextStatus } : l)),
                })),
              }
            : c
        )
      );
      if (detailedCourse) {
        setDetailedCourse((prev: any) => ({
          ...prev,
          sections: prev.sections.map((s: any) => ({
            ...s,
            lectures: s.lectures.map((l: any) => (l.id === lectureId ? { ...l, status: nextStatus } : l)),
          })),
        }));
      }
      showNotification(`Lecture status updated to ${nextStatus}.`);
    } catch (err: any) {
      setError(err.message || "Failed to update lecture status.");
    }
  };

  const handleToggleSectionStatus = async (sectionId: string, currentStatus?: string) => {
    if (!session) return;
    const isCurrentlyPublished = currentStatus === "PUBLISHED";
    const nextStatus = isCurrentlyPublished ? "DRAFT" : "PUBLISHED";

    try {
      if (!session.isSimulated) {
        await setSectionStatus(session, { sectionId, status: nextStatus });
      }
      setCourses((prev) =>
        prev.map((c) =>
          c.id === selectedCourseId
            ? {
                ...c,
                sections: c.sections.map((s) => (s.id === sectionId ? { ...s, status: nextStatus } : s)),
              }
            : c
        )
      );
      if (detailedCourse) {
        setDetailedCourse((prev: any) => ({
          ...prev,
          sections: prev.sections.map((s: any) => (s.id === sectionId ? { ...s, status: nextStatus } : s)),
        }));
      }
      showNotification(`Section status updated to ${nextStatus}.`);
    } catch (err: any) {
      setError(err.message || "Failed to update section status.");
    }
  };

  // 17. Bulk Operations Preparation & Execution
  const prepareBulkPublishSelected = () => {
    if (selectedLectureIds.size === 0 || !selectedCourse) return;
    const selectedLectures = selectedCourse.sections
      .flatMap((s) => s.lectures)
      .filter((l) => selectedLectureIds.has(l.id));

    const readyCount = selectedLectures.filter((l) => l.hasVideo || l.bunnyVideoId).length;
    const unreadyLectures = selectedLectures.filter((l) => !l.hasVideo && !l.bunnyVideoId);

    setBulkConfirmModal({
      isOpen: true,
      mode: "SELECTED_PUBLISH",
      readyCount,
      unreadyCount: unreadyLectures.length,
      unreadyTitles: unreadyLectures.map((l) => l.title),
    });
  };

  const prepareBulkUnpublishSelected = () => {
    if (selectedLectureIds.size === 0) return;
    setBulkConfirmModal({
      isOpen: true,
      mode: "SELECTED_UNPUBLISH",
    });
  };

  const prepareBulkPublishSection = (sectionId: string, sectionTitle: string) => {
    const section = selectedCourse?.sections.find((s) => s.id === sectionId);
    if (!section) return;
    const readyCount = section.lectures.filter((l) => l.hasVideo || l.bunnyVideoId).length;
    const unreadyLectures = section.lectures.filter((l) => !l.hasVideo && !l.bunnyVideoId);

    setBulkConfirmModal({
      isOpen: true,
      mode: "SECTION_PUBLISH",
      sectionId,
      sectionTitle,
      readyCount,
      unreadyCount: unreadyLectures.length,
      unreadyTitles: unreadyLectures.map((l) => l.title),
    });
  };

  const prepareBulkUnpublishSection = (sectionId: string, sectionTitle: string) => {
    setBulkConfirmModal({
      isOpen: true,
      mode: "SECTION_UNPUBLISH",
      sectionId,
      sectionTitle,
    });
  };

  const prepareBulkPublishCourse = () => {
    if (!selectedCourse) return;
    const allLectures = selectedCourse.sections.flatMap((s) => s.lectures);
    const readyCount = allLectures.filter((l) => l.hasVideo || l.bunnyVideoId).length;
    const unreadyLectures = allLectures.filter((l) => !l.hasVideo && !l.bunnyVideoId);

    setBulkConfirmModal({
      isOpen: true,
      mode: "COURSE_PUBLISH",
      readyCount,
      unreadyCount: unreadyLectures.length,
      unreadyTitles: unreadyLectures.map((l) => l.title),
    });
  };

  const prepareBulkUnpublishCourse = () => {
    setBulkConfirmModal({
      isOpen: true,
      mode: "COURSE_UNPUBLISH",
    });
  };

  const executeBulkAction = async () => {
    if (!bulkConfirmModal || !session || !selectedCourseId) return;
    setIsBulkProcessing(true);
    setError(null);

    try {
      const mode = bulkConfirmModal.mode;
      if (mode === "SELECTED_PUBLISH") {
        const res = await bulkSetLectureStatus(session, {
          courseId: selectedCourseId,
          lectureIds: Array.from(selectedLectureIds),
          status: "PUBLISHED",
          allowPartial: true,
        });
        showNotification(`Published ${res.updatedCount} lectures (${res.skippedCount} skipped).`);
        clearSelection();
      } else if (mode === "SELECTED_UNPUBLISH") {
        const res = await bulkSetLectureStatus(session, {
          courseId: selectedCourseId,
          lectureIds: Array.from(selectedLectureIds),
          status: "DRAFT",
        });
        showNotification(`Unpublished ${res.updatedCount} lectures.`);
        clearSelection();
      } else if (mode === "SECTION_PUBLISH") {
        const secId = bulkConfirmModal.sectionId!;
        await setSectionStatus(session, { sectionId: secId, status: "PUBLISHED" });
        const res = await bulkSetLectureStatus(session, {
          sectionId: secId,
          status: "PUBLISHED",
          allowPartial: true,
        });
        showNotification(`Section published with ${res.updatedCount} lectures (${res.skippedCount} skipped).`);
      } else if (mode === "SECTION_UNPUBLISH") {
        const secId = bulkConfirmModal.sectionId!;
        await setSectionStatus(session, { sectionId: secId, status: "DRAFT" });
        const res = await bulkSetLectureStatus(session, {
          sectionId: secId,
          status: "DRAFT",
        });
        showNotification(`Section and ${res.updatedCount} lectures reverted to draft.`);
      } else if (mode === "COURSE_PUBLISH") {
        const res = await bulkPublishCourse(session, {
          courseId: selectedCourseId,
          publishSections: true,
          publishReadyLectures: true,
          allowPartial: true,
        });
        showNotification(`Course published! (${res.sectionsUpdated} sections, ${res.lecturesPublished} lectures)`);
      } else if (mode === "COURSE_UNPUBLISH") {
        const res = await bulkUnpublishCourse(session, {
          courseId: selectedCourseId,
          unpublishSections: true,
          unpublishLectures: true,
        });
        showNotification(`Course reverted to draft (${res.sectionsUpdated} sections, ${res.lecturesUpdated} lectures).`);
      }

      setBulkConfirmModal(null);
      await loadCourses();
      await loadCourseDetails(selectedCourseId);
    } catch (err: any) {
      setError(err.message || "Bulk operation failed.");
    } finally {
      setIsBulkProcessing(false);
    }
  };

  // 18. Readiness Audit Handler
  const handleFetchReadiness = async () => {
    if (!selectedCourseId || !session) return;
    setIsLoadingReadiness(true);
    try {
      if (!session.isSimulated) {
        const res = await checkCourseReadiness(session, selectedCourseId);
        if (res && res.report) {
          setReadinessReport(res.report);
          return;
        }
      }
      setReadinessReport({
        courseId: selectedCourseId,
        courseTitle: selectedCourse?.title || "Ethical Hacking",
        isReadyForPublish: videoPercent > 0,
        blockersCount: videoPercent === 0 ? 1 : 0,
        warningsCount: videoPercent < 100 ? totalLectures - lecturesWithVideo : 0,
        infosCount: 1,
        issues: videoPercent === 0 ? [
          {
            severity: "BLOCKER",
            code: "NO_READY_LECTURES",
            message: "No lectures have videos assigned.",
            recommendation: "Assign videos to lectures before publishing.",
          }
        ] : [],
      });
    } catch (err: any) {
      setError(err.message || "Failed to audit readiness.");
    } finally {
      setIsLoadingReadiness(false);
    }
  };

  // Filtered courses
  const filteredCourses = courses.filter(
    (c) =>
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.slug.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Compute stats for selected course
  const totalSections = selectedCourse?.sections.length || 0;
  const totalLectures =
    selectedCourse?.sections.reduce((acc, s) => acc + s.lectures.length, 0) || 0;
  const lecturesWithVideo =
    selectedCourse?.sections.reduce(
      (acc, s) => acc + s.lectures.filter((l) => l.hasVideo || l.bunnyVideoId).length,
      0
    ) || 0;
  const videoPercent = totalLectures > 0 ? Math.round((lecturesWithVideo / totalLectures) * 100) : 0;
  const publishedLecturesCount =
    selectedCourse?.sections.reduce(
      (acc, s) => acc + s.lectures.filter((l) => l.status === "PUBLISHED").length,
      0
    ) || 0;
  const draftLecturesCount = totalLectures - publishedLecturesCount;
  const publishedSectionsCount =
    selectedCourse?.sections.filter((s) => s.status === "PUBLISHED").length || 0;

  // Flatten all resources for Files tab
  const allResources: DetailedResourceItem[] = [];
  if (detailedCourse) {
    if (Array.isArray(detailedCourse.resources)) {
      detailedCourse.resources.forEach((r: any) => {
        allResources.push({
          ...r,
          parentType: "COURSE",
          parentTitle: detailedCourse.title,
        });
      });
    }
    if (Array.isArray(detailedCourse.sections)) {
      detailedCourse.sections.forEach((sec: any) => {
        if (Array.isArray(sec.lectures)) {
          sec.lectures.forEach((lec: any) => {
            if (Array.isArray(lec.resources)) {
              lec.resources.forEach((lr: any) => {
                allResources.push({
                  ...lr,
                  parentType: "LECTURE",
                  parentId: lec.id,
                  parentTitle: `${sec.title} / ${lec.title}`,
                });
              });
            }
          });
        }
      });
    }
  }

  // Filter curriculum sections based on search
  const displayedSections =
    selectedCourse?.sections.filter((sec) => {
      if (!curriculumSearch.trim()) return true;
      const q = curriculumSearch.toLowerCase();
      return (
        sec.title.toLowerCase().includes(q) ||
        sec.lectures.some((l) => l.title.toLowerCase().includes(q) || l.bunnyVideoId?.toLowerCase().includes(q))
      );
    }) || [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border-subtle">
        <div className="flex items-center gap-3">
          {selectedCourseId && (
            <button
              onClick={() => setSelectedCourseId(null)}
              className="p-1.5 rounded-lg border border-border-base bg-surface-elevated hover:bg-surface text-content-secondary hover:text-content-primary transition-colors cursor-pointer"
              title="Back to All Courses"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-content-primary">
                {selectedCourse ? selectedCourse.title : "My Courses"}
              </h1>
              <Badge variant="brand" dot>
                {selectedCourse ? "Course Manager" : "All Courses"}
              </Badge>
              {selectedCourse && (
                <Badge variant={detailedCourse?.status === "PUBLISHED" ? "success" : "warning"}>
                  {detailedCourse?.status || "DRAFT"}
                </Badge>
              )}
            </div>
            <p className="text-xs text-content-secondary mt-0.5">
              {selectedCourse
                ? `Manage curriculum hierarchy, attach Bunny Stream video tracks, stage resources, and audit course readiness.`
                : "Manage all courses, curriculum trees, lectures, and linked media assets."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onNavigateImporter && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onNavigateImporter}
              leftIcon={<FolderInput className="w-4 h-4 text-brand" />}
            >
              Smart Course Importer
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await loadCourses();
              if (selectedCourseId) await loadCourseDetails(selectedCourseId);
            }}
            isLoading={isLoading || isLoadingDetails}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {successMsg && (
        <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-500 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </span>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-emerald-200">
            &times;
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-200">
            Dismiss
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 1: ALL COURSES CATALOG (when selectedCourseId is null) */}
      {/* ========================================================================= */}
      {!selectedCourseId && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div className="w-full sm:w-80">
              <SearchInput
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery("")}
                placeholder="Search courses..."
              />
            </div>
            <span className="text-xs text-content-muted font-mono">
              {filteredCourses.length} Course{filteredCourses.length === 1 ? "" : "s"} Found
            </span>
          </div>

          {isLoading ? (
            <div className="p-16 text-center text-xs text-content-muted flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-brand" />
              <span>Loading courses from Edclipse server...</span>
            </div>
          ) : filteredCourses.length === 0 ? (
            <Card className="p-12 text-center space-y-3">
              <BookOpen className="w-10 h-10 text-content-muted mx-auto" />
              <h3 className="text-sm font-bold text-content-primary">No Courses Found</h3>
              <p className="text-xs text-content-secondary max-w-md mx-auto">
                No courses match your filter or are currently created. You can use the Smart Course Importer to scan and import a Windows course folder in seconds.
              </p>
              {onNavigateImporter && (
                <div className="pt-2">
                  <Button variant="primary" size="sm" onClick={onNavigateImporter} leftIcon={<FolderInput className="w-4 h-4" />}>
                    Open Smart Course Importer
                  </Button>
                </div>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCourses.map((course) => {
                const cSections = course.sections.length;
                const cLectures = course.sections.reduce((acc, s) => acc + s.lectures.length, 0);
                const cVideos = course.sections.reduce(
                  (acc, s) => acc + s.lectures.filter((l) => l.hasVideo || l.bunnyVideoId).length,
                  0
                );
                const pct = cLectures > 0 ? Math.round((cVideos / cLectures) * 100) : 0;

                return (
                  <Card
                    key={course.id}
                    className="p-4 space-y-3 hover:border-brand/40 transition-colors flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-8 h-8 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0">
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <Badge variant={pct === 100 ? "success" : "neutral"} size="sm">
                          {pct}% Video Linked
                        </Badge>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-content-primary line-clamp-1" title={course.title}>
                          {course.title}
                        </h3>
                        <p className="text-[11px] font-mono text-content-muted truncate mt-0.5">
                          slug: {course.slug}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                        <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle">
                          <span className="text-[9px] uppercase font-mono text-content-muted block">Sections</span>
                          <span className="font-bold text-content-primary">{cSections}</span>
                        </div>
                        <div className="p-2 rounded-lg bg-surface-elevated border border-border-subtle">
                          <span className="text-[9px] uppercase font-mono text-content-muted block">Lectures</span>
                          <span className="font-bold text-content-primary">{cLectures}</span>
                        </div>
                      </div>

                      {/* Video Progress Bar */}
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[10px] text-content-muted">
                          <span>Media Coverage</span>
                          <span className="font-mono">{cVideos}/{cLectures} videos</span>
                        </div>
                        <div className="w-full bg-surface-elevated rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-brand h-1.5 rounded-full transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border-subtle flex items-center justify-between gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        className="w-full justify-center"
                        onClick={() => {
                          setSelectedCourseId(course.id);
                          setActiveTab("OVERVIEW");
                        }}
                        rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
                      >
                        Manage Course
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: COURSE VIEW WITH 6 TABS (when a course is selected) */}
      {/* ========================================================================= */}
      {selectedCourse && (
        <div className="space-y-5">
          {/* Issue 7 Status Consistency Banners */}
          {detailedCourse?.status === "PUBLISHED" && publishedLecturesCount === 0 && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 text-rose-500 mt-0.5" />
              <div className="space-y-1 flex-1">
                <p className="font-bold text-rose-600 dark:text-rose-400">
                  Inconsistent Status Notice: Course is Published, but 0 of {totalLectures} lectures are published!
                </p>
                <p className="text-[11px] leading-relaxed">
                  Students visiting this course on the website will see an empty syllabus and cannot view any videos because all lectures are currently in <strong>DRAFT</strong> status. Use <strong>"Bulk Publish Course"</strong> to publish all ready lectures with videos.
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={prepareBulkPublishCourse}
                leftIcon={<Globe className="w-3.5 h-3.5" />}
                className="shrink-0"
              >
                Bulk Publish Now
              </Button>
            </div>
          )}

          {detailedCourse?.status === "PUBLISHED" && publishedLecturesCount > 0 && draftLecturesCount > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 text-amber-500 mt-0.5" />
              <div className="space-y-0.5 flex-1">
                <p className="font-semibold text-amber-600 dark:text-amber-400">
                  Partial Publication: {publishedLecturesCount} published lectures, {draftLecturesCount} draft lectures
                </p>
                <p className="text-[11px] leading-relaxed">
                  Only the {publishedLecturesCount} published lectures are visible to students. The {draftLecturesCount} draft lectures remain hidden until published.
                </p>
              </div>
            </div>
          )}

          {detailedCourse?.status === "DRAFT" && (
            <div className="p-3 rounded-xl bg-surface-elevated border border-border-base text-content-secondary text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <EyeOff className="w-4 h-4 text-content-muted shrink-0" />
                <span>
                  Course Status: <strong>DRAFT</strong> — Course and all lectures are hidden from students.
                </span>
              </div>
              <Badge variant="neutral" size="sm">
                {publishedLecturesCount}/{totalLectures} Lectures Published
              </Badge>
            </div>
          )}

          {/* Tabs Bar */}
          <div className="flex items-center gap-1 border-b border-border-subtle overflow-x-auto pb-px">
            {(
              [
                "OVERVIEW",
                "CURRICULUM",
                "FILES & RESOURCES",
                "SUBTITLES",
                "ACCESS & PUBLISH",
                "SETTINGS",
              ] as CourseTab[]
            ).map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all border-b-2 cursor-pointer ${
                    isActive
                      ? "border-brand text-brand font-bold bg-brand/5"
                      : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated"
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === "OVERVIEW" && (
            <div className="space-y-5">
              {/* Quick Stat Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <Card variant="subtle" className="p-3.5 space-y-1">
                  <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Total Sections</span>
                  <p className="text-base font-bold text-content-primary">{totalSections}</p>
                </Card>
                <Card variant="subtle" className="p-3.5 space-y-1">
                  <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Total Lectures</span>
                  <p className="text-base font-bold text-content-primary">{totalLectures}</p>
                </Card>
                <Card variant="subtle" className="p-3.5 space-y-1">
                  <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Videos Linked</span>
                  <p className="text-base font-bold text-emerald-500">
                    {lecturesWithVideo} / {totalLectures} ({videoPercent}%)
                  </p>
                </Card>
                <Card variant="subtle" className="p-3.5 space-y-1">
                  <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Lecture Status</span>
                  <p className={`text-base font-bold ${publishedLecturesCount > 0 ? "text-emerald-500" : "text-amber-500"}`}>
                    {publishedLecturesCount} / {totalLectures} Live
                  </p>
                </Card>
                <Card variant="subtle" className="p-3.5 space-y-1">
                  <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Staged Resources</span>
                  <p className="text-base font-bold text-brand">
                    {allResources.length} Files
                  </p>
                </Card>
              </div>

              {/* Sections Breakdown Table */}
              <Card className="space-y-3 p-4">
                <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
                  <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-brand" />
                    <span>Syllabus Breakdown ({selectedCourse.sections.length} Sections)</span>
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => setActiveTab("CURRICULUM")}>
                    Open Curriculum Editor &rarr;
                  </Button>
                </div>

                <div className="divide-y divide-border-subtle text-xs">
                  {selectedCourse.sections.map((sec) => {
                    const secVideos = sec.lectures.filter((l) => l.hasVideo || l.bunnyVideoId).length;
                    return (
                      <div key={sec.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded bg-surface-elevated font-mono font-bold text-[10px] flex items-center justify-center shrink-0 border border-border-subtle">
                            {sec.sortOrder}
                          </span>
                          <span className="font-semibold text-content-primary truncate">{sec.title}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-content-muted">
                          <span>{sec.lectures.length} lectures</span>
                          <Badge variant={secVideos === sec.lectures.length && sec.lectures.length > 0 ? "success" : "neutral"} size="sm">
                            {secVideos}/{sec.lectures.length} Videos
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          )}

          {/* TAB 2: CURRICULUM (Interactive Builder) */}
          {activeTab === "CURRICULUM" && (
            <div className="space-y-4">
              {/* Action Toolbar */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-elevated p-3 rounded-xl border border-border-subtle">
                  <div className="flex items-center gap-2 flex-1">
                    <div className="w-full sm:w-64">
                      <SearchInput
                        value={curriculumSearch}
                        onChange={(e) => setCurriculumSearch(e.target.value)}
                        onClear={() => setCurriculumSearch("")}
                        placeholder="Filter section / lecture..."
                      />
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => expandAllSections(true)}>
                      Expand All
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => expandAllSections(false)}>
                      Collapse All
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setNewSectionTitle("");
                        setIsAddSectionOpen(true);
                      }}
                      leftIcon={<Plus className="w-4 h-4" />}
                    >
                      Add Section
                    </Button>
                  </div>
                </div>

                {/* Bulk Operations Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl bg-surface-elevated/80 border border-border-base text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-content-primary">
                      Curriculum Stats:
                    </span>
                    <Badge variant="success" size="sm">
                      {publishedLecturesCount} / {totalLectures} Published
                    </Badge>
                    {draftLecturesCount > 0 && (
                      <Badge variant="warning" size="sm">
                        {draftLecturesCount} Draft
                      </Badge>
                    )}
                    <span className="text-content-muted text-[11px]">
                      • {lecturesWithVideo} with video ({videoPercent}%)
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedLectureIds.size > 0 ? (
                      <div className="flex items-center gap-2 bg-brand/10 border border-brand/30 px-2.5 py-1 rounded-lg">
                        <span className="font-bold text-brand text-xs">
                          {selectedLectureIds.size} selected
                        </span>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={prepareBulkPublishSelected}
                          leftIcon={<Globe className="w-3.5 h-3.5" />}
                        >
                          Publish Selected
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={prepareBulkUnpublishSelected}
                          leftIcon={<EyeOff className="w-3.5 h-3.5" />}
                        >
                          Unpublish Selected
                        </Button>
                        <button
                          type="button"
                          onClick={clearSelection}
                          className="text-[11px] text-content-muted hover:text-content-primary px-1.5 py-0.5 rounded"
                        >
                          Deselect
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={selectAllLectures}
                          leftIcon={<CheckSquare className="w-3.5 h-3.5" />}
                        >
                          Select All ({totalLectures})
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={prepareBulkPublishCourse}
                          leftIcon={<Globe className="w-3.5 h-3.5 text-emerald-500" />}
                        >
                          Bulk Publish Course
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={prepareBulkUnpublishCourse}
                          leftIcon={<EyeOff className="w-3.5 h-3.5 text-amber-500" />}
                        >
                          Unpublish Course
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sections Tree */}
              <div className="space-y-3">
                {displayedSections.map((sec, sIdx) => {
                  const isExpanded = expandedSections[sec.id] ?? (sIdx < 3);
                  const isSectionAllSelected =
                    sec.lectures.length > 0 &&
                    sec.lectures.every((l) => selectedLectureIds.has(l.id));

                  return (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-border-base bg-surface-elevated/40 overflow-hidden transition-all"
                    >
                      {/* Section Header */}
                      <div className="p-3 flex items-center justify-between gap-3 hover:bg-surface-elevated transition-colors">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={isSectionAllSelected}
                            onChange={() => toggleSelectSection(sec.id)}
                            className="w-4 h-4 rounded text-brand border-border-base cursor-pointer shrink-0"
                            title="Select / deselect all lectures in this section"
                          />
                          <div
                            onClick={() => toggleSection(sec.id)}
                            className="flex items-center gap-2 cursor-pointer min-w-0 flex-1"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-content-muted shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-content-muted shrink-0" />
                            )}
                            <span className="w-5 h-5 rounded bg-brand/10 text-brand font-mono font-bold text-[10px] flex items-center justify-center shrink-0">
                              {sec.sortOrder}
                            </span>
                            <span className="text-xs font-bold text-content-primary truncate">
                              {sec.title}
                            </span>
                            <span className="text-[11px] text-content-muted font-mono shrink-0">
                              ({sec.lectures.length} lecture{sec.lectures.length === 1 ? "" : "s"})
                            </span>
                          </div>
                        </div>

                        {/* Section Status & Actions */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* Section Status Badge with Click to Toggle */}
                          <button
                            type="button"
                            onClick={() => handleToggleSectionStatus(sec.id, sec.status)}
                            className="cursor-pointer"
                            title="Click to toggle Section status between DRAFT and PUBLISHED"
                          >
                            <Badge
                              variant={sec.status === "PUBLISHED" ? "success" : "warning"}
                              size="sm"
                            >
                              {sec.status || "DRAFT"}
                            </Badge>
                          </button>

                          {/* Quick Publish Section Button */}
                          <button
                            type="button"
                            onClick={() => prepareBulkPublishSection(sec.id, sec.title)}
                            className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            title="Publish section and all ready lectures"
                          >
                            <Globe className="w-3 h-3" />
                            <span>Publish All</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => prepareBulkUnpublishSection(sec.id, sec.title)}
                            className="px-2 py-0.5 rounded bg-surface text-content-muted hover:text-amber-500 border border-border-subtle text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            title="Revert section and lectures to draft"
                          >
                            <EyeOff className="w-3 h-3" />
                            <span>Draft</span>
                          </button>

                          <div className="w-[1px] h-3.5 bg-border-subtle mx-0.5" />

                          <button
                            type="button"
                            onClick={() => handleMoveSection(sec.id, "UP")}
                            disabled={sIdx === 0}
                            className="p-1 rounded text-content-muted hover:text-content-primary disabled:opacity-30 cursor-pointer"
                            title="Move Section Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveSection(sec.id, "DOWN")}
                            disabled={sIdx === selectedCourse.sections.length - 1}
                            className="p-1 rounded text-content-muted hover:text-content-primary disabled:opacity-30 cursor-pointer"
                            title="Move Section Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingSection({ id: sec.id, title: sec.title });
                              setRenamingSectionTitle(sec.title);
                            }}
                            className="p-1 rounded text-content-muted hover:text-brand cursor-pointer"
                            title="Rename Section"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAddLectureSectionId(sec.id);
                              setNewLectureTitle("");
                              setNewLectureBunnyId("");
                            }}
                            className="px-2 py-0.5 rounded bg-brand/10 text-brand hover:bg-brand/20 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                            title="Add Lecture to Section"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Lecture</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingSection({ id: sec.id, title: sec.title })}
                            className="p-1 rounded text-content-muted hover:text-rose-500 cursor-pointer"
                            title="Delete Section"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Section Lectures */}
                      {isExpanded && (
                        <div className="px-3 pb-3 pt-1 space-y-1.5 border-t border-border-subtle bg-surface">
                          {sec.lectures.length === 0 ? (
                            <div className="py-4 text-center text-xs text-content-muted">
                              No lectures in this section yet. Click "+ Lecture" to add one.
                            </div>
                          ) : (
                            sec.lectures.map((lec, lIdx) => {
                              const hasVid = Boolean(lec.hasVideo || lec.bunnyVideoId);
                              return (
                                <div
                                  key={lec.id}
                                  className={`p-2.5 rounded-lg border flex items-center justify-between gap-3 text-xs transition-colors ${
                                    selectedLectureIds.has(lec.id)
                                      ? "bg-brand/5 border-brand/40 shadow-sm"
                                      : "bg-surface-elevated border-border-subtle hover:border-brand/30"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <input
                                      type="checkbox"
                                      checked={selectedLectureIds.has(lec.id)}
                                      onChange={() => toggleSelectLecture(lec.id)}
                                      className="w-3.5 h-3.5 rounded text-brand border-border-base cursor-pointer shrink-0"
                                      title="Select lecture for bulk action"
                                    />
                                    <Film className="w-3.5 h-3.5 text-brand shrink-0" />
                                    <span className="font-mono text-[10px] text-content-muted shrink-0">
                                      {lec.sortOrder.toString().padStart(2, "0")}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-content-primary font-medium truncate" title={lec.title}>
                                        {lec.title}
                                      </p>
                                      {lec.bunnyVideoId ? (
                                        <span className="font-mono text-[10px] text-emerald-500 truncate block">
                                          Bunny: {lec.bunnyVideoId} {lec.duration ? `(${formatDuration(lec.duration)})` : ""}
                                        </span>
                                      ) : (
                                        <span className="font-mono text-[10px] text-amber-500 truncate block">
                                          No Video Assigned
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Lecture Action Controls */}
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {/* Status Toggle Button */}
                                    {lec.status === "PUBLISHED" ? (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleLectureStatus(lec.id, "PUBLISHED")}
                                        className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1 hover:bg-rose-500/10 hover:text-rose-500 hover:border-rose-500/30 transition-colors cursor-pointer"
                                        title="Status: PUBLISHED. Click to revert to DRAFT"
                                      >
                                        <Globe className="w-3 h-3" />
                                        <span>PUBLISHED</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleLectureStatus(lec.id, "DRAFT")}
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                          hasVid
                                            ? "bg-amber-500/10 text-amber-500 border border-amber-500/30 hover:bg-emerald-500/10 hover:text-emerald-500 hover:border-emerald-500/30"
                                            : "bg-surface text-content-muted border border-border-base hover:border-amber-500/30"
                                        }`}
                                        title={hasVid ? "Status: DRAFT. Click to publish" : "Status: DRAFT. Assign video before publishing"}
                                      >
                                        <EyeOff className="w-3 h-3" />
                                        <span>DRAFT</span>
                                      </button>
                                    )}
                                    {/* Video Link / Unlink */}
                                    {hasVid ? (
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setLinkingLecture(lec);
                                            setLinkingBunnyId(lec.bunnyVideoId || "");
                                          }}
                                          className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1 hover:bg-emerald-500/20 transition-colors cursor-pointer"
                                          title="Click to edit Bunny Video GUID"
                                        >
                                          <CheckCircle2 className="w-3 h-3" />
                                          <span>Assigned</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleUnlinkVideo(lec.id)}
                                          className="p-1 rounded text-content-muted hover:text-rose-500 cursor-pointer"
                                          title="Unlink Video"
                                        >
                                          <Unlink className="w-3 h-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLinkingLecture(lec);
                                          setLinkingBunnyId("");
                                        }}
                                        className="px-2 py-0.5 rounded-full bg-surface text-content-secondary border border-border-base text-[10px] font-semibold hover:border-brand hover:text-brand transition-colors flex items-center gap-1 cursor-pointer"
                                      >
                                        <Link2 className="w-3 h-3" />
                                        <span>Link Video</span>
                                      </button>
                                    )}

                                    {/* Transcribe in Subtitle Studio */}
                                    {onNavigateStudioWithVideo && hasVid && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onNavigateStudioWithVideo({
                                            assetId: lec.id,
                                            title: lec.title,
                                            bunnyVideoId: lec.bunnyVideoId || null,
                                            lectureId: lec.id,
                                            lectureTitle: lec.title,
                                            courseTitle: selectedCourse.title,
                                          });
                                        }}
                                        className="p-1 rounded text-content-muted hover:text-brand cursor-pointer"
                                        title="Transcribe Subtitles in AI Studio"
                                      >
                                        <Subtitles className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    {/* Reorder Buttons */}
                                    <button
                                      type="button"
                                      onClick={() => handleMoveLectureOrder(sec.id, lec.id, "UP")}
                                      disabled={lIdx === 0}
                                      className="p-1 rounded text-content-muted hover:text-content-primary disabled:opacity-30 cursor-pointer"
                                      title="Move Lecture Up"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleMoveLectureOrder(sec.id, lec.id, "DOWN")}
                                      disabled={lIdx === sec.lectures.length - 1}
                                      className="p-1 rounded text-content-muted hover:text-content-primary disabled:opacity-30 cursor-pointer"
                                      title="Move Lecture Down"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Move to another section */}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setMovingLecture(lec);
                                        setMovingTargetSectionId(
                                          selectedCourse.sections.find((s) => s.id !== sec.id)?.id || ""
                                        );
                                      }}
                                      className="p-1 rounded text-content-muted hover:text-brand cursor-pointer"
                                      title="Move to another section"
                                    >
                                      <Move className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Rename */}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingLecture({ id: lec.id, title: lec.title });
                                        setRenamingLectureTitle(lec.title);
                                      }}
                                      className="p-1 rounded text-content-muted hover:text-brand cursor-pointer"
                                      title="Rename Lecture"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Delete */}
                                    <button
                                      type="button"
                                      onClick={() => setDeletingLecture({ id: lec.id, title: lec.title })}
                                      className="p-1 rounded text-content-muted hover:text-rose-500 cursor-pointer"
                                      title="Delete Lecture"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: FILES & RESOURCES */}
          {activeTab === "FILES & RESOURCES" && (
            <Card className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
                <div>
                  <h3 className="text-sm font-bold text-content-primary flex items-center gap-2">
                    <FileText className="w-4 h-4 text-amber-500" />
                    <span>Educational Resources & Assets ({allResources.length})</span>
                  </h3>
                  <p className="text-xs text-content-secondary mt-0.5">
                    Non-video supplementary resources (PDFs, guides, slides, code) linked to this course syllabus.
                  </p>
                </div>
                {onNavigateWorkspace && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateWorkspace(selectedCourse?.id)}
                    leftIcon={<FolderTree className="w-3.5 h-3.5" />}
                  >
                    Open Course Workspace
                  </Button>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base text-xs space-y-2">
                <div className="flex items-center gap-2 text-content-primary font-semibold">
                  <HardDrive className="w-4 h-4 text-brand" />
                  <span>Local Standby Storage Policy Active</span>
                </div>
                <p className="text-[11px] text-content-muted leading-relaxed">
                  All educational resources for "{selectedCourse.title}" are staged in safe local standby mode. Files are indexed and ready to link to syllabus lectures without generating unapproved cloud storage zone charges.
                </p>
              </div>

              {allResources.length === 0 ? (
                <div className="p-8 text-center text-xs text-content-muted border border-dashed border-border-base rounded-xl">
                  No supplementary files or notes are currently linked to this course.
                </div>
              ) : (
                <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                  {allResources.map((res) => (
                    <div
                      key={res.id}
                      className="p-3 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <FileText className="w-4 h-4 text-amber-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-content-primary truncate">{res.title}</p>
                          <div className="flex items-center gap-2 text-[10px] text-content-muted mt-0.5">
                            <span className="font-mono">{formatBytes(res.fileSize || 0)}</span>
                            <span>&bull;</span>
                            <Badge variant="neutral" size="sm">
                              {res.type}
                            </Badge>
                            <span>&bull;</span>
                            <span className="truncate">Attached to: {res.parentTitle || "Course Root"}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setMovingResource(res);
                            setResourceTargetType("COURSE");
                            setResourceTargetId("");
                          }}
                          leftIcon={<Move className="w-3 h-3 text-brand" />}
                        >
                          Reassign
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* TAB 4: SUBTITLES */}
          {activeTab === "SUBTITLES" && selectedCourse && (
            <CurriculumSubtitlesTab
              course={selectedCourse}
              session={session}
              hardware={hardware || null}
              models={models}
              onSessionUpdate={onSessionUpdate}
              onNavigateStudioWithVideo={onNavigateStudioWithVideo}
            />
          )}

          {/* TAB 5: ACCESS & PUBLISH */}
          {activeTab === "ACCESS & PUBLISH" && (
            <Card className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
                <div>
                  <h3 className="text-sm font-bold text-content-primary flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>Publishing & Readiness Gate</span>
                  </h3>
                  <p className="text-xs text-content-secondary mt-0.5">
                    Audit prerequisites, verify video attachments, and perform controlled bulk publishing to edclipse.com.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleFetchReadiness}
                    isLoading={isLoadingReadiness}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                  >
                    Run Readiness Audit
                  </Button>
                  <Badge variant={detailedCourse?.status === "PUBLISHED" ? "success" : "warning"}>
                    {detailedCourse?.status || "Draft Mode"}
                  </Badge>
                </div>
              </div>

              {/* Readiness Report Panel (if loaded) */}
              {readinessReport && (
                <div className="space-y-2.5">
                  <div
                    className={`p-3.5 rounded-xl border flex items-start gap-3 text-xs ${
                      readinessReport.blockersCount > 0
                        ? "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
                        : readinessReport.warningsCount > 0
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400"
                        : "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {readinessReport.blockersCount > 0 ? (
                      <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-rose-500" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-500" />
                    )}
                    <div className="space-y-1">
                      <p className="font-bold">
                        {readinessReport.blockersCount > 0
                          ? `Publishing Blocked: ${readinessReport.blockersCount} Blocker(s) Found`
                          : readinessReport.warningsCount > 0
                          ? `Ready with Warnings (${readinessReport.warningsCount} warnings)`
                          : "100% Pre-Flight Validation Passed! Ready for Publication."}
                      </p>
                      {readinessReport.issues && readinessReport.issues.length > 0 && (
                        <ul className="list-disc list-inside space-y-1 pt-1 text-[11px]">
                          {readinessReport.issues.map((issue: any, idx: number) => (
                            <li key={idx}>
                              <span className="font-semibold">[{issue.severity}]</span> {issue.message} —{" "}
                              <span className="italic">{issue.recommendation}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Readiness Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                  <span className="text-[10px] text-content-muted font-mono block uppercase">Sections</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-sm font-bold text-content-primary">{totalSections} Total</span>
                    <Badge variant={publishedSectionsCount > 0 ? "success" : "warning"} size="sm">
                      {publishedSectionsCount} Published
                    </Badge>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                  <span className="text-[10px] text-content-muted font-mono block uppercase">Lectures Status</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-sm font-bold text-content-primary">{totalLectures} Total</span>
                    <Badge variant={publishedLecturesCount > 0 ? "success" : "warning"} size="sm">
                      {publishedLecturesCount} Published
                    </Badge>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                  <span className="text-[10px] text-content-muted font-mono block uppercase">Bunny Video Attachment</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-sm font-bold text-content-primary">
                      {lecturesWithVideo} / {totalLectures}
                    </span>
                    <Badge variant={videoPercent === 100 ? "success" : "warning"} size="sm">
                      {videoPercent}% Ready
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Bulk Publishing Call to Action */}
              <div className="p-4 rounded-xl bg-brand/5 border border-brand/20 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-brand" />
                      <span>One-Click Full Course Bulk Publishing</span>
                    </h4>
                    <p className="text-[11px] text-content-secondary mt-0.5">
                      Atomically sets Course, all {totalSections} Sections, and all {lecturesWithVideo} ready lectures to PUBLISHED mode. Lectures missing videos are safely kept in draft.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={prepareBulkPublishCourse}
                      isLoading={isBulkProcessing}
                      leftIcon={<Globe className="w-4 h-4" />}
                    >
                      Bulk Publish Course
                    </Button>
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={prepareBulkUnpublishCourse}
                      isLoading={isBulkProcessing}
                      leftIcon={<EyeOff className="w-4 h-4 text-amber-500" />}
                    >
                      Unpublish All
                    </Button>
                  </div>
                </div>
              </div>

              {/* Granular Status Controls */}
              <div className="pt-3 border-t border-border-subtle flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-content-primary">Individual Course Header Status</p>
                  <p className="text-[11px] text-content-secondary">
                    Toggles the top-level course record without modifying individual sections or lectures.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant={detailedCourse?.status === "DRAFT" ? "primary" : "secondary"}
                    size="sm"
                    disabled={detailedCourse?.status === "DRAFT"}
                    isLoading={isUpdatingStatus}
                    onClick={() => handleToggleCourseStatus("DRAFT")}
                  >
                    Keep in Draft
                  </Button>
                  <Button
                    variant={detailedCourse?.status === "PUBLISHED" ? "primary" : "secondary"}
                    size="sm"
                    disabled={detailedCourse?.status === "PUBLISHED"}
                    isLoading={isUpdatingStatus}
                    onClick={() => handleToggleCourseStatus("PUBLISHED")}
                  >
                    Publish Course Only
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* TAB 6: SETTINGS */}
          {activeTab === "SETTINGS" && (
            <Card className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
                <div>
                  <h3 className="text-sm font-bold text-content-primary flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-brand" />
                    <span>Course Metadata & Properties</span>
                  </h3>
                  <p className="text-xs text-content-secondary mt-0.5">
                    Course title, description, and canonical identifiers.
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-xs max-w-xl">
                <div>
                  <label className="text-content-secondary block mb-1 font-semibold">Course Title</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary font-semibold focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                </div>

                <div>
                  <label className="text-content-secondary block mb-1 font-semibold">Description</label>
                  <textarea
                    rows={4}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder="Provide a comprehensive course description..."
                    className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary focus:outline-none focus:ring-2 focus:ring-brand"
                  />
                </div>

                <div>
                  <label className="text-content-secondary block mb-1 font-semibold">URL Slug (System Managed)</label>
                  <input
                    type="text"
                    value={selectedCourse.slug}
                    readOnly
                    className="w-full px-3 py-2 rounded-xl bg-surface-elevated/50 border border-border-base text-content-muted font-mono text-[11px]"
                  />
                </div>

                <div>
                  <label className="text-content-secondary block mb-1 font-semibold">Course ID</label>
                  <input
                    type="text"
                    value={selectedCourse.id}
                    readOnly
                    className="w-full px-3 py-2 rounded-xl bg-surface-elevated/50 border border-border-base text-content-muted font-mono text-[11px]"
                  />
                </div>

                <div className="pt-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSaveSettings}
                    isLoading={isSavingSettings}
                  >
                    Save Changes
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODALS */}
      {/* ========================================================================= */}

      {/* 1. Add Section Modal */}
      <Modal
        isOpen={isAddSectionOpen}
        onClose={() => setIsAddSectionOpen(false)}
        title="Add New Section"
        subtitle="Create a new section module in this course syllabus."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIsAddSectionOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateSection}
              isLoading={isCreatingSection}
              disabled={!newSectionTitle.trim()}
            >
              Create Section
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="text-content-primary font-semibold block mb-1">Section Title</label>
            <input
              type="text"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="e.g. 25 - Advanced Exploitation Techniques"
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>
      </Modal>

      {/* 2. Rename Section Modal */}
      <Modal
        isOpen={renamingSection !== null}
        onClose={() => setRenamingSection(null)}
        title="Rename Section"
        subtitle={renamingSection ? `Current: ${renamingSection.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRenamingSection(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleRenameSection}
              isLoading={isRenamingSection}
              disabled={!renamingSectionTitle.trim()}
            >
              Save Rename
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="text-content-primary font-semibold block mb-1">New Section Title</label>
            <input
              type="text"
              value={renamingSectionTitle}
              onChange={(e) => setRenamingSectionTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>
      </Modal>

      {/* 3. Delete Section Modal */}
      <Modal
        isOpen={deletingSection !== null}
        onClose={() => setDeletingSection(null)}
        title="Delete Section"
        subtitle={deletingSection ? `Are you sure you want to delete "${deletingSection.title}"?` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeletingSection(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleDeleteSection}
              isLoading={isDeletingSection}
            >
              Delete Section
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-content-secondary">
          <p>
            This action will permanently delete this section and all lectures inside it. Bunny Stream videos will not be deleted from the library.
          </p>
        </div>
      </Modal>

      {/* 4. Add Lecture Modal */}
      <Modal
        isOpen={addLectureSectionId !== null}
        onClose={() => setAddLectureSectionId(null)}
        title="Add New Lecture"
        subtitle="Create a new lecture item in this section."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAddLectureSectionId(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateLecture}
              isLoading={isCreatingLecture}
              disabled={!newLectureTitle.trim()}
            >
              Add Lecture
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="text-content-primary font-semibold block mb-1">Lecture Title</label>
            <input
              type="text"
              value={newLectureTitle}
              onChange={(e) => setNewLectureTitle(e.target.value)}
              placeholder="e.g. 005 - Post Exploitation & Persistence"
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          <div>
            <label className="text-content-primary font-semibold block mb-1">Bunny Video GUID (Optional)</label>
            <input
              type="text"
              value={newLectureBunnyId}
              onChange={(e) => setNewLectureBunnyId(e.target.value)}
              placeholder="e.g. 9b936528-76fa-49d6-b8cb-46fe0aa4c379"
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary font-mono text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>
      </Modal>

      {/* 5. Rename Lecture Modal */}
      <Modal
        isOpen={renamingLecture !== null}
        onClose={() => setRenamingLecture(null)}
        title="Rename Lecture"
        subtitle={renamingLecture ? `Current: ${renamingLecture.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRenamingLecture(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleRenameLecture}
              isLoading={isRenamingLecture}
              disabled={!renamingLectureTitle.trim()}
            >
              Save Rename
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="text-content-primary font-semibold block mb-1">New Lecture Title</label>
            <input
              type="text"
              value={renamingLectureTitle}
              onChange={(e) => setRenamingLectureTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>
      </Modal>

      {/* 6. Delete Lecture Modal */}
      <Modal
        isOpen={deletingLecture !== null}
        onClose={() => setDeletingLecture(null)}
        title="Delete Lecture"
        subtitle={deletingLecture ? `Are you sure you want to delete "${deletingLecture.title}"?` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeletingLecture(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleDeleteLecture}
              isLoading={isDeletingLecture}
            >
              Delete Lecture
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-content-secondary">
          <p>
            This action deletes the syllabus lecture. The associated Bunny video is preserved in your video library.
          </p>
        </div>
      </Modal>

      {/* 7. Move Lecture Modal */}
      <Modal
        isOpen={movingLecture !== null}
        onClose={() => setMovingLecture(null)}
        title="Move Lecture to Another Section"
        subtitle={movingLecture ? `Moving: ${movingLecture.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setMovingLecture(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleMoveLectureToSection}
              isLoading={isMovingLecture}
              disabled={!movingTargetSectionId}
            >
              Move Lecture
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="text-content-primary font-semibold block mb-1">Target Section</label>
            <select
              value={movingTargetSectionId}
              onChange={(e) => setMovingTargetSectionId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            >
              <option value="">Select target section...</option>
              {selectedCourse?.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.sortOrder}: {s.title}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>

      {/* 8. Link / Assign Video Modal */}
      <Modal
        isOpen={linkingLecture !== null}
        onClose={() => setLinkingLecture(null)}
        title="Assign Bunny Stream Video"
        subtitle={linkingLecture ? `Lecture: ${linkingLecture.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setLinkingLecture(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSaveVideoLink} isLoading={isLinking}>
              Save Video Link
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <p className="text-content-secondary">
            Enter the Bunny Stream Video GUID to link to this lecture. Video will stream directly using Edclipse secure signed playback tokens.
          </p>

          <div>
            <label className="text-content-primary font-semibold block mb-1">Bunny Video GUID</label>
            <input
              type="text"
              value={linkingBunnyId}
              onChange={(e) => setLinkingBunnyId(e.target.value)}
              placeholder="e.g. 9b936528-76fa-49d6-b8cb-46fe0aa4c379"
              className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary font-mono text-xs focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
        </div>
      </Modal>

      {/* 9. Move Resource Modal */}
      <Modal
        isOpen={movingResource !== null}
        onClose={() => setMovingResource(null)}
        title="Reassign Educational Resource"
        subtitle={movingResource ? `Resource: ${movingResource.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setMovingResource(null)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleMoveResource} isLoading={isMovingResource}>
              Reassign Resource
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="text-content-primary font-semibold block mb-1">Reassign To</label>
            <div className="flex items-center gap-2">
              {(["COURSE", "SECTION", "LECTURE"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setResourceTargetType(t);
                    setResourceTargetId("");
                  }}
                  className={`px-3 py-1.5 rounded-lg font-semibold text-xs border cursor-pointer ${
                    resourceTargetType === t
                      ? "bg-brand text-white border-brand"
                      : "bg-surface-elevated text-content-secondary border-border-base"
                  }`}
                >
                  {t === "COURSE" ? "Course Root" : t === "SECTION" ? "Section" : "Lecture"}
                </button>
              ))}
            </div>
          </div>

          {resourceTargetType === "SECTION" && (
            <div>
              <label className="text-content-primary font-semibold block mb-1">Select Section</label>
              <select
                value={resourceTargetId}
                onChange={(e) => setResourceTargetId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs"
              >
                <option value="">Select section...</option>
                {selectedCourse?.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {resourceTargetType === "LECTURE" && (
            <div>
              <label className="text-content-primary font-semibold block mb-1">Select Lecture</label>
              <select
                value={resourceTargetId}
                onChange={(e) => setResourceTargetId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-elevated border border-border-base text-content-primary text-xs"
              >
                <option value="">Select lecture...</option>
                {selectedCourse?.sections.flatMap((s) =>
                  s.lectures.map((l) => (
                    <option key={l.id} value={l.id}>
                      {s.title} / {l.title}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
        </div>
      </Modal>

      {/* 10. Bulk Publishing & Unpublishing Confirmation Modal */}
      <Modal
        isOpen={bulkConfirmModal !== null}
        onClose={() => setBulkConfirmModal(null)}
        title={
          bulkConfirmModal?.mode === "SELECTED_PUBLISH"
            ? `Bulk Publish Selected Lectures (${selectedLectureIds.size})`
            : bulkConfirmModal?.mode === "SELECTED_UNPUBLISH"
            ? `Bulk Revert Selected Lectures to Draft (${selectedLectureIds.size})`
            : bulkConfirmModal?.mode === "SECTION_PUBLISH"
            ? `Bulk Publish Section: ${bulkConfirmModal?.sectionTitle}`
            : bulkConfirmModal?.mode === "SECTION_UNPUBLISH"
            ? `Revert Section to Draft: ${bulkConfirmModal?.sectionTitle}`
            : bulkConfirmModal?.mode === "COURSE_PUBLISH"
            ? `Bulk Publish Entire Course: ${selectedCourse?.title}`
            : `Revert Entire Course to Draft: ${selectedCourse?.title}`
        }
        subtitle="Review the affected items and readiness validation before confirming."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setBulkConfirmModal(null)}>
              Cancel
            </Button>
            <Button
              variant={
                bulkConfirmModal?.mode.includes("UNPUBLISH") ? "secondary" : "primary"
              }
              size="sm"
              onClick={executeBulkAction}
              isLoading={isBulkProcessing}
              leftIcon={
                bulkConfirmModal?.mode.includes("UNPUBLISH") ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )
              }
            >
              {bulkConfirmModal?.mode.includes("UNPUBLISH")
                ? "Confirm Revert to Draft"
                : "Confirm & Publish Now"}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5 text-xs">
          {bulkConfirmModal?.mode.includes("PUBLISH") && (
            <div className="p-3 rounded-xl bg-surface-elevated border border-border-base space-y-2">
              <span className="font-semibold text-content-primary block">
                Pre-Publication Video Validation
              </span>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                  <span className="font-bold text-sm block">{bulkConfirmModal.readyCount ?? 0}</span>
                  <span className="text-[10px]">Ready to Publish (Video Verified)</span>
                </div>
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400">
                  <span className="font-bold text-sm block">{bulkConfirmModal.unreadyCount ?? 0}</span>
                  <span className="text-[10px]">Kept in Draft (Missing Video)</span>
                </div>
              </div>
            </div>
          )}

          {bulkConfirmModal?.unreadyCount && bulkConfirmModal.unreadyCount > 0 ? (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Notice: Some lectures have no video assigned</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Edclipse publishing policy requires all published lectures to have an assigned Bunny Stream video. The following {bulkConfirmModal.unreadyCount} lecture(s) will safely remain in DRAFT status:
              </p>
              <ul className="list-disc list-inside max-h-28 overflow-y-auto text-[10px] space-y-0.5 pt-1">
                {bulkConfirmModal.unreadyTitles?.map((t, idx) => (
                  <li key={idx} className="truncate">{t}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {bulkConfirmModal?.mode === "COURSE_PUBLISH" && (
            <p className="text-content-secondary leading-relaxed">
              This will update the course release status to <strong className="text-emerald-500">PUBLISHED</strong> on edclipse.com. All {totalSections} sections and verified lectures will immediately become viewable to enrolled students and tier subscribers.
            </p>
          )}

          {bulkConfirmModal?.mode === "COURSE_UNPUBLISH" && (
            <p className="text-content-secondary leading-relaxed">
              This will safely unpublish the course and revert all sections and lectures back to <strong className="text-amber-500">DRAFT</strong> mode. Students will no longer see this course in the catalog or syllabus player.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
};
