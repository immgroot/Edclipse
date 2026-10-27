"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  Edit,
  Trash2,
  Archive,
  RotateCcw,
  ExternalLink,
  Layers,
  FolderTree,
  Eye,
  CheckCircle2,
  Clock,
  Tag as TagIcon,
  X,
  FileText,
  Image as ImageIcon,
  BookOpen,
  DollarSign,
  ShieldCheck,
  ListChecks,
  AlertTriangle,
  Play,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Video,
  Check,
  RefreshCw,
  Lock,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { formatDuration } from "@/lib/utils";

export interface TagOption {
  id: string;
  name: string;
  slug: string;
  color?: string | null;
  coursesCount?: number;
}

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  category?: string | null;
  tags?: string | null;
  courseTags?: TagOption[];
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  sortOrder: number;
  sectionsCount: number;
  totalLectures: number;
  totalDuration: number;
  priceMinor?: number;
  currency?: string;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
  accessDurationDays?: number;
}

export default function AdminCoursesPage() {
  const searchParams = useSearchParams();
  const { success, error } = useToast();
  const { hasCapability, can } = useAdminPermissions();

  const canCreate = hasCapability("content.courses.create");
  const canEditMeta = hasCapability("content.courses.edit_metadata");
  const canEditPricing = hasCapability("content.courses.edit_pricing");
  const canManageTags = hasCapability("content.courses.manage_tags");
  const canPublish = hasCapability("content.courses.publish");
  const canArchive = hasCapability("content.courses.archive");
  const canDelete = hasCapability("content.courses.delete");
  const canViewMatrix = hasCapability("commerce.matrix.view");
  const canEnterCurriculum = hasCapability("content.curriculum.enter");

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modal states
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [builderTab, setBuilderTab] = useState<
    "metadata" | "media" | "curriculum" | "commerce" | "access" | "readiness"
  >("metadata");

  // Form states
  const [formTitle, setFormTitle] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formTags, setFormTags] = useState("");
  const [formThumbnailUrl, setFormThumbnailUrl] = useState("");
  const [formPriceDollars, setFormPriceDollars] = useState("0.00");
  const [formPricePKR, setFormPricePKR] = useState("");
  const [formPriceINR, setFormPriceINR] = useState("");
  const [formAccessDurationDays, setFormAccessDurationDays] = useState(0);
  const [formStatus, setFormStatus] = useState<"DRAFT" | "PUBLISHED" | "ARCHIVED">("PUBLISHED");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Normalized Tags state
  const [allTags, setAllTags] = useState<TagOption[]>([]);
  const [assignedTags, setAssignedTags] = useState<TagOption[]>([]);
  const [newTagNameInput, setNewTagNameInput] = useState("");
  const [selectedTagIdToAdd, setSelectedTagIdToAdd] = useState("");
  const [isTagActionLoading, setIsTagActionLoading] = useState(false);

  const loadAllTags = async () => {
    try {
      const res = await fetch("/api/admin/tags");
      if (res.ok) {
        const data = await res.json();
        setAllTags(data.tags || []);
      }
    } catch {
      console.error("Failed to load tags");
    }
  };

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<CourseItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadCourses = async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/courses");
      if (res.ok) {
        const data = await res.json();
        setCourses(data.courses || []);
      }
    } catch {
      error("Failed to load courses");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
    loadAllTags();
    if (searchParams.get("action") === "new") {
      openCreateModal();
    }
  }, [searchParams]);

  const openCreateModal = () => {
    setEditingCourse(null);
    setBuilderTab("metadata");
    setFormTitle("");
    setFormSlug("");
    setFormDescription("");
    setFormCategory("");
    setFormTags("");
    setAssignedTags([]);
    setNewTagNameInput("");
    setSelectedTagIdToAdd("");
    setFormThumbnailUrl("");
    setFormPriceDollars("0.00");
    setFormPricePKR("");
    setFormPriceINR("");
    setFormAccessDurationDays(90);
    setFormStatus("PUBLISHED");
    setIsEditorOpen(true);
    loadAllTags();
  };

  const openEditModal = (course: CourseItem) => {
    setEditingCourse(course);
    setBuilderTab("metadata");
    setFormTitle(course.title);
    setFormSlug(course.slug);
    setFormDescription(course.description || "");
    setFormCategory(course.category || "");
    setFormTags(course.tags || "");
    setAssignedTags(course.courseTags || []);
    setNewTagNameInput("");
    setSelectedTagIdToAdd("");
    setFormThumbnailUrl(course.thumbnailUrl || "");
    setFormPriceDollars(((course.priceMinor || 0) / 100).toFixed(2));
    setFormPricePKR(course.pricePKRMinor ? (course.pricePKRMinor / 100).toFixed(0) : "");
    setFormPriceINR(course.priceINRMinor ? (course.priceINRMinor / 100).toFixed(0) : "");
    setFormAccessDurationDays(course.accessDurationDays ?? 0);
    setFormStatus(course.status);
    setIsEditorOpen(true);
    loadAllTags();
  };

  const handleAssignTag = async (tagId: string) => {
    if (!tagId) return;
    const tag = allTags.find((t) => t.id === tagId);
    if (!tag || assignedTags.some((t) => t.id === tagId)) return;

    if (editingCourse) {
      try {
        setIsTagActionLoading(true);
        const res = await fetch(`/api/admin/courses/${editingCourse.id}/tags`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tagId }),
        });
        if (res.ok) {
          setAssignedTags((prev) => [...prev, tag]);
          success(`Tag #${tag.name} assigned`);
          loadCourses();
        } else {
          error("Failed to assign tag");
        }
      } catch {
        error("Error assigning tag");
      } finally {
        setIsTagActionLoading(false);
      }
    } else {
      setAssignedTags((prev) => [...prev, tag]);
    }
  };

  const handleRemoveTag = async (tagId: string) => {
    if (editingCourse) {
      try {
        setIsTagActionLoading(true);
        const res = await fetch(`/api/admin/courses/${editingCourse.id}/tags`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tagId }),
        });
        if (res.ok) {
          setAssignedTags((prev) => prev.filter((t) => t.id !== tagId));
          success("Tag removed from course");
          loadCourses();
        } else {
          error("Failed to remove tag");
        }
      } catch {
        error("Error removing tag");
      } finally {
        setIsTagActionLoading(false);
      }
    } else {
      setAssignedTags((prev) => prev.filter((t) => t.id !== tagId));
    }
  };

  const handleCreateAndAssignTag = async () => {
    if (!newTagNameInput.trim()) return;
    try {
      setIsTagActionLoading(true);
      const res = await fetch("/api/admin/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTagNameInput.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        const createdTag = data.tag;
        setAllTags((prev) => [...prev, createdTag]);
        setNewTagNameInput("");

        if (editingCourse) {
          await fetch(`/api/admin/courses/${editingCourse.id}/tags`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tagId: createdTag.id }),
          });
          loadCourses();
        }
        setAssignedTags((prev) => [...prev, createdTag]);
        success(`Tag #${createdTag.name} created and assigned`);
      } else {
        const d = await res.json();
        error(d.error || "Failed to create tag");
      }
    } catch {
      error("Error creating tag");
    } finally {
      setIsTagActionLoading(false);
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;

    try {
      setIsSubmitting(true);
      const url = editingCourse
        ? `/api/admin/courses/${editingCourse.id}`
        : "/api/admin/courses";
      const method = editingCourse ? "PUT" : "POST";

      const payload: Record<string, any> = {};

      if (!editingCourse || canEditMeta) {
        payload.title = formTitle.trim();
        payload.slug = formSlug.trim() || undefined;
        payload.description = formDescription.trim() || null;
        payload.category = formCategory.trim() || null;
        payload.thumbnailUrl = formThumbnailUrl.trim() || null;
        payload.accessDurationDays = Number(formAccessDurationDays) > 0 ? Number(formAccessDurationDays) : null;
      }

      if (!editingCourse || canManageTags) {
        payload.tags = formTags.trim() || null;
      }

      if (!editingCourse || canEditPricing) {
        payload.priceMinor = Math.round(parseFloat(formPriceDollars || "0") * 100);
        payload.pricePKRMinor = formPricePKR.trim() ? Math.round(parseFloat(formPricePKR.trim()) * 100) : null;
        payload.priceINRMinor = formPriceINR.trim() ? Math.round(parseFloat(formPriceINR.trim()) * 100) : null;
      }

      if (!editingCourse) {
        payload.status = formStatus;
      } else if (formStatus !== editingCourse.status) {
        if (formStatus === "ARCHIVED" && canArchive) {
          payload.status = formStatus;
        } else if (formStatus !== "ARCHIVED" && canPublish) {
          payload.status = formStatus;
        }
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        success(editingCourse ? "Course updated successfully" : "Course created successfully");
        setIsEditorOpen(false);
        await loadCourses();
      } else {
        const data = await res.json();
        error(data.error || "Failed to save course");
      }
    } catch {
      error("Error saving course");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTogglePublish = async (course: CourseItem) => {
    const nextStatus = course.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    try {
      const res = await fetch(`/api/admin/courses/${course.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        success(nextStatus === "PUBLISHED" ? "Course published for students" : "Course moved to draft (hidden from students)");
        await loadCourses();
      } else {
        error("Failed to update course status");
      }
    } catch {
      error("Error updating course status");
    }
  };

  const handleToggleArchive = async (course: CourseItem) => {
    const nextStatus = course.status === "ARCHIVED" ? "DRAFT" : "ARCHIVED";
    try {
      const res = await fetch(`/api/admin/courses/${course.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        success(nextStatus === "ARCHIVED" ? "Course archived" : "Course restored");
        await loadCourses();
      }
    } catch {
      error("Failed to update status");
    }
  };

  const handleDeleteCourse = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      const res = await fetch(`/api/admin/courses/${deleteTarget.id}`, {
        method: "DELETE",
      });

      if (res.ok) {
        success("Course permanently deleted");
        setDeleteTarget(null);
        await loadCourses();
      } else {
        error("Failed to delete course");
      }
    } catch {
      error("Error deleting course");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100">Course Management</h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Create, edit, organize and archive learning courses.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canViewMatrix && (
            <Link
              href="/admin/access-matrix"
              className="inline-flex items-center gap-2 px-3.5 py-2 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-violet-400 border border-violet-500/30 font-semibold text-xs rounded-xl shadow-md transition-all active:scale-95"
            >
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Access Matrix</span>
            </Link>
          )}

          {canCreate && (
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-600/20 transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>New Course</span>
            </button>
          )}
        </div>
      </div>

      {/* Courses List */}
      {isLoading ? (
        <div className="text-center py-20 text-xs text-stone-400 dark:text-stone-500 font-mono">
          Loading courses...
        </div>
      ) : courses.length === 0 ? (
        <div className="text-center py-16 dark:bg-[#12121a] bg-white border border-dashed dark:border-[#272732] border-stone-200 rounded-2xl p-8 space-y-3">
          <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-medium text-stone-700 dark:text-stone-300">No courses yet.</h3>
          <p className="text-xs text-stone-400 dark:text-stone-500 max-w-sm mx-auto">
            Click &quot;New Course&quot; above to create your first learning course.
          </p>
          {canCreate && (
            <button
              onClick={openCreateModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 rounded-xl shadow-md cursor-pointer transition-colors"
            >
              Create your first course
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((course) => (
            <div
              key={course.id}
              className="p-5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300 transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
            >
              {/* Left Info */}
              <div className="flex items-start gap-4 min-w-0 flex-1">
                <div className="w-20 h-14 rounded-lg dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 overflow-hidden shrink-0 flex items-center justify-center">
                  {course.thumbnailUrl ? (
                    <img
                      src={course.thumbnailUrl}
                      alt={course.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Layers className="w-6 h-6 text-zinc-700" />
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-sm sm:text-base text-stone-900 dark:text-stone-100 truncate">
                      {course.title}
                    </h3>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                        course.status === "PUBLISHED"
                          ? "bg-emerald-950/60 border-emerald-800/40 text-emerald-400"
                          : course.status === "DRAFT"
                          ? "bg-amber-950/60 border-amber-800/40 text-amber-400"
                          : "dark:bg-[#181824] bg-stone-100 dark:border-[#272732] border-stone-300 text-stone-500 dark:text-stone-400"
                      }`}
                    >
                      {course.status}
                    </span>
                  </div>

                  <p className="text-xs text-stone-500 dark:text-stone-400 line-clamp-1">
                    {course.description || "No description provided."}
                  </p>

                  {/* Normalized Course Tags */}
                  {course.courseTags && course.courseTags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {course.courseTags.map((tag) => (
                        <span
                          key={tag.id}
                          className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/60 dark:border-violet-800/40 dark:text-violet-300"
                        >
                          #{tag.name}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                    <span>{course.sectionsCount} Sections</span>
                    <span>•</span>
                    <span>{course.totalLectures} Lectures</span>
                    <span>•</span>
                    <span>{formatDuration(course.totalDuration)}</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                {canPublish ? (
                  <button
                    onClick={() => handleTogglePublish(course)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 border cursor-pointer ${
                      course.status === "PUBLISHED"
                        ? "text-emerald-400 bg-emerald-950/40 border-emerald-800/40 hover:bg-emerald-950/70"
                        : "text-amber-400 bg-amber-950/40 border-amber-800/40 hover:bg-amber-950/70"
                    }`}
                    title={course.status === "PUBLISHED" ? "Click to set as Draft (hide from students)" : "Click to Publish (make visible to students)"}
                  >
                    {course.status === "PUBLISHED" ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    <span>{course.status === "PUBLISHED" ? "Published" : "Draft"}</span>
                  </button>
                ) : (
                  <div
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 border dark:border-[#272732] border-stone-200 text-stone-400 dark:text-stone-500 dark:bg-[#12121a] bg-white cursor-not-allowed opacity-60"
                    title="Publish capability restricted (content.courses.publish required)"
                  >
                    <Lock className="w-3.5 h-3.5 text-zinc-600" />
                    <span>{course.status === "PUBLISHED" ? "Published" : "Draft"}</span>
                  </div>
                )}

                {canEnterCurriculum ? (
                  <Link
                    href={`/admin/content?courseId=${course.id}`}
                    className="px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-950/40 border border-amber-600/30 hover:bg-amber-950/70 rounded-lg transition-colors flex items-center gap-1.5"
                  >
                    <FolderTree className="w-3.5 h-3.5" />
                    <span>Curriculum</span>
                  </Link>
                ) : (
                  <div
                    className="px-3 py-1.5 text-xs font-medium text-stone-400 dark:text-stone-500 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-lg flex items-center gap-1.5 cursor-not-allowed opacity-50"
                    title="Curriculum capability restricted (content.curriculum.enter required)"
                  >
                    <FolderTree className="w-3.5 h-3.5 text-zinc-600" />
                    <span>Curriculum</span>
                    <Lock className="w-3 h-3 text-zinc-600" />
                  </div>
                )}

                <Link
                  href={`/courses/${course.slug}`}
                  target="_blank"
                  className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg transition-colors"
                  title="Preview Course"
                >
                  <Eye className="w-4 h-4" />
                </Link>

                {(canEditMeta || canEditPricing) && (
                  <button
                    onClick={() => openEditModal(course)}
                    className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
                    title="Edit Course Settings"
                  >
                    <Edit className="w-4 h-4" />
                  </button>
                )}

                {canArchive && (
                  <button
                    onClick={() => handleToggleArchive(course)}
                    className="p-1.5 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
                    title={course.status === "ARCHIVED" ? "Restore from Archive" : "Archive Course"}
                  >
                    {course.status === "ARCHIVED" ? (
                      <RotateCcw className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                  </button>
                )}

                {canDelete && (
                  <button
                    onClick={() => setDeleteTarget(course)}
                    className="p-1.5 text-stone-400 dark:text-stone-500 hover:text-rose-400 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
                    title="Delete Course"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Course Modal — 6-Step Multi-Tab Builder */}
      <Modal
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        title={editingCourse ? `Course Builder: ${editingCourse.title}` : "Course Builder: New Course"}
        description="Structured 6-step builder for course metadata, media, curriculum, regional pricing, and access matrix readiness."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSaveCourse} className="space-y-5">
          {/* Responsive Professional Course Stepper */}
          {(() => {
            const steps = [
              {
                id: "metadata",
                label: "Metadata",
                icon: FileText,
                isCompleted: !!formTitle.trim(),
              },
              {
                id: "media",
                label: "Media & CDN",
                icon: ImageIcon,
                isCompleted: !!formThumbnailUrl.trim() || !!editingCourse?.thumbnailUrl,
              },
              {
                id: "curriculum",
                label: "Curriculum",
                icon: BookOpen,
                isCompleted: (editingCourse?.totalLectures ?? 0) > 0,
              },
              {
                id: "commerce",
                label: "Commerce",
                icon: DollarSign,
                isCompleted: formPriceDollars.trim() !== "",
              },
              {
                id: "access",
                label: "Access Rules",
                icon: ShieldCheck,
                isCompleted: true,
              },
              {
                id: "readiness",
                label: "Readiness",
                icon: ListChecks,
                isCompleted: !!formTitle.trim(),
              },
            ] as const;

            const currentIdx = steps.findIndex((s) => s.id === builderTab);
            const currentStep = steps[currentIdx] || steps[0];
            const CurrentIcon = currentStep.icon;

            return (
              <div className="space-y-2">
                {/* Desktop Stepper */}
                <div
                  className="hidden md:flex items-center justify-between p-3.5 dark:bg-[#181824] bg-stone-50/90 rounded-2xl border dark:border-[#272732] border-stone-200"
                  role="tablist"
                  aria-label="Course Builder Step Navigation"
                >
                  {steps.map((st, idx) => {
                    const isActive = builderTab === st.id;
                    const Icon = st.icon;

                    return (
                      <React.Fragment key={st.id}>
                        {idx > 0 && (
                          <div
                            className={`flex-1 h-0.5 mx-2 rounded-full transition-colors ${
                              steps[idx - 1].isCompleted
                                ? "bg-emerald-500/40"
                                : "dark:bg-[#181824] bg-stone-100"
                            }`}
                          />
                        )}

                        <button
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setBuilderTab(st.id as any)}
                          className={`flex items-center gap-2 group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-lg p-1 transition-all ${
                            isActive ? "opacity-100" : "opacity-80 hover:opacity-100"
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 transition-all ${
                              isActive
                                ? "bg-violet-600 text-white ring-2 ring-violet-400 ring-offset-2 ring-offset-zinc-950 shadow-md shadow-violet-600/30"
                                : st.isCompleted
                                ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                                : "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 border dark:border-[#272732] border-stone-200"
                            }`}
                          >
                            {st.isCompleted && !isActive ? (
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            ) : (
                              idx + 1
                            )}
                          </span>

                          <span
                            className={`text-xs whitespace-nowrap transition-colors ${
                              isActive
                                ? "font-bold text-white"
                                : st.isCompleted
                                ? "font-semibold text-stone-700 dark:text-stone-300"
                                : "font-medium text-stone-400 dark:text-stone-500 group-hover:text-stone-700 dark:text-stone-300"
                            }`}
                          >
                            {st.label}
                          </span>
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>

                {/* Mobile Stepper */}
                <div className="flex md:hidden flex-col gap-2 p-3 dark:bg-[#181824] bg-stone-50/90 rounded-2xl border dark:border-[#272732] border-stone-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400 font-semibold block">
                        Step {currentIdx + 1} of {steps.length}
                      </span>
                      <h4 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 mt-0.5">
                        <CurrentIcon className="w-3.5 h-3.5 text-violet-400" />
                        <span>{currentStep.label}</span>
                      </h4>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={currentIdx === 0}
                        onClick={() => setBuilderTab(steps[currentIdx - 1].id as any)}
                        className="p-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 disabled:opacity-30 disabled:cursor-not-allowed dark:hover:bg-[#181824] hover:bg-stone-100"
                        title="Previous Step"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={currentIdx === steps.length - 1}
                        onClick={() => setBuilderTab(steps[currentIdx + 1].id as any)}
                        className="p-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 disabled:opacity-30 disabled:cursor-not-allowed dark:hover:bg-[#181824] hover:bg-stone-100"
                        title="Next Step"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Mobile Segment Progress */}
                  <div className="grid grid-cols-6 gap-1 pt-1">
                    {steps.map((st, idx) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setBuilderTab(st.id as any)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === currentIdx
                            ? "bg-violet-500 shadow-sm"
                            : st.isCompleted
                            ? "bg-emerald-500/70"
                            : "dark:bg-[#181824] bg-stone-100"
                        }`}
                        title={st.label}
                      />
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 1: METADATA */}
          {builderTab === "metadata" && (
            <div className="space-y-4 animate-fade-in">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Course Title * {!editingCourse ? (!canCreate ? "(Create Restricted)" : "") : (!canEditMeta ? "(Edit Restricted)" : "")}
                </label>
                <input
                  type="text"
                  required
                  disabled={editingCourse ? !canEditMeta : !canCreate}
                  value={formTitle}
                  onChange={(e) => {
                    setFormTitle(e.target.value);
                    if (!editingCourse && !formSlug) {
                      setFormSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-+|-+$/g, "")
                      );
                    }
                  }}
                  placeholder="e.g. Advanced Web Application Penetration Testing"
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title={editingCourse && !canEditMeta ? "Metadata editing restricted (content.courses.edit_metadata required)" : undefined}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    disabled={editingCourse ? !canEditMeta : !canCreate}
                    value={formSlug}
                    onChange={(e) => setFormSlug(e.target.value)}
                    placeholder="e.g. web-app-pentesting"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={editingCourse && !canEditMeta ? "Metadata editing restricted (content.courses.edit_metadata required)" : undefined}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    Primary Category
                  </label>
                  <input
                    type="text"
                    disabled={editingCourse ? !canEditMeta : !canCreate}
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="e.g. Cybersecurity"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={editingCourse && !canEditMeta ? "Metadata editing restricted (content.courses.edit_metadata required)" : undefined}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Description &amp; Syllabus Overview
                </label>
                <textarea
                  rows={3}
                  disabled={editingCourse ? !canEditMeta : !canCreate}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Comprehensive syllabus overview, target audience, and key learning outcomes..."
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors resize-none disabled:opacity-50 disabled:cursor-not-allowed"
                  title={editingCourse && !canEditMeta ? "Metadata editing restricted (content.courses.edit_metadata required)" : undefined}
                />
              </div>

              {/* Tags Section */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Course Tags (Discovery &amp; Search Chips) {!canManageTags && "(Tags Restricted)"}
                </label>
                <div className="flex flex-wrap items-center gap-1.5 min-h-[38px] p-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg mb-2">
                  {assignedTags.length === 0 ? (
                    <span className="text-xs text-stone-400 dark:text-stone-500">No tags assigned yet.</span>
                  ) : (
                    assignedTags.map((tag) => (
                      <span
                        key={tag.id}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-medium bg-violet-950/60 border border-violet-800/50 text-violet-300"
                      >
                        <span>#{tag.name}</span>
                        {canManageTags && (
                          <button
                            type="button"
                            onClick={() => handleRemoveTag(tag.id)}
                            disabled={isTagActionLoading}
                            className="hover:text-rose-400 text-stone-500 dark:text-stone-400 ml-0.5 cursor-pointer disabled:opacity-50"
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {allTags.filter((t) => !assignedTags.some((at) => at.id === t.id)).length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleAssignTag(e.target.value);
                      }}
                      disabled={isTagActionLoading || !canManageTags}
                      className="flex-1 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-stone-800 dark:text-stone-200 focus:border-violet-500 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      title={!canManageTags ? "Tags management restricted (content.courses.tags.manage required)" : undefined}
                    >
                      <option value="">+ Assign existing tag...</option>
                      {allTags
                        .filter((t) => !assignedTags.some((at) => at.id === t.id))
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            #{t.name}
                          </option>
                        ))}
                    </select>
                  )}

                  <div className="flex items-center gap-1 flex-1">
                    <input
                      type="text"
                      value={newTagNameInput}
                      onChange={(e) => setNewTagNameInput(e.target.value)}
                      placeholder="Create new tag..."
                      disabled={isTagActionLoading || !canManageTags}
                      className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 disabled:opacity-50 disabled:cursor-not-allowed"
                      title={!canManageTags ? "Tags management restricted (content.courses.tags.manage required)" : undefined}
                    />
                    <button
                      type="button"
                      onClick={handleCreateAndAssignTag}
                      disabled={!newTagNameInput.trim() || isTagActionLoading || !canManageTags}
                      className="px-2.5 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      title={!canManageTags ? "Tags management restricted (content.courses.tags.manage required)" : undefined}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MEDIA & STREAMING */}
          {builderTab === "media" && (
            <div className="space-y-4 animate-fade-in">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Course Thumbnail Image URL
                </label>
                <input
                  type="url"
                  disabled={editingCourse ? !canEditMeta : !canCreate}
                  value={formThumbnailUrl}
                  onChange={(e) => setFormThumbnailUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/... or CDN image URL"
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  title={editingCourse && !canEditMeta ? "Metadata editing restricted (content.courses.edit_metadata required)" : undefined}
                />
              </div>

              {/* Thumbnail Live Preview */}
              <div>
                <label className="block text-[11px] font-semibold text-stone-500 dark:text-stone-400 uppercase mb-1">
                  Card Cover Preview
                </label>
                <div className="aspect-video w-full max-w-sm rounded-xl overflow-hidden dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 flex items-center justify-center">
                  {formThumbnailUrl.trim() ? (
                    <img
                      src={formThumbnailUrl.trim()}
                      alt="Thumbnail Preview"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as any).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="text-center p-4 text-zinc-600">
                      <ImageIcon className="w-8 h-8 mx-auto mb-1 stroke-[1.5]" />
                      <span className="text-xs">Enter image URL above to preview thumbnail</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Streaming Engine Badge & Invariant Notice */}
              <div className="p-4 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-2">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-violet-400" />
                  <span className="text-xs font-bold text-violet-300">
                    Bunny Stream Video CDN Infrastructure
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-950/60 text-emerald-400 border border-emerald-800/50">
                    ACTIVE PROVIDER
                  </span>
                </div>
                <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                  Edclipse delivers lecture videos exclusively through Bunny Stream via token-authenticated HLS playback with adaptive bitrates. Google Drive video streaming is permanently deprecated.
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Bunny Stream Video IDs and Direct Play URLs are assigned individually to each lecture in the Curriculum Content Editor.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: CURRICULUM */}
          {builderTab === "curriculum" && (
            <div className="space-y-4 animate-fade-in">
              {editingCourse ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center">
                      <span className="text-xl font-bold text-violet-400 block font-mono">
                        {editingCourse.sectionsCount}
                      </span>
                      <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono">Sections</span>
                    </div>
                    <div className="p-3.5 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center">
                      <span className="text-xl font-bold text-indigo-400 block font-mono">
                        {editingCourse.totalLectures}
                      </span>
                      <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono">Lectures</span>
                    </div>
                    <div className="p-3.5 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center">
                      <span className="text-xl font-bold text-emerald-400 block font-mono">
                        {formatDuration(editingCourse.totalDuration)}
                      </span>
                      <span className="text-[11px] text-stone-500 dark:text-stone-400 uppercase font-mono">Total Duration</span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 flex items-center justify-between gap-4">
                    <div>
                      <h4 className="text-xs font-bold text-stone-800 dark:text-stone-200">
                        Curriculum Structure &amp; Video Assets
                      </h4>
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                        Add sections, arrange lectures, assign Bunny Stream Video IDs, and upload downloadable exercise files.
                      </p>
                    </div>

                    {canEnterCurriculum ? (
                      <Link
                        href={`/admin/content?courseId=${editingCourse.id}`}
                        target="_blank"
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold text-violet-300 bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/50 transition-colors flex items-center gap-1.5 shrink-0"
                      >
                        <span>Edit Curriculum</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    ) : (
                      <div
                        className="px-3.5 py-2 rounded-xl text-xs font-semibold text-stone-400 dark:text-stone-500 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 flex items-center gap-1.5 shrink-0 cursor-not-allowed opacity-50"
                        title="Curriculum capability restricted (content.curriculum.enter required)"
                      >
                        <span>Edit Curriculum</span>
                        <Lock className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-xl dark:bg-[#181824] bg-stone-50/40 border border-dashed dark:border-[#272732] border-stone-200 text-center space-y-2">
                  <BookOpen className="w-8 h-8 text-zinc-600 mx-auto" />
                  <h4 className="text-sm font-semibold text-stone-700 dark:text-stone-300">Curriculum Setup Follows Creation</h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                    Once this course is saved, you can add sections, attach Bunny Stream video IDs, and upload study materials in the Curriculum Content Editor.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: REGIONAL COMMERCE */}
          {builderTab === "commerce" && (
            <div className="space-y-4 animate-fade-in">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    Base Course Price (USD $) {editingCourse && !canEditPricing && "(Pricing Restricted)"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={editingCourse ? !canEditPricing : !canCreate}
                    value={formPriceDollars}
                    onChange={(e) => setFormPriceDollars(e.target.value)}
                    placeholder="0.00 for free"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={editingCourse && !canEditPricing ? "Pricing editing restricted (content.courses.edit_pricing required)" : undefined}
                  />
                  <span className="text-[10px] text-stone-500 dark:text-stone-400 mt-1 block">
                    {parseFloat(formPriceDollars || "0") === 0
                      ? "Free Course — zero-cost enrollment for all students."
                      : "Paid Course — requires wallet balance, direct purchase, or membership allowance."}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    Access Duration (Days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="3650"
                    disabled={editingCourse ? !canEditPricing : !canCreate}
                    value={formAccessDurationDays}
                    onChange={(e) => setFormAccessDurationDays(Number(e.target.value))}
                    placeholder="0 = Lifetime"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-violet-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    title={editingCourse && !canEditPricing ? "Pricing editing restricted (content.courses.edit_pricing required)" : undefined}
                  />
                  <p className="text-[10px] text-stone-400 dark:text-stone-500 mt-1 font-mono">0 represents permanent / lifetime individual access.</p>
                  {/* Preset duration buttons */}
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {[
                      { label: "Lifetime (0)", days: 0 },
                      { label: "30d", days: 30 },
                      { label: "90d", days: 90 },
                      { label: "180d", days: 180 },
                      { label: "1 Year", days: 365 },
                    ].map((preset) => (
                      <button
                        key={preset.days}
                        type="button"
                        disabled={editingCourse ? !canEditPricing : !canCreate}
                        onClick={() => setFormAccessDurationDays(preset.days)}
                        className={`text-[10px] font-mono px-2 py-0.5 rounded border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          formAccessDurationDays === preset.days
                            ? "bg-violet-950 text-violet-300 border-violet-700"
                            : "dark:bg-[#181824] bg-stone-50 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200 hover:text-stone-800 dark:text-stone-200"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Regional Price Overrides */}
              <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 uppercase tracking-wider">
                    Regional Price Overrides
                  </span>
                  <span className="text-[10px] text-stone-500 dark:text-stone-400">
                    Fallback: Base USD price
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-500 dark:text-stone-400 mb-1">
                      Pakistan Override (PKR Rs)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-xs text-stone-400 dark:text-stone-500 font-mono">Rs</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        disabled={editingCourse ? !canEditPricing : !canCreate}
                        value={formPricePKR}
                        onChange={(e) => setFormPricePKR(e.target.value)}
                        placeholder="e.g. 2500"
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 pl-9 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title={editingCourse && !canEditPricing ? "Pricing editing restricted (content.courses.edit_pricing required)" : undefined}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-500 dark:text-stone-400 mb-1">
                      India Override (INR ₹)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-xs text-stone-400 dark:text-stone-500 font-mono">₹</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        disabled={editingCourse ? !canEditPricing : !canCreate}
                        value={formPriceINR}
                        onChange={(e) => setFormPriceINR(e.target.value)}
                        placeholder="e.g. 999"
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 pl-8 text-sm font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        title={editingCourse && !canEditPricing ? "Pricing editing restricted (content.courses.edit_pricing required)" : undefined}
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                  Visitors located in Pakistan or India are automatically charged in their local currency without currency exchange overhead.
                </p>
              </div>
            </div>
          )}

          {/* TAB 5: ACCESS RULES */}
          {builderTab === "access" && (
            <div className="space-y-4 animate-fade-in">
              <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-violet-400" />
                    <h4 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase">
                      Membership Tier Access &amp; Allowance Rules
                    </h4>
                  </div>
                  {canViewMatrix && (
                    <Link
                      href="/admin/access-matrix"
                      target="_blank"
                      className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1 font-semibold"
                    >
                      <span>Configure in Access Matrix</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="font-bold text-stone-800 dark:text-stone-200 block mb-1">Direct Tier Inclusion</span>
                    <p className="text-stone-500 dark:text-stone-400 text-[11px]">
                      When granted direct inclusion for a tier, all active members of that tier can access this course immediately without consuming allowance credits.
                    </p>
                  </div>
                  <div className="p-3 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="font-bold text-stone-800 dark:text-stone-200 block mb-1">Allowance Redemption</span>
                    <p className="text-stone-500 dark:text-stone-400 text-[11px]">
                      When marked allowance-eligible, active subscribers can use their monthly allowance slots to claim access. Revoking restores the allowance slot.
                    </p>
                  </div>
                </div>
              </div>

              {parseFloat(formPriceDollars || "0") === 0 && (
                <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-800/40 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-emerald-300 leading-relaxed">
                    This course is marked <strong>FREE ($0.00)</strong>. Any registered student can enroll at zero cost without consuming membership credits.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* TAB 6: READINESS CHECKLIST */}
          {builderTab === "readiness" && (
            <div className="space-y-4 animate-fade-in">
              <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-3">
                <h4 className="text-xs font-bold text-stone-800 dark:text-stone-200 uppercase tracking-wider flex items-center gap-2">
                  <ListChecks className="w-4 h-4 text-violet-400" />
                  <span>Pre-Publish Readiness Checklist</span>
                </h4>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="text-stone-700 dark:text-stone-300">Course Title Provided</span>
                    {formTitle.trim() ? (
                      <span className="flex items-center gap-1 text-emerald-400 font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-rose-400 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Required
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="text-stone-700 dark:text-stone-300">Description &amp; Syllabus Overview</span>
                    {formDescription.trim() ? (
                      <span className="flex items-center gap-1 text-emerald-400 font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Provided
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-400 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Optional
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="text-stone-700 dark:text-stone-300">Cover Thumbnail Image URL</span>
                    {formThumbnailUrl.trim() ? (
                      <span className="flex items-center gap-1 text-emerald-400 font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Configured
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-400 font-bold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Recommended
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="text-stone-700 dark:text-stone-300">Commerce Pricing &amp; Duration</span>
                    <span className="flex items-center gap-1 text-emerald-400 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />{" "}
                      {parseFloat(formPriceDollars || "0") === 0 ? "Free" : `$${formPriceDollars}`} · {formAccessDurationDays > 0 ? `${formAccessDurationDays}d` : "Lifetime"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                    <span className="text-stone-700 dark:text-stone-300">Curriculum Video Delivery</span>
                    <span className="flex items-center gap-1 text-violet-400 font-bold">
                      <Video className="w-3.5 h-3.5" /> Bunny Stream CDN
                    </span>
                  </div>
                </div>
              </div>

              {/* Course Status Selector */}
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-2">
                  Lifecycle Status
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(["PUBLISHED", "DRAFT", "ARCHIVED"] as const).map((st) => (
                    <label
                      key={st}
                      className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                        formStatus === st
                          ? st === "PUBLISHED"
                            ? "bg-emerald-950/40 border-emerald-500/60"
                            : st === "DRAFT"
                            ? "bg-amber-950/40 border-amber-500/60"
                            : "dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-300"
                          : "dark:bg-[#181824] bg-stone-100 dark:border-[#272732] border-stone-200 opacity-60 hover:opacity-80"
                      }`}
                    >
                      <input
                        type="radio"
                        name="status"
                        disabled={
                          editingCourse
                            ? (st === "PUBLISHED" && !canPublish) ||
                              (st === "DRAFT" && editingCourse.status === "PUBLISHED" && !canPublish) ||
                              (st === "ARCHIVED" && !canArchive)
                            : false
                        }
                        checked={formStatus === st}
                        onChange={() => setFormStatus(st)}
                        className="mt-0.5 accent-violet-600 disabled:cursor-not-allowed"
                      />
                      <div>
                        <span
                          className={`text-xs font-bold block ${
                            st === "PUBLISHED"
                              ? "text-emerald-400"
                              : st === "DRAFT"
                              ? "text-amber-400"
                              : "text-stone-500 dark:text-stone-400"
                          }`}
                        >
                          {st}
                        </span>
                        <span className="text-[10px] text-stone-500 dark:text-stone-400 block mt-0.5 leading-snug">
                          {st === "PUBLISHED"
                            ? "Visible to students on discovery & search"
                            : st === "DRAFT"
                            ? "Hidden from catalog; visible to staff only"
                            : "Archived & retired"}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Builder Step Navigation & Form Actions */}
          <div className="flex items-center justify-between pt-4 border-t dark:border-[#272732] border-stone-200">
            <div>
              {builderTab !== "metadata" && (
                <button
                  type="button"
                  onClick={() => {
                    const tabs = ["metadata", "media", "curriculum", "commerce", "access", "readiness"] as const;
                    const idx = tabs.indexOf(builderTab);
                    if (idx > 0) setBuilderTab(tabs[idx - 1]);
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-white dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Previous Step</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="px-4 py-2 text-xs font-medium text-stone-500 dark:text-stone-400 hover:text-white dark:bg-[#12121a] bg-stone-50 dark:hover:bg-[#181824] hover:bg-stone-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>

              {builderTab !== "readiness" ? (
                <button
                  type="button"
                  onClick={() => {
                    const tabs = ["metadata", "media", "curriculum", "commerce", "access", "readiness"] as const;
                    const idx = tabs.indexOf(builderTab);
                    if (idx < tabs.length - 1) setBuilderTab(tabs[idx + 1]);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-violet-300 bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : null}

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !formTitle.trim() ||
                  !(editingCourse ? (canEditMeta || canEditPricing || canPublish || canArchive) : canCreate)
                }
                title={
                  !(editingCourse ? (canEditMeta || canEditPricing || canPublish || canArchive) : canCreate)
                    ? editingCourse ? "Course editing restricted" : "Course creation restricted (content.courses.create required)"
                    : undefined
                }
                className="px-5 py-2 text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-xl shadow-lg shadow-violet-600/25 transition-all flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingCourse ? "Save Course" : "Create Course"}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Course Strict Confirmation Modal */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteCourse}
        title="Delete Course?"
        description={`Are you sure you want to permanently delete "${deleteTarget?.title}"?`}
        itemsList={[
          "All sections in this course",
          "All lectures and attached study resources",
          "Student progress records and resume timestamps",
          "Student bookmarks and personal lecture notes",
        ]}
        confirmLabel="Permanently Delete Course"
        isDestructive={true}
        isLoading={isDeleting}
      />
    </div>
  );
}
