"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  FileText,
  Upload,
  Edit,
  Trash2,
  Play,
  Pause,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Plus,
  Search,
  Download,
  AlertTriangle,
  Film,
  Languages,
  X,
  ArrowLeft,
  Save,
  Check,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import {
  COMMON_SUBTITLE_LANGUAGES,
  parseAndValidateSubtitle,
  serializeToWebVtt,
  formatVttTimestamp,
  parseTimestampToSeconds,
  SubtitleCue,
} from "@/lib/subtitles";
import {
  SharedBunnyGuidModal,
  SharedLectureItem,
} from "@/components/admin/SharedBunnyGuidModal";

export interface SubtitleTrackItem {
  srclang: string;
  label: string;
}

export interface LectureSubtitlesModalProps {
  isOpen: boolean;
  onClose: () => void;
  lectureId: string;
  lectureTitle: string;
  bunnyVideoId?: string | null;
  canManageSubtitles: boolean;
}

type ModalView = "list" | "upload" | "editor" | "preview";

export function LectureSubtitlesModal({
  isOpen,
  onClose,
  lectureId,
  lectureTitle,
  bunnyVideoId,
  canManageSubtitles,
}: LectureSubtitlesModalProps) {
  const { success, error } = useToast();

  const [currentView, setCurrentView] = useState<ModalView>("list");
  const [isLoading, setIsLoading] = useState(false);
  const [tracks, setTracks] = useState<SubtitleTrackItem[]>([]);
  const [isShared, setIsShared] = useState(false);
  const [sharedCount, setSharedCount] = useState(1);
  const [affectedLectures, setAffectedLectures] = useState<SharedLectureItem[]>([]);
  const [confirmationToken, setConfirmationToken] = useState("");

  // Upload state
  const [selectedLanguage, setSelectedLanguage] = useState("en");
  const [customLanguage, setCustomLanguage] = useState("");
  const [trackLabel, setTrackLabel] = useState("English");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [rawTextContent, setRawTextContent] = useState("");
  const [inputMode, setInputMode] = useState<"file" | "text">("file");
  const [isSubmittingUpload, setIsSubmittingUpload] = useState(false);

  // Editor state
  const [editingSrclang, setEditingSrclang] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState<string>("");
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [initialCuesSnapshot, setInitialCuesSnapshot] = useState("");
  const [cueSearchQuery, setCueSearchQuery] = useState("");
  const [isLoadingCues, setIsLoadingCues] = useState(false);
  const [isSavingCues, setIsSavingCues] = useState(false);

  // Unsaved Changes Protection state
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const [pendingDiscardTarget, setPendingDiscardTarget] = useState<"close" | "list">("close");

  const isEditorDirty = currentView === "editor" && initialCuesSnapshot !== "" && JSON.stringify(cues) !== initialCuesSnapshot;
  const isUploadDirty = currentView === "upload" && (uploadFile !== null || rawTextContent.trim() !== "");
  const hasUnsavedChanges = isEditorDirty || isUploadDirty;

  const handleAttemptClose = () => {
    if (hasUnsavedChanges) {
      setPendingDiscardTarget("close");
      setIsDiscardDialogOpen(true);
    } else {
      onClose();
    }
  };

  const handleNavigateBackToList = () => {
    if (hasUnsavedChanges) {
      setPendingDiscardTarget("list");
      setIsDiscardDialogOpen(true);
    } else {
      setCurrentView("list");
    }
  };

  const handleConfirmDiscard = () => {
    setIsDiscardDialogOpen(false);
    setUploadFile(null);
    setRawTextContent("");
    setInitialCuesSnapshot("");
    if (pendingDiscardTarget === "close") {
      onClose();
    } else {
      setCurrentView("list");
    }
  };

  // Delete Track state
  const [trackToDelete, setTrackToDelete] = useState<SubtitleTrackItem | null>(null);
  const [isDeletingTrack, setIsDeletingTrack] = useState(false);

  // Shared GUID Warning Modal state
  const [isSharedWarningOpen, setIsSharedWarningOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    type: "upload" | "replace" | "delete";
    data?: any;
  } | null>(null);

  // Fetch track listing
  const fetchTracks = async () => {
    if (!lectureId || !bunnyVideoId) return;
    try {
      setIsLoading(true);
      const res = await fetch(`/api/admin/curriculum/lectures/${lectureId}/subtitles`);
      if (res.ok) {
        const data = await res.json();
        setTracks(data.captions || []);
        setIsShared(Boolean(data.isShared));
        setSharedCount(data.sharedCount || 1);
        setAffectedLectures(data.affectedLectures || []);
        setConfirmationToken(data.confirmationToken || "");
      } else {
        const err = await res.json().catch(() => ({}));
        error(err.error || "Failed to load subtitle tracks");
      }
    } catch {
      error("Network error fetching subtitle tracks");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && lectureId && bunnyVideoId) {
      setCurrentView("list");
      fetchTracks();
    }
  }, [isOpen, lectureId, bunnyVideoId]);

  // Handle language change in upload form
  const handleLanguageSelect = (langCode: string) => {
    setSelectedLanguage(langCode);
    const found = COMMON_SUBTITLE_LANGUAGES.find((l) => l.code === langCode);
    if (found) {
      setTrackLabel(found.label);
    } else {
      setTrackLabel(langCode.toUpperCase());
    }
  };

  // Open Editor for a specific track
  const handleOpenEditor = async (track: SubtitleTrackItem) => {
    setEditingSrclang(track.srclang);
    setEditingLabel(track.label);
    setCues([]);
    setInitialCuesSnapshot("");
    setCueSearchQuery("");
    setCurrentView("editor");

    try {
      setIsLoadingCues(true);
      const res = await fetch(
        `/api/admin/curriculum/lectures/${lectureId}/subtitles?srclang=${encodeURIComponent(
          track.srclang
        )}`
      );
      if (res.ok) {
        const data = await res.json();
        const loadedCues = data.cues || [];
        setCues(loadedCues);
        setInitialCuesSnapshot(JSON.stringify(loadedCues));
      } else {
        const err = await res.json().catch(() => ({}));
        error(err.error || "Failed to load subtitle cues for editing");
        setCurrentView("list");
      }
    } catch {
      error("Network error loading subtitle cues");
      setCurrentView("list");
    } finally {
      setIsLoadingCues(false);
    }
  };

  // Execute Upload
  const executeUpload = async (options: {
    confirmShared?: boolean;
    token?: string;
  } = {}) => {
    const finalSrclang = (selectedLanguage === "other" ? customLanguage : selectedLanguage).trim().toLowerCase();
    if (!finalSrclang) {
      error("Please provide a valid language code.");
      return;
    }

    let subtitleTextToUpload = "";

    if (inputMode === "file") {
      if (!uploadFile) {
        error("Please select a .vtt or .srt file to upload.");
        return;
      }
      subtitleTextToUpload = await uploadFile.text();
    } else {
      if (!rawTextContent.trim()) {
        error("Please paste or enter subtitle text.");
        return;
      }
      subtitleTextToUpload = rawTextContent;
    }

    // Client-side pre-validation
    const validation = parseAndValidateSubtitle(subtitleTextToUpload);
    if (!validation.valid || !validation.parsed) {
      error(`Validation failed: ${validation.errors.join("; ")}`);
      return;
    }

    try {
      setIsSubmittingUpload(true);
      const res = await fetch(`/api/admin/curriculum/lectures/${lectureId}/subtitles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          srclang: finalSrclang,
          label: trackLabel.trim() || finalSrclang.toUpperCase(),
          vttContent: validation.parsed.vttContent,
          confirmShared: Boolean(options.confirmShared),
          confirmationToken: options.token || confirmationToken,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data.code === "SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED") {
        // Trigger shared GUID confirmation modal
        setAffectedLectures(data.affectedLectures || []);
        setConfirmationToken(data.confirmationToken || "");
        setPendingAction({
          type: "upload",
          data: { srclang: finalSrclang, label: trackLabel, vttContent: validation.parsed.vttContent },
        });
        setIsSharedWarningOpen(true);
        return;
      }

      if (res.ok) {
        success(`Subtitle track (${finalSrclang.toUpperCase()}) uploaded successfully.`);
        setUploadFile(null);
        setRawTextContent("");
        setCurrentView("list");
        await fetchTracks();
      } else {
        error(data.error || "Failed to upload subtitle track.");
      }
    } catch {
      error("Network error during subtitle upload.");
    } finally {
      setIsSubmittingUpload(false);
    }
  };

  // Save changes from Editor
  const handleSaveEditorChanges = async (options: {
    confirmShared?: boolean;
    token?: string;
  } = {}) => {
    if (!editingSrclang || cues.length === 0) return;

    // Validate cues
    for (let i = 0; i < cues.length; i++) {
      if (cues[i].endTime < cues[i].startTime) {
        error(`Cue #${i + 1} has invalid timing (end time is before start time).`);
        return;
      }
    }

    const vttContent = serializeToWebVtt(cues);

    try {
      setIsSavingCues(true);
      const res = await fetch(`/api/admin/curriculum/lectures/${lectureId}/subtitles`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          srclang: editingSrclang,
          label: editingLabel,
          vttContent,
          confirmShared: Boolean(options.confirmShared),
          confirmationToken: options.token || confirmationToken,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data.code === "SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED") {
        setAffectedLectures(data.affectedLectures || []);
        setConfirmationToken(data.confirmationToken || "");
        setPendingAction({ type: "replace" });
        setIsSharedWarningOpen(true);
        return;
      }

      if (res.ok) {
        success("Subtitle cues saved and synchronized to Bunny CDN!");
        setInitialCuesSnapshot(JSON.stringify(cues));
        setCurrentView("list");
        await fetchTracks();
      } else {
        error(data.error || "Failed to save subtitle edits.");
      }
    } catch {
      error("Network error saving subtitle cues.");
    } finally {
      setIsSavingCues(false);
    }
  };

  // Execute Track Deletion
  const executeDelete = async (
    track: SubtitleTrackItem,
    options: { confirmShared?: boolean; token?: string } = {}
  ) => {
    try {
      setIsDeletingTrack(true);
      const queryParams = new URLSearchParams({
        srclang: track.srclang,
        ...(options.confirmShared ? { confirmShared: "true" } : {}),
        ...(options.token ? { confirmationToken: options.token } : {}),
      });

      const res = await fetch(
        `/api/admin/curriculum/lectures/${lectureId}/subtitles?${queryParams.toString()}`,
        { method: "DELETE" }
      );

      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data.code === "SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED") {
        setTrackToDelete(null);
        setAffectedLectures(data.affectedLectures || []);
        setConfirmationToken(data.confirmationToken || "");
        setPendingAction({ type: "delete", data: track });
        setIsSharedWarningOpen(true);
        return;
      }

      if (res.ok) {
        success(`Subtitle track (${track.srclang.toUpperCase()}) deleted.`);
        setTrackToDelete(null);
        await fetchTracks();
      } else {
        error(data.error || "Failed to delete subtitle track.");
      }
    } catch {
      error("Network error deleting subtitle track.");
    } finally {
      setIsDeletingTrack(false);
    }
  };

  // Handle Shared Confirmation Modal Callback
  const handleSharedGuidConfirm = async (token: string) => {
    setIsSharedWarningOpen(false);
    if (!pendingAction) return;

    if (pendingAction.type === "upload") {
      await executeUpload({ confirmShared: true, token });
    } else if (pendingAction.type === "replace") {
      await handleSaveEditorChanges({ confirmShared: true, token });
    } else if (pendingAction.type === "delete" && pendingAction.data) {
      await executeDelete(pendingAction.data, { confirmShared: true, token });
    }
    setPendingAction(null);
  };

  // Filtered cues in editor
  const filteredCues = useMemo(() => {
    if (!cueSearchQuery.trim()) return cues;
    const q = cueSearchQuery.toLowerCase();
    return cues.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        c.startTimeStr.includes(q) ||
        c.endTimeStr.includes(q)
    );
  }, [cues, cueSearchQuery]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleAttemptClose}
        title={`Video Captions & Subtitles — ${lectureTitle}`}
        description="Manage multi-language WebVTT/SRT caption tracks on Bunny Stream CDN."
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4">
          {/* Header Bar & Shared GUID Notice */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 text-xs">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-violet-400" />
              <span className="font-mono text-stone-500 dark:text-stone-400">
                Bunny GUID: <strong className="text-stone-800 dark:text-stone-200">{bunnyVideoId || "None"}</strong>
              </span>
            </div>

            {isShared && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-950/50 border border-amber-600/50 text-amber-300 font-semibold text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>Linked to {sharedCount} Lectures (Shared Asset)</span>
              </div>
            )}
          </div>

          {/* VIEW: TRACK LIST */}
          {currentView === "list" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="text-xs text-stone-500 dark:text-stone-400">
                  <span>Available Caption Tracks ({tracks.length})</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchTracks}
                    disabled={isLoading}
                    className="p-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200 transition-colors"
                    title="Refresh track list"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                  </button>

                  {canManageSubtitles && (
                    <button
                      type="button"
                      onClick={() => {
                        setUploadFile(null);
                        setRawTextContent("");
                        setSelectedLanguage("en");
                        setTrackLabel("English");
                        setCurrentView("upload");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-sm"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Upload Subtitle Track</span>
                    </button>
                  )}
                </div>
              </div>

              {isLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-stone-400 dark:text-stone-500">
                  <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
                  <span>Loading caption tracks from Bunny Stream CDN...</span>
                </div>
              ) : tracks.length === 0 ? (
                <div className="py-12 border-2 border-dashed dark:border-[#272732] border-stone-200 rounded-xl dark:bg-[#181824] bg-stone-50/40 text-center space-y-3">
                  <Languages className="w-8 h-8 text-zinc-600 mx-auto" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">No Subtitle Tracks Found</p>
                    <p className="text-xs text-stone-400 dark:text-stone-500 max-w-sm mx-auto">
                      This lecture does not have any caption tracks uploaded yet. Upload WebVTT
                      (.vtt) or SubRip (.srt) files to enable closed captions in the student player.
                    </p>
                  </div>
                  {canManageSubtitles && (
                    <button
                      type="button"
                      onClick={() => setCurrentView("upload")}
                      className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload First Track</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border dark:border-[#272732] border-stone-200 divide-y dark:divide-[#272732] divide-stone-200 dark:bg-[#181824] bg-stone-100 overflow-hidden">
                  {tracks.map((track) => (
                    <div
                      key={track.srclang}
                      className="p-3.5 flex items-center justify-between gap-4 hover:dark:bg-[#12121a] hover:bg-white transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-9 h-9 rounded-lg bg-violet-950/60 border border-violet-800/50 text-violet-300 font-mono font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                          {track.srclang}
                        </span>
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-stone-800 dark:text-stone-200 text-xs truncate">
                              {track.label}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono">
                              Active on CDN
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                            srclang: {track.srclang} • Bunny Stream Edge
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEditor(track)}
                          className="px-2.5 py-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 hover:text-white border dark:border-[#272732] border-stone-200 text-xs font-medium flex items-center gap-1.5 transition-colors"
                          title="Edit subtitle cues"
                        >
                          <Edit className="w-3 h-3 text-amber-400" />
                          <span>Edit Cues</span>
                        </button>

                        {canManageSubtitles && (
                          <button
                            type="button"
                            onClick={() => setTrackToDelete(track)}
                            className="p-1.5 rounded-lg bg-rose-950/30 hover:bg-rose-900/50 text-rose-300 border border-rose-800/40 transition-colors"
                            title="Delete caption track"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW: UPLOAD NEW TRACK */}
          {currentView === "upload" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={handleNavigateBackToList}
                  className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Track List</span>
                </button>
                <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                  Upload Caption / Subtitle Track
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    Language *
                  </label>
                  <select
                    value={selectedLanguage}
                    onChange={(e) => handleLanguageSelect(e.target.value)}
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
                  >
                    {COMMON_SUBTITLE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.code})
                      </option>
                    ))}
                    <option value="other">Other / Custom ISO Code...</option>
                  </select>
                </div>

                {selectedLanguage === "other" && (
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                      Custom ISO Code *
                    </label>
                    <input
                      type="text"
                      value={customLanguage}
                      onChange={(e) => setCustomLanguage(e.target.value)}
                      placeholder="e.g. ar-SA, fr-CA, or sw"
                      className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs font-mono text-stone-900 dark:text-stone-100 focus:border-amber-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                    Track Label *
                  </label>
                  <input
                    type="text"
                    value={trackLabel}
                    onChange={(e) => setTrackLabel(e.target.value)}
                    placeholder="e.g. English, Arabic [CC], Spanish"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Mode Toggle: File vs Raw Text */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setInputMode("file")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    inputMode === "file"
                      ? "bg-violet-600 text-white font-bold"
                      : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200"
                  }`}
                >
                  Upload File (.vtt / .srt)
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode("text")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    inputMode === "text"
                      ? "bg-violet-600 text-white font-bold"
                      : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200"
                  }`}
                >
                  Paste Subtitle Text
                </button>
              </div>

              {inputMode === "file" ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      setUploadFile(e.dataTransfer.files[0]);
                    }
                  }}
                  className="p-6 border-2 border-dashed dark:border-[#272732] border-stone-300 hover:border-amber-500/80 rounded-xl dark:bg-[#181824] bg-stone-100 text-center space-y-2 cursor-pointer transition-colors"
                  onClick={() => {
                    const input = document.getElementById("sub-file-input") as HTMLInputElement;
                    if (input) input.click();
                  }}
                >
                  <Upload className="w-7 h-7 text-stone-400 dark:text-stone-500 mx-auto" />
                  <p className="text-xs font-medium text-stone-800 dark:text-stone-200">
                    {uploadFile ? uploadFile.name : "Drop .vtt or .srt file here or click to browse"}
                  </p>
                  <p className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">
                    Standard WebVTT or SubRip format • Up to 2 MB • UTF-8 validated
                  </p>
                  <input
                    id="sub-file-input"
                    type="file"
                    accept=".vtt,.srt,text/vtt,application/x-subrip"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        setUploadFile(e.target.files[0]);
                      }
                    }}
                  />
                </div>
              ) : (
                <div>
                  <textarea
                    rows={8}
                    value={rawTextContent}
                    onChange={(e) => setRawTextContent(e.target.value)}
                    placeholder={`WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nWelcome to this lesson.`}
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-3 text-xs font-mono text-stone-800 dark:text-stone-200 focus:border-amber-500 resize-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={() => setCurrentView("list")}
                  className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-white dark:bg-[#181824] bg-stone-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => executeUpload()}
                  disabled={isSubmittingUpload}
                  className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isSubmittingUpload ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Validating & Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload & Sync to Bunny CDN</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* VIEW: CUE EDITOR */}
          {currentView === "editor" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={handleNavigateBackToList}
                  className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Track List</span>
                </button>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    Editing Track: {editingLabel} ({editingSrclang?.toUpperCase()})
                  </span>
                  <span className="text-xs font-mono text-stone-400 dark:text-stone-500">
                    ({cues.length} Cues)
                  </span>
                </div>
              </div>

              {/* Search & Add Cue Toolbar */}
              <div className="flex items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-3.5 h-3.5 text-stone-400 dark:text-stone-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={cueSearchQuery}
                    onChange={(e) => setCueSearchQuery(e.target.value)}
                    placeholder="Search caption text or timestamps..."
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-amber-500"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const lastCue = cues[cues.length - 1];
                    const nextStart = lastCue ? lastCue.endTime + 0.5 : 0;
                    const nextEnd = nextStart + 3.0;
                    const newCue: SubtitleCue = {
                      id: String(cues.length + 1),
                      startTime: nextStart,
                      endTime: nextEnd,
                      startTimeStr: formatVttTimestamp(nextStart),
                      endTimeStr: formatVttTimestamp(nextEnd),
                      text: "New subtitle line",
                    };
                    setCues([...cues, newCue]);
                  }}
                  className="px-2.5 py-1.5 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-200 text-xs font-medium flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-amber-400" />
                  <span>Add Cue</span>
                </button>
              </div>

              {/* Cues List */}
              {isLoadingCues ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-stone-400 dark:text-stone-500">
                  <RefreshCw className="w-5 h-5 animate-spin text-amber-500" />
                  <span>Loading cues from CDN...</span>
                </div>
              ) : (
                <div className="max-h-[380px] overflow-y-auto rounded-xl border dark:border-[#272732] border-stone-200 divide-y dark:divide-[#272732] divide-stone-200 dark:bg-[#181824] bg-stone-100 p-1 space-y-1">
                  {filteredCues.map((cue, index) => (
                    <div key={cue.id || index} className="p-2.5 space-y-2 rounded-lg dark:bg-[#12121a] bg-white">
                      <div className="flex items-center justify-between text-xs font-mono text-stone-500 dark:text-stone-400">
                        <span className="text-stone-400 dark:text-stone-500 font-semibold">#{index + 1}</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={cue.startTimeStr}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parsedSec = parseTimestampToSeconds(val);
                              const updated = [...cues];
                              updated[index] = {
                                ...updated[index],
                                startTimeStr: val,
                                startTime: parsedSec !== null ? parsedSec : updated[index].startTime,
                              };
                              setCues(updated);
                            }}
                            className="w-24 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded px-1.5 py-0.5 text-center text-xs text-stone-800 dark:text-stone-200 font-mono"
                          />
                          <span className="text-zinc-600">→</span>
                          <input
                            type="text"
                            value={cue.endTimeStr}
                            onChange={(e) => {
                              const val = e.target.value;
                              const parsedSec = parseTimestampToSeconds(val);
                              const updated = [...cues];
                              updated[index] = {
                                ...updated[index],
                                endTimeStr: val,
                                endTime: parsedSec !== null ? parsedSec : updated[index].endTime,
                              };
                              setCues(updated);
                            }}
                            className="w-24 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded px-1.5 py-0.5 text-center text-xs text-stone-800 dark:text-stone-200 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updated = cues.filter((_, idx) => idx !== index);
                              setCues(updated);
                            }}
                            className="p-1 text-stone-400 dark:text-stone-500 hover:text-rose-400 rounded"
                            title="Delete cue"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={cue.text}
                        onChange={(e) => {
                          const updated = [...cues];
                          updated[index] = { ...updated[index], text: e.target.value };
                          setCues(updated);
                        }}
                        className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded p-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 resize-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Editor Actions */}
              <div className="flex items-center justify-between pt-3 border-t dark:border-[#272732] border-stone-200">
                <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                  Changes will be re-encoded to WebVTT and uploaded to Bunny Stream.
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentView("list")}
                    className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-white dark:bg-[#181824] bg-stone-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveEditorChanges()}
                    disabled={isSavingCues}
                    className="px-4 py-2 text-xs font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-lg flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isSavingCues ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving Changes...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Save & Push to Bunny</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bottom Close Button when in list mode */}
          {currentView === "list" && (
            <div className="flex items-center justify-end pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={handleAttemptClose}
                className="px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-white dark:bg-[#181824] bg-stone-100 rounded-lg"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </Modal>

      {/* Unsaved Changes Protection Dialog */}
      <ConfirmDialog
        isOpen={isDiscardDialogOpen}
        onClose={() => setIsDiscardDialogOpen(false)}
        onConfirm={handleConfirmDiscard}
        title="Discard Unsaved Changes?"
        description="You have unsaved changes to this subtitle track. If you leave now, your edits will be discarded."
        confirmLabel="Discard Changes"
        cancelLabel="Continue Editing"
        isDestructive={true}
      />

      {/* Delete Track Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(trackToDelete)}
        onClose={() => setTrackToDelete(null)}
        onConfirm={() => {
          if (trackToDelete) executeDelete(trackToDelete);
        }}
        title="Delete Subtitle Track"
        description={`Are you sure you want to delete the "${trackToDelete?.label}" (${trackToDelete?.srclang?.toUpperCase()}) subtitle track from Bunny Stream? This action cannot be undone.`}
        confirmLabel="Delete Track"
        isDestructive={true}
        isLoading={isDeletingTrack}
      />

      {/* Shared Bunny GUID Warning Modal */}
      <SharedBunnyGuidModal
        isOpen={isSharedWarningOpen}
        onClose={() => {
          setIsSharedWarningOpen(false);
          setPendingAction(null);
        }}
        onConfirm={handleSharedGuidConfirm}
        actionType={pendingAction?.type || "upload"}
        affectedLectures={affectedLectures}
        confirmationToken={confirmationToken}
        bunnyVideoId={bunnyVideoId || ""}
        srclang={pendingAction?.data?.srclang}
      />
    </>
  );
}
