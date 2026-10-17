import React, { useState, useEffect, useMemo } from "react";
import {
  Subtitles,
  Play,
  Pause,
  CheckCircle2,
  AlertTriangle,
  FolderOpen,
  Sparkles,
  Tv,
  UploadCloud,
  X,
  Clock,
  Eye,
  Download,
} from "lucide-react";
import {
  CurriculumCourseItem,
  DesktopSession,
  HardwareInfo,
  WhisperModelItem,
  SubtitleBatchJob,
  SubtitleQueueSummary,
  SubtitleCue,
  WorkspaceVideoContext,
} from "../../types";
import { subtitleQueue } from "../../services/subtitleQueue";
import { pickCourseFolder, scanCourseDirectory, exportSubtitles } from "../../services/tauri";
import { desktopFetch } from "../../services/desktopHttp";
import { getServerUrl } from "../../services/desktopEnvironment";
import { fetchBulkSubtitles } from "../../services/desktopWorkspace";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import { Modal } from "../ui/Modal";
import { SearchInput } from "../ui/SearchInput";
import { Select } from "../ui/Select";

export interface CurriculumSubtitlesTabProps {
  course: CurriculumCourseItem;
  session: DesktopSession | null;
  hardware: HardwareInfo | null;
  models: WhisperModelItem[];
  onSessionUpdate?: (updated: DesktopSession) => void;
  onNavigateStudioWithVideo?: (context: WorkspaceVideoContext) => void;
}

interface LocalVideoMap {
  [lectureId: string]: string; // lectureId -> absolutePath
}

interface RemoteCaptionMap {
  [lectureId: string]: Array<{ srclang: string; label: string }>;
}

export const CurriculumSubtitlesTab: React.FC<CurriculumSubtitlesTabProps> = ({
  course,
  session,
  hardware,
  models,
  onSessionUpdate,
  onNavigateStudioWithVideo,
}) => {
  // Queue state
  const [queueJobs, setQueueJobs] = useState<SubtitleBatchJob[]>([]);
  const [queueSummary, setQueueSummary] = useState<SubtitleQueueSummary>(subtitleQueue.getSummary());

  // Local file matching state
  const [localFolder, setLocalFolder] = useState<string | null>(null);
  const [localVideoMap, setLocalVideoMap] = useState<LocalVideoMap>({});
  const [remoteCaptions, setRemoteCaptions] = useState<RemoteCaptionMap>({});
  const [isScanningRemote, setIsScanningRemote] = useState<boolean>(false);

  // Selection & Filters
  const [selectedLectureIds, setSelectedLectureIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "MISSING" | "HAS_SUBTITLES" | "IN_QUEUE" | "REVIEWING">("ALL");
  const [selectedModel, setSelectedModel] = useState<string>("small");
  const [selectedDevice, setSelectedDevice] = useState<"auto" | "cuda" | "cpu">("auto");
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");

  // Subtitle Review Modal state
  const [reviewingJob, setReviewingJob] = useState<SubtitleBatchJob | null>(null);
  const [editingCues, setEditingCues] = useState<SubtitleCue[]>([]);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Subscribe to persistent background queue updates
  useEffect(() => {
    const unsubscribe = subtitleQueue.subscribe((jobs, summary) => {
      setQueueJobs(jobs);
      setQueueSummary(summary);
    });
    return unsubscribe;
  }, []);

  // Flattened all course lectures
  const allLectures = useMemo(() => {
    return course.sections.flatMap((sec) =>
      sec.lectures.map((lec) => ({
        ...lec,
        sectionId: sec.id,
        sectionTitle: sec.title,
      }))
    );
  }, [course]);

  // Initial scan of existing captions from backend when component mounts or session changes
  useEffect(() => {
    if (session && allLectures.length > 0) {
      scanExistingRemoteCaptions();
    }
  }, [course.id, session?.accessToken]);

  const scanExistingRemoteCaptions = async () => {
    if (!session) return;
    setIsScanningRemote(true);
    const serverUrl = getServerUrl();

    try {
      // 1. High-speed atomic bulk subtitle query (with auto token refresh)
      try {
        const bulkRes = await fetchBulkSubtitles(session, course.id, { onSessionUpdate });
        if (bulkRes && bulkRes.success && bulkRes.captionsMap) {
          setRemoteCaptions((prev) => ({ ...prev, ...bulkRes.captionsMap }));
          setStatusMessage({
            type: "success",
            text: `Verified subtitles across ${bulkRes.totalLectures} course lectures (${bulkRes.lecturesWithSubtitlesCount} with captions, ${bulkRes.missingSubtitlesCount} missing).`,
          });
          return;
        }
      } catch (bulkErr: any) {
        console.warn("Bulk subtitles query failed, falling back to per-lecture query:", bulkErr);
      }

      // 2. Fallback per-lecture scan
      const newMap: RemoteCaptionMap = {};
      const batchSize = 10;
      for (let i = 0; i < allLectures.length; i += batchSize) {
        const batch = allLectures.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (lec) => {
            if (!lec.bunnyVideoId) return;
            try {
              const res = await desktopFetch(
                `${serverUrl}/api/admin/curriculum/lectures/${encodeURIComponent(lec.id)}/subtitles`,
                {
                  headers: { Authorization: `Bearer ${session.accessToken}` },
                }
              );
              if (res.ok && res.data?.captions && Array.isArray(res.data.captions)) {
                newMap[lec.id] = res.data.captions.map((c: any) => ({
                  srclang: c.srclang || c.language || "en",
                  label: c.label || "English",
                }));
              }
            } catch {
              // Ignore individual lookup errors
            }
          })
        );
      }
      setRemoteCaptions((prev) => ({ ...prev, ...newMap }));
      setStatusMessage({
        type: "success",
        text: `Scanned remote Bunny Stream captions across ${allLectures.length} course lectures.`,
      });
    } catch (err: any) {
      console.warn("Could not scan remote captions:", err);
    } finally {
      setIsScanningRemote(false);
    }
  };

  // Scan local course folder and match MP4 videos to lectures
  const handleScanLocalCourseFolder = async () => {
    try {
      const folder = await pickCourseFolder();
      if (!folder) return;
      setLocalFolder(folder);

      const pkg = await scanCourseDirectory(folder);
      const matched: LocalVideoMap = {};

      // Match scanned videos to syllabus lectures
      pkg.sections.forEach((scannedSec) => {
        scannedSec.lectures.forEach((scannedLec) => {
          const cleanScannedTitle = scannedLec.clean_title.toLowerCase().replace(/[^a-z0-9]/g, "");

          const matchedLec = allLectures.find((lec) => {
            const cleanLecTitle = lec.title.toLowerCase().replace(/[^a-z0-9]/g, "");
            return (
              cleanLecTitle === cleanScannedTitle ||
              cleanLecTitle.includes(cleanScannedTitle) ||
              cleanScannedTitle.includes(cleanLecTitle) ||
              scannedLec.lecture_index === lec.sortOrder
            );
          });

          if (matchedLec) {
            matched[matchedLec.id] = scannedLec.absolute_path;
            // Also notify queue if job was pending source
            const pendingJob = queueJobs.find((j) => j.lectureId === matchedLec.id);
            if (pendingJob && !pendingJob.sourcePath) {
              subtitleQueue.attachLocalSourceFile(pendingJob.id, scannedLec.absolute_path);
            }
          }
        });
      });

      setLocalVideoMap((prev) => ({ ...prev, ...matched }));
      const count = Object.keys(matched).length;
      setStatusMessage({
        type: "success",
        text: `Matched ${count} / ${allLectures.length} lectures to local source video files from ${folder}!`,
      });
    } catch (err: any) {
      setStatusMessage({ type: "error", text: `Failed to scan local folder: ${err.message}` });
    }
  };

  // Subtitle detection helper checking both remote Bunny tracks and PostgreSQL workspace TRANSCRIPT/VTT assets
  const checkLectureHasSubtitles = (lec: any): boolean => {
    const hasRemote = (remoteCaptions[lec.id] || []).length > 0;
    const hasWorkspace = ((lec as any).resources || []).some(
      (r: any) =>
        r.role === "TRANSCRIPT" ||
        r.type === "NOTE" ||
        (r.fileName && (r.fileName.endsWith(".vtt") || r.fileName.endsWith(".srt"))) ||
        (r.title && (r.title.endsWith(".vtt") || r.title.endsWith(".srt")))
    );
    return hasRemote || hasWorkspace;
  };

  // Metric computations
  const totalLectures = allLectures.length;
  const lecturesWithCaptionsCount = allLectures.filter(checkLectureHasSubtitles).length;
  const lecturesMissingCaptionsCount = Math.max(0, totalLectures - lecturesWithCaptionsCount);

  // Active Job Telemetry
  const activeJob = queueJobs.find((j) => j.id === queueSummary.activeJobId);

  // Enqueue actions
  const handleEnqueueMissing = async () => {
    const missing = allLectures.filter((lec) => {
      const hasRemote = (remoteCaptions[lec.id] || []).length > 0;
      const hasWorkspace = ((lec as any).resources || []).some(
        (r: any) => r.type === "NOTE" || (r.fileName && (r.fileName.endsWith(".vtt") || r.fileName.endsWith(".srt")))
      );
      return !hasRemote && !hasWorkspace;
    });

    const items = missing.map((lec) => ({
      courseId: course.id,
      courseTitle: course.title,
      sectionId: lec.sectionId,
      sectionTitle: lec.sectionTitle,
      lectureId: lec.id,
      lectureTitle: lec.title,
      bunnyVideoId: lec.bunnyVideoId,
      videoDuration: (lec as any).duration || 0,
      sourcePath: localVideoMap[lec.id] || null,
    }));

    const added = await subtitleQueue.enqueueLectures(items, {
      model: selectedModel,
      device: selectedDevice,
      language: selectedLanguage,
    });

    setStatusMessage({
      type: "info",
      text: `Enqueued ${added} missing lectures into background transcription queue.`,
    });
  };

  const handleEnqueueSelected = async () => {
    if (selectedLectureIds.size === 0) return;

    const selected = allLectures.filter((l) => selectedLectureIds.has(l.id));
    const items = selected.map((lec) => ({
      courseId: course.id,
      courseTitle: course.title,
      sectionId: lec.sectionId,
      sectionTitle: lec.sectionTitle,
      lectureId: lec.id,
      lectureTitle: lec.title,
      bunnyVideoId: lec.bunnyVideoId,
      videoDuration: (lec as any).duration || 0,
      sourcePath: localVideoMap[lec.id] || null,
    }));

    const added = await subtitleQueue.enqueueLectures(items, {
      model: selectedModel,
      device: selectedDevice,
      language: selectedLanguage,
    });

    setSelectedLectureIds(new Set());
    setStatusMessage({
      type: "info",
      text: `Enqueued ${added} selected lectures into background transcription queue.`,
    });
  };

  // Open Review & Edit Modal
  const handleOpenReview = (job: SubtitleBatchJob) => {
    setReviewingJob(job);
    setEditingCues(job.cues ? [...job.cues] : []);
  };

  const handleSaveEditedCue = (index: number, text: string) => {
    const updated = [...editingCues];
    updated[index].text = text;
    setEditingCues(updated);
    if (reviewingJob) {
      subtitleQueue.updateJobCue(reviewingJob.id, index, text);
    }
  };

  const handlePublishReviewingJob = async () => {
    if (!reviewingJob || !session) return;
    setIsPublishing(true);
    try {
      const res = await subtitleQueue.publishJobToBunny(reviewingJob.id, session);
      if (res.success) {
        setStatusMessage({
          type: "success",
          text: `Published caption track to Bunny Stream for "${reviewingJob.lectureTitle}"! Video player will automatically render CC.`,
        });
        // Update local remote captions map
        setRemoteCaptions((prev) => ({
          ...prev,
          [reviewingJob.lectureId]: [
            ...(prev[reviewingJob.lectureId] || []),
            { srclang: reviewingJob.detectedLanguage || "en", label: "English" },
          ],
        }));
        setReviewingJob(null);
      } else {
        setStatusMessage({ type: "error", text: res.error || "Failed to publish caption track." });
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSaveToWorkspace = async () => {
    if (!reviewingJob || !session) return;
    setIsPublishing(true);
    try {
      const res = await subtitleQueue.saveJobToWorkspace(reviewingJob.id, session);
      if (res.success) {
        setStatusMessage({
          type: "success",
          text: `Saved subtitles as NOTE resource to Course Workspace for "${reviewingJob.lectureTitle}"!`,
        });
      } else {
        setStatusMessage({ type: "error", text: res.error || "Failed to save to Course Workspace." });
      }
    } finally {
      setIsPublishing(false);
    }
  };

  // Filtered lectures for table display
  const filteredLectures = useMemo(() => {
    return allLectures.filter((lec) => {
      // Search filter
      if (searchQuery.trim() !== "") {
        const matchTitle = lec.title.toLowerCase().includes(searchQuery.toLowerCase());
        const matchSec = lec.sectionTitle.toLowerCase().includes(searchQuery.toLowerCase());
        if (!matchTitle && !matchSec) return false;
      }

      const hasCaptions = checkLectureHasSubtitles(lec);

      const job = queueJobs.find((j) => j.lectureId === lec.id);

      if (statusFilter === "MISSING") return !hasCaptions;
      if (statusFilter === "HAS_SUBTITLES") return hasCaptions;
      if (statusFilter === "IN_QUEUE") return job && (job.stage === "QUEUED" || job.stage === "TRANSCRIBING");
      if (statusFilter === "REVIEWING") return job && job.stage === "REVIEWING";

      return true;
    });
  }, [allLectures, searchQuery, statusFilter, remoteCaptions, queueJobs]);

  const isGpuSupported = hardware?.gpu_detected && hardware?.gpu_verified;

  return (
    <div className="space-y-6">
      {/* 1. Header & Quick Status Notification */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-content-primary flex items-center gap-2">
              <Subtitles className="w-5 h-5 text-brand" />
              <span>Bulk AI Subtitle Studio</span>
            </h2>
            <Badge variant="brand" dot>
              {isGpuSupported ? "RTX 5080 Blackwell (CUDA)" : "Ryzen 9 (CPU int8)"}
            </Badge>
          </div>
          <p className="text-xs text-content-secondary mt-0.5">
            Universal offline speech-to-text transcription engine. Automatically aligns timestamps and attaches closed captions to Bunny Stream.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            disabled={isScanningRemote}
            onClick={scanExistingRemoteCaptions}
            leftIcon={<Tv className="w-3.5 h-3.5 text-indigo-400" />}
          >
            {isScanningRemote ? "Scanning Bunny..." : "Scan Bunny Captions"}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleScanLocalCourseFolder}
            leftIcon={<FolderOpen className="w-3.5 h-3.5 text-amber-500" />}
          >
            {localFolder ? "Change Local Folder" : "Scan Local Course Folder"}
          </Button>
        </div>
      </div>

      {/* Notification banner */}
      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            statusMessage.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
              : statusMessage.type === "error"
              ? "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
              : "bg-sky-500/10 border-sky-500/30 text-sky-600 dark:text-sky-400"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {statusMessage.type === "success" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            {statusMessage.type === "error" && <AlertTriangle className="w-4 h-4 shrink-0" />}
            {statusMessage.type === "info" && <Clock className="w-4 h-4 shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="text-content-muted hover:text-content-primary">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Course Overview Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-3.5 space-y-1 bg-surface-elevated/40">
          <span className="text-[11px] font-medium text-content-muted uppercase tracking-wider">Total Lectures</span>
          <div className="text-xl font-bold text-content-primary font-mono">{totalLectures}</div>
          <span className="text-[10px] text-content-muted">{course.sections.length} Sections in Curriculum</span>
        </Card>

        <Card className="p-3.5 space-y-1 bg-emerald-500/5 border-emerald-500/20">
          <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">With Subtitles</span>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 font-mono">
            {lecturesWithCaptionsCount}
          </div>
          <span className="text-[10px] text-content-muted">
            {totalLectures > 0 ? Math.round((lecturesWithCaptionsCount / totalLectures) * 100) : 0}% Course Coverage
          </span>
        </Card>

        <Card className="p-3.5 space-y-1 bg-amber-500/5 border-amber-500/20">
          <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider">Missing Subtitles</span>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 font-mono">
            {lecturesMissingCaptionsCount}
          </div>
          <span className="text-[10px] text-content-muted">Awaiting local generation</span>
        </Card>

        <Card className="p-3.5 space-y-1 bg-indigo-500/5 border-indigo-500/20">
          <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">Batch Queue</span>
          <div className="text-xl font-bold text-indigo-600 dark:text-indigo-400 font-mono">
            {queueSummary.queuedCount + (activeJob ? 1 : 0)}
          </div>
          <span className="text-[10px] text-content-muted">
            {queueSummary.estimatedRemainingSeconds > 0
              ? `~${Math.round(queueSummary.estimatedRemainingSeconds / 60)}m estimated remaining`
              : queueSummary.reviewingCount > 0
              ? `${queueSummary.reviewingCount} awaiting review`
              : "Queue idle"}
          </span>
        </Card>
      </div>

      {/* 3. Live Batch Queue Status Panel */}
      {(queueSummary.queuedCount > 0 || activeJob || queueSummary.reviewingCount > 0) && (
        <Card className="p-4 space-y-3 border-brand/40 shadow-sm bg-surface-elevated/60">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${activeJob ? "bg-brand animate-ping" : "bg-content-muted"}`} />
              <span className="text-xs font-bold text-content-primary uppercase font-mono tracking-wide">
                {activeJob ? `In Progress: ${activeJob.lectureTitle}` : "Queue Paused or Idle"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="brand">
                {activeJob?.device === "cuda" || isGpuSupported ? "CUDA RTX 5080" : "Ryzen 9 CPU"}
              </Badge>

              {queueSummary.isPaused ? (
                <Button size="sm" variant="secondary" onClick={() => subtitleQueue.resumeQueue()} leftIcon={<Play className="w-3.5 h-3.5" />}>
                  Resume Queue
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => subtitleQueue.pauseQueue()} leftIcon={<Pause className="w-3.5 h-3.5" />}>
                  Pause Queue
                </Button>
              )}

              {activeJob && (
                <Button size="sm" variant="danger" onClick={() => subtitleQueue.cancelJob(activeJob.id)}>
                  Cancel Active
                </Button>
              )}
            </div>
          </div>

          {activeJob && (
            <div className="space-y-1.5">
              <div className="w-full bg-surface-subtle rounded-full h-2 overflow-hidden border border-border-base">
                <div
                  className="bg-gradient-to-r from-brand to-amber-500 h-full rounded-full transition-all duration-300"
                  style={{ width: `${activeJob.progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-content-muted font-mono">
                <span>{activeJob.message || "Generating speech-to-text..."}</span>
                <span>{activeJob.progressPct}% • {activeJob.elapsedSeconds || 0}s elapsed</span>
              </div>
            </div>
          )}

          {activeJob?.latestSnippet && (
            <div className="p-2.5 rounded-lg bg-surface border border-border-subtle text-xs italic text-content-secondary">
              "{activeJob.latestSnippet}"
            </div>
          )}
        </Card>
      )}

      {/* 4. Main Actions Toolbar & Filters */}
      <div className="p-3.5 rounded-2xl bg-surface-elevated/40 border border-border-base space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Quick Enqueue Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="primary"
              size="sm"
              onClick={handleEnqueueMissing}
              disabled={lecturesMissingCaptionsCount === 0}
              leftIcon={<Sparkles className="w-3.5 h-3.5" />}
            >
              Generate Missing Subtitles ({lecturesMissingCaptionsCount})
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={selectedLectureIds.size === 0}
              onClick={handleEnqueueSelected}
              leftIcon={<Play className="w-3.5 h-3.5 text-emerald-500" />}
            >
              Transcribe Selected ({selectedLectureIds.size})
            </Button>

            {queueJobs.some((j) => j.stage === "COMPLETED" || j.stage === "CANCELLED") && (
              <Button size="sm" variant="ghost" onClick={() => subtitleQueue.clearCompleted()}>
                Clear Finished Jobs
              </Button>
            )}
          </div>

          {/* Parameters */}
          <div className="flex items-center gap-2">
            <div className="w-36">
              <Select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                options={models.map((m) => ({ value: m.name, label: `${m.name.toUpperCase()} (${m.speed})` }))}
              />
            </div>
            <div className="w-32">
              <Select
                value={selectedDevice}
                onChange={(e) => setSelectedDevice(e.target.value as any)}
                options={[
                  { value: "auto", label: "Device: Auto" },
                  { value: "cuda", label: "CUDA (GPU)" },
                  { value: "cpu", label: "CPU (int8)" },
                ]}
              />
            </div>
            <div className="w-32">
              <Select
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                options={[
                  { value: "auto", label: "Lang: Auto" },
                  { value: "en", label: "English" },
                  { value: "es", label: "Spanish" },
                  { value: "fr", label: "French" },
                  { value: "de", label: "German" },
                  { value: "ar", label: "Arabic" },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Search & Status Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border-subtle">
          <div className="w-full sm:w-64">
            <SearchInput
              placeholder="Search lectures..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery("")}
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(["ALL", "MISSING", "HAS_SUBTITLES", "IN_QUEUE", "REVIEWING"] as const).map((filterKey) => (
              <button
                key={filterKey}
                onClick={() => setStatusFilter(filterKey)}
                className={`px-2.5 py-1 text-xs rounded-lg font-medium transition-colors ${
                  statusFilter === filterKey
                    ? "bg-brand text-white shadow-xs"
                    : "bg-surface text-content-secondary hover:text-content-primary border border-border-base"
                }`}
              >
                {filterKey === "ALL"
                  ? "All"
                  : filterKey === "MISSING"
                  ? "Missing"
                  : filterKey === "HAS_SUBTITLES"
                  ? "With Subtitles"
                  : filterKey === "IN_QUEUE"
                  ? "In Queue"
                  : "Reviewing"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 5. Lecture List & Subtitle Management Table */}
      <div className="space-y-2">
        {/* Bulk select checkbox bar */}
        <div className="px-3 py-2 flex items-center justify-between text-xs text-content-secondary border-b border-border-subtle">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={selectedLectureIds.size > 0 && selectedLectureIds.size === filteredLectures.length}
              onChange={(e) => {
                if (e.target.checked) {
                  setSelectedLectureIds(new Set(filteredLectures.map((l) => l.id)));
                } else {
                  setSelectedLectureIds(new Set());
                }
              }}
              className="rounded accent-brand cursor-pointer"
            />
            <span className="font-semibold text-content-primary">
              Select All ({selectedLectureIds.size} / {filteredLectures.length} selected)
            </span>
          </label>

          <span className="font-mono text-[11px] text-content-muted">
            Showing {filteredLectures.length} lectures
          </span>
        </div>

        {/* Lectures mapping */}
        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {filteredLectures.map((lec) => {
            const hasRemoteCaptions = (remoteCaptions[lec.id] || []).length > 0;
            const remoteTracks = remoteCaptions[lec.id] || [];
            const hasWorkspaceNote = ((lec as any).resources || []).some(
              (r: any) =>
                r.role === "TRANSCRIPT" ||
                r.type === "NOTE" ||
                (r.fileName && (r.fileName.endsWith(".vtt") || r.fileName.endsWith(".srt"))) ||
                (r.title && (r.title.endsWith(".vtt") || r.title.endsWith(".srt")))
            );
            const job = queueJobs.find((j) => j.lectureId === lec.id);
            const localFile = localVideoMap[lec.id];
            const isSelected = selectedLectureIds.has(lec.id);

            return (
              <div
                key={lec.id}
                className={`p-3 rounded-xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
                  isSelected
                    ? "bg-brand/5 border-brand/40 shadow-xs"
                    : "bg-surface-elevated/40 border-border-base hover:bg-surface-elevated/70"
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={(e) => {
                      const next = new Set(selectedLectureIds);
                      if (e.target.checked) next.add(lec.id);
                      else next.delete(lec.id);
                      setSelectedLectureIds(next);
                    }}
                    className="mt-1 rounded accent-brand cursor-pointer shrink-0"
                  />

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-content-primary truncate">{lec.title}</span>
                      <span className="text-[10px] text-content-muted font-mono">({lec.sectionTitle})</span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-[11px]">
                      {/* Bunny GUID badge */}
                      {lec.bunnyVideoId ? (
                        <span className="font-mono text-content-muted">
                          Bunny: <code className="text-content-primary">{lec.bunnyVideoId.slice(0, 8)}...</code>
                        </span>
                      ) : (
                        <Badge variant="warning">No Video Linked</Badge>
                      )}

                      {/* Source Video Status Badge */}
                      {localFile ? (
                        <span title={localFile}>
                          <Badge variant="success" dot>
                            Local File: {localFile.split(/[/\\]/).pop()}
                          </Badge>
                        </span>
                      ) : (
                        <Badge variant="warning">No Local Video File</Badge>
                      )}

                      {/* Subtitle Track Badges */}
                      {hasRemoteCaptions ? (
                        <Badge variant="brand">
                          Bunny Captions: {remoteTracks.map((t) => t.srclang).join(", ")}
                        </Badge>
                      ) : hasWorkspaceNote ? (
                        <Badge variant="success">Workspace .vtt Attached</Badge>
                      ) : job?.stage === "REVIEWING" ? (
                        <Badge variant="brand" dot>
                          Review Ready ({job.cues?.length || 0} cues)
                        </Badge>
                      ) : job?.stage === "TRANSCRIBING" ? (
                        <Badge variant="brand">Transcribing ({job.progressPct}%)</Badge>
                      ) : job?.stage === "QUEUED" ? (
                        <Badge variant="neutral">In Queue</Badge>
                      ) : job?.stage === "FAILED" ? (
                        <Badge variant="danger">Failed</Badge>
                      ) : (
                        <Badge variant="neutral">Missing Captions</Badge>
                      )}
                    </div>
                  </div>
                </div>

                {/* Row Action Buttons */}
                <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
                  {/* If job is reviewable or completed, open Review Modal */}
                  {job && (job.cues || job.vttContent) && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleOpenReview(job)}
                      leftIcon={<Eye className="w-3.5 h-3.5" />}
                    >
                      Review & Publish
                    </Button>
                  )}

                  {/* Quick transcribe single lecture if local file mapped */}
                  {(!job || job.stage === "FAILED" || job.stage === "CANCELLED") && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        await subtitleQueue.enqueueLectures(
                          [
                            {
                              courseId: course.id,
                              courseTitle: course.title,
                              sectionId: lec.sectionId,
                              sectionTitle: lec.sectionTitle,
                              lectureId: lec.id,
                              lectureTitle: lec.title,
                              bunnyVideoId: lec.bunnyVideoId,
                              videoDuration: (lec as any).duration || 0,
                              sourcePath: localFile || null,
                            },
                          ],
                          {
                            model: selectedModel,
                            device: selectedDevice,
                            language: selectedLanguage,
                          }
                        );
                      }}
                      leftIcon={<Play className="w-3.5 h-3.5 text-emerald-500" />}
                    >
                      Transcribe
                    </Button>
                  )}

                  {/* Launch standalone studio */}
                  {onNavigateStudioWithVideo && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onNavigateStudioWithVideo({
                          assetId: lec.id,
                          title: lec.title,
                          bunnyVideoId: lec.bunnyVideoId || null,
                          lectureId: lec.id,
                          lectureTitle: lec.title,
                          courseTitle: course.title,
                        });
                      }}
                      title="Open in standalone AI Subtitle Studio"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-brand" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. Subtitle Review & Edit Modal */}
      {reviewingJob && (
        <Modal
          isOpen={Boolean(reviewingJob)}
          onClose={() => setReviewingJob(null)}
          title={`Review Subtitles: ${reviewingJob.lectureTitle}`}
          maxWidth="xl"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs font-mono">
              <div className="space-y-0.5">
                <span className="text-content-secondary">Detected Language:</span>
                <span className="font-bold text-content-primary ml-1.5 uppercase">
                  {reviewingJob.detectedLanguage || "en"} ({Math.round((reviewingJob.detectedProb || 1) * 100)}%)
                </span>
              </div>
              <span className="text-content-muted">
                {editingCues.length} cues • Model: {reviewingJob.model.toUpperCase()}
              </span>
            </div>

            {/* Editable Cues Table */}
            <div className="max-h-[380px] overflow-y-auto rounded-xl border border-border-base divide-y divide-border-subtle bg-surface">
              {editingCues.map((cue, idx) => (
                <div key={cue.id} className="p-3 flex items-start gap-3 hover:bg-surface-elevated/30 transition-colors">
                  <span className="w-6 h-6 rounded bg-surface-elevated text-content-secondary font-mono text-[10px] flex items-center justify-center shrink-0">
                    {cue.id}
                  </span>
                  <div className="flex-1 space-y-1.5 min-w-0">
                    <div className="text-[11px] font-mono text-content-muted">
                      {cue.startTimeStr} → {cue.endTimeStr}
                    </div>
                    <textarea
                      rows={2}
                      value={cue.text}
                      onChange={(e) => handleSaveEditedCue(idx, e.target.value)}
                      className="w-full bg-surface-elevated border border-border-base rounded-lg p-2 text-xs text-content-primary focus:border-brand focus:ring-1 focus:ring-brand resize-none font-sans"
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    const vtt = reviewingJob.vttContent || "";
                    await exportSubtitles(`${reviewingJob.lectureTitle}.vtt`, vtt, "vtt");
                  }}
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                >
                  Export WebVTT
                </Button>

                {session && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isPublishing}
                    onClick={handleSaveToWorkspace}
                    leftIcon={<UploadCloud className="w-3.5 h-3.5 text-brand" />}
                  >
                    Save to Workspace
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setReviewingJob(null)}>
                  Close
                </Button>

                {session && reviewingJob.bunnyVideoId && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={isPublishing}
                    onClick={handlePublishReviewingJob}
                    leftIcon={<Tv className="w-3.5 h-3.5" />}
                  >
                    {isPublishing ? "Publishing Track..." : "Approve & Publish to Bunny Stream Player"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
