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
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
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

  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modal states
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);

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
  const [formAccessDurationDays, setFormAccessDurationDays] = useState(90);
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
    setFormAccessDurationDays(course.accessDurationDays || 90);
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

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: formTitle.trim(),
          slug: formSlug.trim() || undefined,
          description: formDescription.trim() || null,
          category: formCategory.trim() || null,
          tags: formTags.trim() || null,
          thumbnailUrl: formThumbnailUrl.trim() || null,
          priceMinor: Math.round(parseFloat(formPriceDollars || "0") * 100),
          pricePKRMinor: formPricePKR.trim() ? Math.round(parseFloat(formPricePKR.trim()) * 100) : null,
          priceINRMinor: formPriceINR.trim() ? Math.round(parseFloat(formPriceINR.trim()) * 100) : null,
          accessDurationDays: Number(formAccessDurationDays) || 90,
          status: formStatus,
        }),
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
          <h1 className="text-2xl font-bold text-zinc-100">Course Management</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Create, edit, organize and archive learning courses.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/access-matrix"
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-violet-400 border border-violet-500/30 font-semibold text-xs rounded-xl shadow-md transition-all active:scale-95"
          >
            <Layers className="w-4 h-4 text-violet-400" />
            <span>Access Matrix</span>
          </Link>

          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-zinc-950 font-semibold text-xs rounded-xl shadow-lg shadow-amber-600/20 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Course</span>
          </button>
        </div>
      </div>

      {/* Courses List */}
      {isLoading ? (
        <div className="text-center py-20 text-xs text-zinc-500 font-mono">
          Loading courses...
        </div>
      ) : courses.length === 0 ? (
        <div className="text-center py-16 bg-zinc-900/30 border border-dashed border-zinc-800 rounded-2xl p-8 space-y-3">
          <Layers className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-base font-medium text-zinc-300">No courses yet.</h3>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            Click &quot;New Course&quot; above to create your first learning course.
          </p>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg"
          >
            Create your first course
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((course) => (
            <div
              key={course.id}
              className="p-5 rounded-xl bg-zinc-900/70 border border-zinc-800 hover:border-zinc-700/80 transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
            >
              {/* Left Info */}
              <div className="flex items-start gap-4 min-w-0 flex-1">
                <div className="w-20 h-14 rounded-lg bg-zinc-950 border border-zinc-800 overflow-hidden shrink-0 flex items-center justify-center">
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
                    <h3 className="font-semibold text-sm sm:text-base text-zinc-100 truncate">
                      {course.title}
                    </h3>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                        course.status === "PUBLISHED"
                          ? "bg-emerald-950/60 border-emerald-800/40 text-emerald-400"
                          : course.status === "DRAFT"
                          ? "bg-amber-950/60 border-amber-800/40 text-amber-400"
                          : "bg-zinc-800 border-zinc-700 text-zinc-400"
                      }`}
                    >
                      {course.status}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-400 line-clamp-1">
                    {course.description || "No description provided."}
                  </p>

                  {/* Normalized Course Tags */}
                  {course.courseTags && course.courseTags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {course.courseTags.map((tag) => (
                        <span
                          key={tag.id}
                          className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-violet-950/60 border border-violet-800/40 text-violet-300"
                        >
                          #{tag.name}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-3 text-[11px] text-zinc-500 font-mono">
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
                <button
                  onClick={() => handleTogglePublish(course)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 border ${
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

                <Link
                  href={`/admin/content?courseId=${course.id}`}
                  className="px-3 py-1.5 text-xs font-medium text-amber-300 bg-amber-950/40 border border-amber-600/30 hover:bg-amber-950/70 rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <FolderTree className="w-3.5 h-3.5" />
                  <span>Curriculum</span>
                </Link>

                <Link
                  href={`/courses/${course.slug}`}
                  target="_blank"
                  className="p-1.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors"
                  title="Preview Course"
                >
                  <Eye className="w-4 h-4" />
                </Link>

                <button
                  onClick={() => openEditModal(course)}
                  className="p-1.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors"
                  title="Edit Settings"
                >
                  <Edit className="w-4 h-4" />
                </button>

                <button
                  onClick={() => handleToggleArchive(course)}
                  className="p-1.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors"
                  title={course.status === "ARCHIVED" ? "Restore" : "Archive"}
                >
                  {course.status === "ARCHIVED" ? (
                    <RotateCcw className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Archive className="w-4 h-4" />
                  )}
                </button>

                <button
                  onClick={() => setDeleteTarget(course)}
                  className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 rounded-lg transition-colors"
                  title="Delete Course"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Course Modal */}
      <Modal
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        title={editingCourse ? "Edit Course" : "Create New Course"}
        description="Configure metadata, category, and access status for this course."
      >
        <form onSubmit={handleSaveCourse} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Course Title *
            </label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. Complete Ethical Hacking Course"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              URL Slug (Optional)
            </label>
            <input
              type="text"
              value={formSlug}
              onChange={(e) => setFormSlug(e.target.value)}
              placeholder="e.g. complete-ethical-hacking"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Brief course overview..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Category
              </label>
              <input
                type="text"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                placeholder="e.g. Cybersecurity"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Course Tags (Filter Chips &amp; Search)
              </label>

              {/* Assigned Tags List */}
              <div className="flex flex-wrap items-center gap-1.5 min-h-[38px] p-2 bg-zinc-950 border border-zinc-800 rounded-lg mb-2">
                {assignedTags.length === 0 ? (
                  <span className="text-xs text-zinc-500">No tags assigned to this course yet.</span>
                ) : (
                  assignedTags.map((tag) => (
                    <span
                      key={tag.id}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-medium bg-violet-950/60 border border-violet-800/50 text-violet-300"
                    >
                      <span>#{tag.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag.id)}
                        disabled={isTagActionLoading}
                        className="hover:text-rose-400 text-zinc-400 ml-0.5 cursor-pointer disabled:opacity-50"
                        title={`Remove ${tag.name}`}
                      >
                        ×
                      </button>
                    </span>
                  ))
                )}
              </div>

              {/* Tag Selector & Inline Creator */}
              <div className="flex items-center gap-2">
                {/* Select from existing tags */}
                {allTags.filter((t) => !assignedTags.some((at) => at.id === t.id)).length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) handleAssignTag(e.target.value);
                    }}
                    disabled={isTagActionLoading}
                    className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:border-violet-500 cursor-pointer disabled:opacity-50"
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

                {/* Inline new tag input */}
                <div className="flex items-center gap-1 flex-1">
                  <input
                    type="text"
                    value={newTagNameInput}
                    onChange={(e) => setNewTagNameInput(e.target.value)}
                    placeholder="Create new tag..."
                    disabled={isTagActionLoading}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-500 disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={handleCreateAndAssignTag}
                    disabled={!newTagNameInput.trim() || isTagActionLoading}
                    className="px-2.5 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Thumbnail Image URL
            </label>
            <input
              type="url"
              value={formThumbnailUrl}
              onChange={(e) => setFormThumbnailUrl(e.target.value)}
              placeholder="https://example.com/thumbnail.jpg"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Course Price (USD $)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={formPriceDollars}
                onChange={(e) => setFormPriceDollars(e.target.value)}
                placeholder="0.00 for free"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
              />
              <span className="text-[10px] text-zinc-500 mt-0.5 block">
                0.00 = Free course (or uses 1 free allowance slot).
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Access Duration (Days)
              </label>
              <input
                type="number"
                min="1"
                max="3650"
                value={formAccessDurationDays}
                onChange={(e) => setFormAccessDurationDays(Number(e.target.value))}
                placeholder="90"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 transition-colors"
              />
              <span className="text-[10px] text-zinc-500 mt-0.5 block">
                Default: 90 days access from enrollment.
              </span>
            </div>
          </div>

          {/* Regional Price Overrides */}
          <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                Regional Price Overrides (Optional)
              </span>
              <span className="text-[10px] text-zinc-500">
                Fallback: USD default price
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Pakistan Price (PKR Rs)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-zinc-500 font-mono">Rs</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={formPricePKR}
                    onChange={(e) => setFormPricePKR(e.target.value)}
                    placeholder="e.g. 2500"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 pl-9 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-500 transition-colors"
                  />
                </div>
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  Leave blank to use default USD price.
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  India Price (INR ₹)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-zinc-500 font-mono">₹</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={formPriceINR}
                    onChange={(e) => setFormPriceINR(e.target.value)}
                    placeholder="e.g. 999"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 pl-8 text-sm font-mono text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 transition-colors"
                  />
                </div>
                <span className="text-[10px] text-zinc-500 mt-0.5 block">
                  Leave blank to use default USD price.
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Status
            </label>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              {(["PUBLISHED", "DRAFT", "ARCHIVED"] as const).map((st) => (
                <label key={st} className="flex items-center gap-2 cursor-pointer text-xs">
                  <input
                    type="radio"
                    name="status"
                    checked={formStatus === st}
                    onChange={() => setFormStatus(st)}
                    className="accent-amber-500"
                  />
                  <span className={st === "PUBLISHED" ? "text-emerald-400 font-medium" : "text-zinc-300"}>
                    {st === "PUBLISHED"
                      ? "PUBLISHED (Visible to students)"
                      : st === "DRAFT"
                      ? "DRAFT (Hidden)"
                      : "ARCHIVED"}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg flex items-center gap-2"
            >
              {isSubmitting ? "Saving..." : "Save Course"}
            </button>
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
