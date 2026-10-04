"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Compass,
  Plus,
  Trash2,
  Edit2,
  ArrowUp,
  ArrowDown,
  BookOpen,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Layers,
  Sparkles,
  Shield,
  Cpu,
  Code2,
  Cloud,
  Database,
  Terminal,
  Lock,
  X,
  Save,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface TrackCourseItem {
  id: string;
  courseId: string;
  sortOrder: number;
  course: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl?: string | null;
    status: string;
    priceMinor: number;
    currency: string;
  };
}

interface LearningTrack {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
  displayOrder: number;
  isActive: boolean;
  trackCourses: TrackCourseItem[];
}

interface CourseOption {
  id: string;
  title: string;
  slug: string;
  status: string;
}

export default function AdminTracksPage() {
  const { can } = useAdminPermissions();
  const { success, error } = useToast();
  const [tracks, setTracks] = useState<LearningTrack[]>([]);
  const [allCourses, setAllCourses] = useState<CourseOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("Compass");
  const [color, setColor] = useState("violet");
  const [isActive, setIsActive] = useState(true);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [courseSearch, setCourseSearch] = useState("");

  const loadData = async () => {
    try {
      setIsLoading(true);
      const [tracksRes, coursesRes] = await Promise.all([
        fetch("/api/admin/tracks"),
        fetch("/api/courses?all=true"),
      ]);

      if (tracksRes.ok) {
        const data = await tracksRes.json();
        setTracks(data.tracks || []);
      }

      if (coursesRes.ok) {
        const data = await coursesRes.json();
        setAllCourses(data.courses || []);
      }
    } catch {
      error("Failed to load tracks data.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingTrackId(null);
    setTitle("");
    setSlug("");
    setDescription("");
    setIcon("Compass");
    setColor("violet");
    setIsActive(true);
    setSelectedCourseIds([]);
    setCourseSearch("");
    setModalOpen(true);
  };

  const openEditModal = (track: LearningTrack) => {
    setEditingTrackId(track.id);
    setTitle(track.title);
    setSlug(track.slug);
    setDescription(track.description || "");
    setIcon(track.icon || "Compass");
    setColor(track.color || "violet");
    setIsActive(track.isActive);
    setSelectedCourseIds(track.trackCourses.map((tc) => tc.courseId));
    setCourseSearch("");
    setModalOpen(true);
  };

  const handleSaveTrack = async () => {
    if (!title.trim()) {
      error("Track title is required.");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        title: title.trim(),
        slug: slug.trim() || undefined,
        description: description.trim() || null,
        icon: icon.trim() || null,
        color: color.trim() || null,
        isActive,
        courseIds: selectedCourseIds,
      };

      const url = editingTrackId ? `/api/admin/tracks/${editingTrackId}` : "/api/admin/tracks";
      const method = editingTrackId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        success(editingTrackId ? "Track updated successfully!" : "Track created successfully!");
        setModalOpen(false);
        loadData();
      } else {
        const data = await res.json();
        error(data.error || "Failed to save track.");
      }
    } catch {
      error("Network error while saving track.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTrack = async (id: string, trackTitle: string) => {
    if (!confirm(`Are you sure you want to delete track "${trackTitle}"? This will not delete the underlying courses.`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/tracks/${id}`, { method: "DELETE" });
      if (res.ok) {
        success("Track deleted successfully!");
        setTracks((prev) => prev.filter((t) => t.id !== id));
      } else {
        const data = await res.json();
        error(data.error || "Failed to delete track.");
      }
    } catch {
      error("Failed to delete track.");
    }
  };

  const handleToggleActive = async (track: LearningTrack) => {
    try {
      const nextActive = !track.isActive;
      const res = await fetch(`/api/admin/tracks/${track.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });

      if (res.ok) {
        setTracks((prev) =>
          prev.map((t) => (t.id === track.id ? { ...t, isActive: nextActive } : t))
        );
        success(`Track ${nextActive ? "activated" : "deactivated"}.`);
      } else {
        error("Failed to update track status.");
      }
    } catch {
      error("Failed to toggle track status.");
    }
  };

  const handleMoveTrack = async (index: number, direction: "UP" | "DOWN") => {
    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= tracks.length) return;

    const reordered = [...tracks];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setTracks(reordered);

    // Save display orders
    try {
      await Promise.all(
        reordered.map((t, idx) =>
          fetch(`/api/admin/tracks/${t.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ displayOrder: idx }),
          })
        )
      );
    } catch {
      error("Failed to persist track order.");
    }
  };

  const handleAddCourseToSelection = (courseId: string) => {
    if (!selectedCourseIds.includes(courseId)) {
      setSelectedCourseIds((prev) => [...prev, courseId]);
    }
  };

  const handleRemoveCourseFromSelection = (courseId: string) => {
    setSelectedCourseIds((prev) => prev.filter((id) => id !== courseId));
  };

  const handleMoveCourseInSelection = (index: number, direction: "UP" | "DOWN") => {
    const targetIndex = direction === "UP" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= selectedCourseIds.length) return;

    const list = [...selectedCourseIds];
    const [item] = list.splice(index, 1);
    list.splice(targetIndex, 0, item);
    setSelectedCourseIds(list);
  };

  const availableFilteredCourses = allCourses.filter(
    (c) =>
      !selectedCourseIds.includes(c.id) &&
      (!courseSearch.trim() || c.title.toLowerCase().includes(courseSearch.toLowerCase()))
  );

  return (
    <div className="space-y-8 pb-12 max-w-6xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
            <Compass className="w-3.5 h-3.5" />
            <span>Curriculum Architecture</span>
          </div>
          <h1 className="text-2xl font-bold text-zinc-100 mt-1">Specialized Learning Tracks</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Curate ordered multi-course mastery tracks (e.g. Red Teaming, Production ML, Cloud Architecture).
          </p>
        </div>

        {can("tracks.manage") && (
          <button
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 transition-colors flex items-center gap-1.5 cursor-pointer shadow-lg shadow-violet-600/25 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create New Track</span>
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <div className="h-24 rounded-2xl bg-zinc-900 animate-pulse" />
          <div className="h-24 rounded-2xl bg-zinc-900 animate-pulse" />
          <div className="h-24 rounded-2xl bg-zinc-900 animate-pulse" />
        </div>
      ) : tracks.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-zinc-900/40 border border-zinc-800/80 space-y-4">
          <Compass className="w-12 h-12 text-zinc-600 mx-auto" />
          <div>
            <h3 className="text-base font-bold text-zinc-200">No Learning Tracks Configured</h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
              Learning tracks group courses into sequential, high-impact career curriculums for students.
            </p>
          </div>
          {can("tracks.manage") && (
            <button
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 transition-colors"
            >
              Create Your First Track
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {tracks.map((track, idx) => (
            <div
              key={track.id}
              className={`p-5 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-5 ${
                track.isActive
                  ? "bg-zinc-950/80 border-zinc-800/90"
                  : "bg-zinc-950/30 border-zinc-850 opacity-60"
              }`}
            >
              <div className="flex items-start gap-4">
                {/* Reorder Buttons */}
                <div className="flex flex-col gap-1 shrink-0 mt-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveTrack(idx, "UP")}
                    className="p-1 rounded-md bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-300 transition-colors cursor-pointer"
                    title="Move Up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === tracks.length - 1}
                    onClick={() => handleMoveTrack(idx, "DOWN")}
                    className="p-1 rounded-md bg-zinc-900 hover:bg-zinc-800 disabled:opacity-30 text-zinc-300 transition-colors cursor-pointer"
                    title="Move Down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[11px] font-mono font-bold text-violet-400">
                      {idx + 1}
                    </span>
                    <h3 className="text-base font-bold text-zinc-100">{track.title}</h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-400 border border-zinc-800">
                      /{track.slug}
                    </span>
                    <button
                      onClick={() => handleToggleActive(track)}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                        track.isActive
                          ? "bg-emerald-950/60 text-emerald-400 border-emerald-800/50"
                          : "bg-zinc-900 text-zinc-500 border-zinc-800"
                      }`}
                    >
                      {track.isActive ? "ACTIVE" : "INACTIVE"}
                    </button>
                  </div>

                  {track.description && (
                    <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
                      {track.description}
                    </p>
                  )}

                  {/* Course Preview Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2">
                    <span className="text-[11px] font-mono text-zinc-400 mr-1 flex items-center gap-1">
                      <BookOpen className="w-3 h-3 text-violet-400" />
                      <span>{track.trackCourses.length} Courses:</span>
                    </span>
                    {track.trackCourses.length === 0 ? (
                      <span className="text-[11px] text-zinc-400 italic">No courses assigned yet</span>
                    ) : (
                      track.trackCourses.map((tc, tcIdx) => (
                        <span
                          key={tc.id}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-300 font-mono flex items-center gap-1"
                        >
                          <span className="text-violet-400 font-bold">{tcIdx + 1}.</span>
                          <span className="truncate max-w-[180px]">{tc.course?.title || tc.courseId}</span>
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              {can("tracks.manage") && (
                <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                  <button
                    onClick={() => openEditModal(track)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Edit Track</span>
                  </button>
                  <button
                    onClick={() => handleDeleteTrack(track.id, track.title)}
                    className="p-2 rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-zinc-900 transition-colors cursor-pointer"
                    title="Delete track"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Track Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-zinc-950 border border-zinc-800 rounded-3xl max-w-2xl w-full p-6 sm:p-7 space-y-6 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-violet-950/60 border border-violet-800/50 text-violet-400">
                  <Compass className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-zinc-100">
                    {editingTrackId ? "Edit Specialized Track" : "Create Specialized Track"}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Define curriculum track metadata and sequential course assignments.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-zinc-300">Track Title *</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (!editingTrackId && !slug) {
                        setSlug(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, "-")
                            .replace(/^-+|-+$/g, "")
                        );
                      }
                    }}
                    placeholder="e.g. Advanced Offensive Red Teaming"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300">URL Slug</label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="e.g. offensive-red-teaming"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 font-mono focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-zinc-300">Theme / Color</label>
                  <select
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-200 focus:outline-none focus:border-violet-500"
                  >
                    <option value="violet">Violet / Purple</option>
                    <option value="emerald">Emerald / Green</option>
                    <option value="indigo">Indigo / Blue</option>
                    <option value="amber">Amber / Orange</option>
                    <option value="rose">Rose / Red</option>
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-zinc-300">Track Description</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Comprehensive multi-course path taking learners from fundamentals to elite proficiency..."
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="flex items-center gap-2 sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500 border-zinc-700 bg-zinc-900 cursor-pointer"
                    />
                    <span>Active and Visible to Students</span>
                  </label>
                </div>
              </div>

              {/* Course Assignment Section */}
              <div className="border-t border-zinc-800 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                    <BookOpen className="w-3.5 h-3.5 text-violet-400" />
                    <span>Assigned Courses ({selectedCourseIds.length})</span>
                  </h4>
                  <span className="text-[11px] text-zinc-400">Order from first to final course</span>
                </div>

                {/* Selected Ordered Courses */}
                {selectedCourseIds.length === 0 ? (
                  <div className="p-4 rounded-xl bg-zinc-900/40 border border-dashed border-zinc-800 text-center text-xs text-zinc-400">
                    No courses added yet. Select courses from the list below.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedCourseIds.map((cId, idx) => {
                      const courseObj = allCourses.find((c) => c.id === cId);
                      return (
                        <div
                          key={cId}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-200"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-5 h-5 rounded-md bg-zinc-800 flex items-center justify-center text-[10px] font-mono font-bold text-violet-400">
                              {idx + 1}
                            </span>
                            <span className="font-medium text-zinc-100">
                              {courseObj?.title || cId}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveCourseInSelection(idx, "UP")}
                              className="p-1 rounded bg-zinc-800 hover:bg-zinc-750 disabled:opacity-30 text-zinc-300"
                              title="Move Earlier"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === selectedCourseIds.length - 1}
                              onClick={() => handleMoveCourseInSelection(idx, "DOWN")}
                              className="p-1 rounded bg-zinc-800 hover:bg-zinc-750 disabled:opacity-30 text-zinc-300"
                              title="Move Later"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveCourseFromSelection(cId)}
                              className="p-1 rounded text-zinc-500 hover:text-rose-400 ml-1"
                              title="Remove from track"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Available Courses Pool */}
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-zinc-400 uppercase">
                      Add Courses to Track:
                    </span>
                    <input
                      type="text"
                      placeholder="Filter courses..."
                      value={courseSearch}
                      onChange={(e) => setCourseSearch(e.target.value)}
                      className="bg-zinc-900 border border-zinc-800 px-2.5 py-1 rounded-lg text-xs text-zinc-200 w-44 focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div className="max-h-36 overflow-y-auto space-y-1.5 p-2 bg-zinc-900/40 rounded-xl border border-zinc-800/80">
                    {availableFilteredCourses.length === 0 ? (
                      <div className="text-center py-2 text-xs text-zinc-400">
                        {allCourses.length === 0
                          ? "No courses available"
                          : "All matching courses have been added"}
                      </div>
                    ) : (
                      availableFilteredCourses.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-zinc-950/60 hover:bg-zinc-900 border border-zinc-850 text-xs transition-colors"
                        >
                          <span className="text-zinc-200 truncate max-w-[320px]">{c.title}</span>
                          <button
                            type="button"
                            onClick={() => handleAddCourseToSelection(c.id)}
                            className="px-2 py-0.5 rounded bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/40 text-violet-300 text-[10px] font-bold cursor-pointer"
                          >
                            + Add
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-800 pt-4 flex items-center justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-zinc-200 bg-zinc-900 hover:bg-zinc-850 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveTrack}
                disabled={isSaving}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer shadow-lg shadow-violet-600/25"
              >
                {isSaving ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>{editingTrackId ? "Save Changes" : "Create Track"}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
