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
} from "lucide-react";
import { DragDropList, DragHandle } from "@/components/admin/DragDropList";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { VideoProvider } from "@/lib/types";
import { formatDuration, formatTime, parseTimeToSeconds } from "@/lib/utils";

interface LectureData {
  id: string;
  sectionId: string;
  title: string;
  description?: string | null;
  videoProvider: VideoProvider;
  videoUrl: string;
  duration: number;
  thumbnailUrl?: string | null;
  sortOrder: number;
  status: "DRAFT" | "PUBLISHED";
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

  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>("");
  const [sections, setSections] = useState<SectionData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSectionsLoading, setIsSectionsLoading] = useState(false);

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
  const [lectureProvider, setLectureProvider] = useState<VideoProvider>("google-drive");
  const [lectureUrl, setLectureUrl] = useState("");
  const [lectureDurationStr, setLectureDurationStr] = useState("");
  const [lectureThumbnailUrl, setLectureThumbnailUrl] = useState("");
  const [lectureStatus, setLectureStatus] = useState<"DRAFT" | "PUBLISHED">("PUBLISHED");
  const [isSavingLecture, setIsSavingLecture] = useState(false);

  // Move Lecture Modal
  const [moveLectureTarget, setMoveLectureTarget] = useState<LectureData | null>(null);
  const [destinationSectionId, setDestinationSectionId] = useState("");

  // Delete Confirmations
  const [deleteSectionTarget, setDeleteSectionTarget] = useState<SectionData | null>(null);
  const [deleteLectureTarget, setDeleteLectureTarget] = useState<LectureData | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
    loadCourses();
  }, [searchParams]);

  // Load curriculum sections and lectures whenever selected course changes
  const loadCurriculum = async (courseId: string) => {
    if (!courseId) return;
    try {
      setIsSectionsLoading(true);
      const res = await fetch(`/api/admin/courses/${courseId}`);
      if (res.ok) {
        const data = await res.json();
        const secs: SectionData[] = data.course?.sections || [];
        setSections(secs);

        // Expand all sections by default
        const exp: Record<string, boolean> = {};
        secs.forEach((s) => {
          exp[s.id] = true;
        });
        setExpandedSections(exp);
      }
    } catch {
      error("Failed to load course curriculum");
    } finally {
      setIsSectionsLoading(false);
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
        await loadCurriculum(selectedCourseId);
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
        await loadCurriculum(selectedCourseId);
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

  // Lecture CRUD operations
  const handleOpenAddLecture = (sectionId: string) => {
    setTargetSectionId(sectionId);
    setEditingLecture(null);
    setLectureTitle("");
    setLectureDescription("");
    setLectureProvider("google-drive");
    setLectureUrl("");
    setLectureDurationStr("");
    setLectureThumbnailUrl("");
    setLectureStatus("PUBLISHED");
    setIsLectureModalOpen(true);
  };

  const handleOpenEditLecture = (lecture: LectureData) => {
    setTargetSectionId(lecture.sectionId);
    setEditingLecture(lecture);
    setLectureTitle(lecture.title);
    setLectureDescription(lecture.description || "");
    setLectureProvider(lecture.videoProvider);
    setLectureUrl(lecture.videoUrl);
    setLectureDurationStr(formatTime(lecture.duration));
    setLectureThumbnailUrl(lecture.thumbnailUrl || "");
    setLectureStatus(lecture.status);
    setIsLectureModalOpen(true);
  };

  const handleDuplicateLecture = async (lecture: LectureData) => {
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
          duration: lecture.duration,
          thumbnailUrl: lecture.thumbnailUrl,
          status: "DRAFT",
        }),
      });

      if (res.ok) {
        success("Lecture duplicated as draft");
        await loadCurriculum(selectedCourseId);
      } else {
        error("Failed to duplicate lecture");
      }
    } catch {
      error("Error duplicating lecture");
    }
  };

  const handleSaveLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lectureTitle.trim() || !lectureUrl.trim()) return;

    try {
      setIsSavingLecture(true);
      const durationSeconds = parseTimeToSeconds(lectureDurationStr);
      const url = editingLecture
        ? `/api/admin/lectures/${editingLecture.id}`
        : "/api/admin/lectures";
      const method = editingLecture ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: targetSectionId,
          title: lectureTitle.trim(),
          description: lectureDescription.trim() || null,
          videoProvider: lectureProvider,
          videoUrl: lectureUrl.trim(),
          duration: durationSeconds,
          thumbnailUrl: lectureThumbnailUrl.trim() || null,
          status: lectureStatus,
        }),
      });

      if (res.ok) {
        success(editingLecture ? "Lecture updated" : "Lecture created successfully");
        setIsLectureModalOpen(false);
        await loadCurriculum(selectedCourseId);
      } else {
        const data = await res.json();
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
    try {
      setIsDeleting(true);
      const res = await fetch(`/api/admin/lectures/${deleteLectureTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        success("Lecture deleted");
        setDeleteLectureTarget(null);
        await loadCurriculum(selectedCourseId);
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
        await loadCurriculum(selectedCourseId);
      }
    } catch {
      error("Network error reordering lectures");
      await loadCurriculum(selectedCourseId);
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
        setMoveLectureTarget(null);
        setDestinationSectionId("");
        await loadCurriculum(selectedCourseId);
      } else {
        error("Failed to move lecture");
      }
    } catch {
      error("Error moving lecture");
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header & Course Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-800">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100 flex items-center gap-2.5">
            <FolderTree className="w-6 h-6 text-amber-400" />
            <span>Curriculum & Content Manager</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Fast syllabus editor with drag-and-drop ordering and instant lecture creation.
          </p>
        </div>

        {/* Course Dropdown Selector */}
        <div className="flex items-center gap-3">
          <label className="text-xs font-mono text-zinc-400 uppercase shrink-0">
            Course:
          </label>
          <select
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-medium text-zinc-200 focus:border-amber-500 transition-colors"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>

          <button
            onClick={handleOpenAddSection}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-600 hover:bg-amber-500 text-zinc-950 font-semibold text-xs rounded-xl shadow-lg shadow-amber-600/20 transition-all shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Section</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {isSectionsLoading ? (
        <div className="text-center py-20 text-xs text-zinc-500 font-mono">
          Loading curriculum...
        </div>
      ) : sections.length === 0 ? (
        <div className="text-center py-16 bg-zinc-900/30 border border-dashed border-zinc-800 rounded-2xl p-8 space-y-3">
          <FolderTree className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-medium text-zinc-300">
            No sections in this course yet.
          </h3>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            Click &quot;Add Section&quot; to begin building your curriculum.
          </p>
          <button
            onClick={handleOpenAddSection}
            className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Section</span>
          </button>
        </div>
      ) : (
        /* Drag-and-drop Sortable Sections List */
        <DragDropList
          items={sections}
          onReorder={handleReorderSections}
          renderItem={(section, sectionHandleProps, sIdx) => {
            const isExpanded = expandedSections[section.id] !== false;
            const totalLectures = section.lectures?.length || 0;
            const totalSecDuration =
              section.lectures?.reduce((acc, l) => acc + (l.duration || 0), 0) || 0;

            return (
              <div
                key={section.id}
                className="bg-zinc-900/80 border border-zinc-800 rounded-xl overflow-hidden shadow-lg"
              >
                {/* Section Header */}
                <div className="p-4 bg-zinc-900/90 border-b border-zinc-800/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Section Drag Handle */}
                    <DragHandle {...sectionHandleProps} />

                    <button
                      type="button"
                      onClick={() => toggleSection(section.id)}
                      className="flex items-center gap-2 text-left min-w-0 flex-1 group"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-4 h-4 text-zinc-400 group-hover:text-zinc-200" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-200" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-amber-400 uppercase tracking-wider font-semibold">
                            Section {sIdx + 1}
                          </span>
                          <h3 className="text-sm font-semibold text-zinc-100 truncate group-hover:text-amber-300 transition-colors">
                            {section.title}
                          </h3>
                          <span
                            className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                              section.status === "PUBLISHED"
                                ? "bg-emerald-950/40 border-emerald-800/40 text-emerald-400"
                                : "bg-zinc-800 border-zinc-700 text-zinc-400"
                            }`}
                          >
                            {section.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono mt-0.5">
                          {totalLectures} lectures • {formatDuration(totalSecDuration)}
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Section Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleOpenAddLecture(section.id)}
                      className="px-2.5 py-1 text-xs font-medium text-amber-300 bg-amber-950/40 border border-amber-600/30 hover:bg-amber-950/70 rounded-lg transition-colors flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Add Lecture</span>
                    </button>

                    <button
                      onClick={() => handleOpenEditSection(section)}
                      className="p-1.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors"
                      title="Edit Section Title"
                    >
                      <Edit className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setDeleteSectionTarget(section)}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 rounded-lg transition-colors"
                      title="Delete Section"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Section Lectures Body */}
                {isExpanded && (
                  <div className="p-3 bg-zinc-950/40">
                    {section.lectures.length === 0 ? (
                      <div className="text-center py-6 text-xs text-zinc-500">
                        No lectures in this section.{" "}
                        <button
                          onClick={() => handleOpenAddLecture(section.id)}
                          className="text-amber-400 hover:underline ml-1"
                        >
                          + Add a lecture
                        </button>
                      </div>
                    ) : (
                      /* Drag-and-drop Sortable Lectures List */
                      <DragDropList
                        items={section.lectures}
                        onReorder={(newLectures) =>
                          handleReorderLectures(section.id, newLectures)
                        }
                        renderItem={(lecture, lectureHandleProps) => (
                          <div
                            key={lecture.id}
                            className="p-3 bg-zinc-900/60 border border-zinc-800/80 hover:border-zinc-700 rounded-lg flex items-center justify-between gap-3 group transition-colors"
                          >
                            {/* Left: Drag handle + Details */}
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <DragHandle {...lectureHandleProps} />

                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-zinc-200 truncate group-hover:text-white">
                                    {lecture.title}
                                  </span>

                                  <span
                                    className={`text-[9px] font-mono px-1.5 py-0.2 rounded border ${
                                      lecture.status === "PUBLISHED"
                                        ? "bg-emerald-950/40 border-emerald-800/40 text-emerald-400"
                                        : "bg-zinc-800 border-zinc-700 text-zinc-400"
                                    }`}
                                  >
                                    {lecture.status}
                                  </span>

                                  <span className="text-[10px] font-mono text-zinc-500 uppercase bg-zinc-950 px-1.5 py-0.2 rounded border border-zinc-850">
                                    {lecture.videoProvider}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2 text-[11px] text-zinc-500 font-mono">
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-zinc-600" />
                                    {formatTime(lecture.duration)}
                                  </span>
                                  <span>•</span>
                                  <span className="truncate max-w-xs text-zinc-400">
                                    {lecture.videoUrl}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Right: Actions */}
                            <div className="flex items-center gap-1.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => handleOpenEditLecture(lecture)}
                                className="p-1.5 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 rounded transition-colors"
                                title="Edit Lecture"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => {
                                  setMoveLectureTarget(lecture);
                                  setDestinationSectionId(section.id);
                                }}
                                className="p-1.5 text-zinc-400 hover:text-amber-300 hover:bg-zinc-800 rounded transition-colors"
                                title="Move to another section"
                              >
                                <MoveRight className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleDuplicateLecture(lecture)}
                                className="p-1.5 text-zinc-400 hover:text-violet-300 hover:bg-zinc-800 rounded transition-colors"
                                title="Duplicate Lecture"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => setDeleteLectureTarget(lecture)}
                                className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 rounded transition-colors"
                                title="Delete Lecture"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Section Title *
            </label>
            <input
              type="text"
              required
              value={sectionTitle}
              onChange={(e) => setSectionTitle(e.target.value)}
              placeholder="e.g. Setting up a Hacking Lab"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Description (Optional)
            </label>
            <textarea
              rows={2}
              value={sectionDescription}
              onChange={(e) => setSectionDescription(e.target.value)}
              placeholder="Brief section scope..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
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
                  <span className="text-zinc-300">{st}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsSectionModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 rounded-lg"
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
          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Lecture Title *
            </label>
            <input
              type="text"
              required
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              placeholder="e.g. Installing Kali Linux as a VM on Windows"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Video Provider *
              </label>
              <select
                value={lectureProvider}
                onChange={(e) => setLectureProvider(e.target.value as VideoProvider)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500 transition-colors"
              >
                <option value="google-drive">Google Drive</option>
                <option value="direct">Direct MP4 / CDN URL</option>
                <option value="bunny">Bunny Stream</option>
                <option value="r2">Cloudflare R2</option>
                <option value="youtube">YouTube (Unlisted)</option>
                <option value="vimeo">Vimeo (Private)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Duration (mm:ss or seconds)
              </label>
              <input
                type="text"
                value={lectureDurationStr}
                onChange={(e) => setLectureDurationStr(e.target.value)}
                placeholder="e.g. 09:16 or 556"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Video URL / Drive Link *
            </label>
            <input
              type="text"
              required
              value={lectureUrl}
              onChange={(e) => setLectureUrl(e.target.value)}
              placeholder={
                lectureProvider === "google-drive"
                  ? "https://drive.google.com/file/d/1BxiMVs0X.../view"
                  : "https://your-bucket.r2.cloudflarestorage.com/video.mp4"
              }
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
            />
            {lectureProvider === "google-drive" && (
              <p className="text-[11px] text-zinc-500 mt-1">
                Paste any standard Google Drive sharing link, preview link, or file ID. Make sure file sharing is enabled for viewers.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Description / Study Notes
            </label>
            <textarea
              rows={3}
              value={lectureDescription}
              onChange={(e) => setLectureDescription(e.target.value)}
              placeholder="Lecture overview, terminal commands, or resources mentioned..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Thumbnail URL (Optional)
              </label>
              <input
                type="url"
                value={lectureThumbnailUrl}
                onChange={(e) => setLectureThumbnailUrl(e.target.value)}
                placeholder="https://example.com/poster.jpg"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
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
                    <span className="text-zinc-300">{st}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsLectureModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 rounded-lg"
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
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Destination Section
            </label>
            <select
              value={destinationSectionId}
              onChange={(e) => setDestinationSectionId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500"
            >
              {sections.map((s, idx) => (
                <option key={s.id} value={s.id}>
                  Section {idx + 1}: {s.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
            <button
              onClick={() => setMoveLectureTarget(null)}
              className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 rounded-lg"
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
    </div>
  );
}
