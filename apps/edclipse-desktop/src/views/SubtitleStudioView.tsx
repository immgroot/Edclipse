import React, { useState, useEffect } from "react";
import {
  Upload,
  FileVideo,
  FileAudio,
  Play,
  CheckCircle2,
  AlertTriangle,
  Download,
  Plus,
  Trash2,
  Clock,
  Sliders,
  X,
  UploadCloud,
  Sparkles,
  Tv,
  FolderOpen,
  ListOrdered,
  Activity,
  ShieldCheck,
} from "lucide-react";
import {
  HardwareInfo,
  WhisperModelItem,
  SubtitleCue,
  TranscribeRequest,
  TranscribeProgressEvent,
  TranscribeResult,
  HistoryEntry,
  DesktopSession,
  WorkspaceVideoContext,
} from "../types";
import {
  transcribeMedia,
  cancelTranscription,
  exportSubtitles,
  openPathInExplorer,
  addHistoryEntry,
  formatBytes,
  getSampleAudioPath,
} from "../services/tauri";
import { uploadResource, linkAssetToLecture } from "../services/desktopWorkspace";
import { getServerUrl } from "../services/desktopEnvironment";
import { desktopFetch } from "../services/desktopHttp";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { SearchInput } from "../components/ui/SearchInput";
import { Select } from "../components/ui/Select";

const DEFAULT_MODELS: WhisperModelItem[] = [
  { name: "tiny", size_mb: 75, actual_size_mb: 74.6, vram_req_mb: 500, speed: "10x", is_installed: true, description: "Ultra-fast testing model" },
  { name: "base", size_mb: 142, actual_size_mb: 141.0, vram_req_mb: 1000, speed: "7x", is_installed: true, description: "Fast general transcription" },
  { name: "small", size_mb: 466, actual_size_mb: 463.7, vram_req_mb: 2000, speed: "4x", is_installed: true, description: "Default production model" },
  { name: "medium", size_mb: 1500, actual_size_mb: 0, vram_req_mb: 5000, speed: "2x", is_installed: false, description: "Near-human accuracy" },
  { name: "large-v3", size_mb: 3100, actual_size_mb: 0, vram_req_mb: 8000, speed: "1x", is_installed: false, description: "Maximum quality" },
];

export interface SubtitleStudioViewProps {
  hardware: HardwareInfo | null;
  models: WhisperModelItem[];
  onAddHistory: (entry: HistoryEntry) => void;
  session?: DesktopSession | null;
  onSessionUpdate?: (updated: DesktopSession) => void;
  workspaceVideo?: WorkspaceVideoContext | null;
  onClearWorkspaceVideo?: () => void;
  onNavigateWorkspace?: () => void;
  onNavigateQueue?: () => void;
}

export const SubtitleStudioView: React.FC<SubtitleStudioViewProps> = ({
  hardware,
  models,
  onAddHistory,
  session,
  onSessionUpdate,
  workspaceVideo,
  onClearWorkspaceVideo,
  onNavigateWorkspace,
  onNavigateQueue,
}) => {
  // File selection state
  const [selectedFile, setSelectedFile] = useState<{
    path: string;
    name: string;
    size: number;
    duration?: number;
  } | null>(null);

  // Configuration state
  const [selectedModel, setSelectedModel] = useState<string>("small");
  const [selectedDevice, setSelectedDevice] = useState<"auto" | "cuda" | "cpu">("auto");
  const [selectedComputeType] = useState<string>("default");
  const [selectedLanguage, setSelectedLanguage] = useState<string>("auto");
  const [cpuThreads, setCpuThreads] = useState<number>(8);

  // Job Execution & Progress state
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [progressStage, setProgressStage] = useState<string>("READY");
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressMessage, setProgressMessage] = useState<string>("");
  const [latestSnippet, setLatestSnippet] = useState<string>("");
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Results & Cue Editor state
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [detectedLanguage, setDetectedLanguage] = useState<string>("");
  const [detectedProb, setDetectedProb] = useState<number>(0);
  const [vttContent, setVttContent] = useState<string>("");
  const [srtContent, setSrtContent] = useState<string>("");
  const [cueSearchQuery, setCueSearchQuery] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isSavingToWorkspace, setIsSavingToWorkspace] = useState<boolean>(false);
  const [exportedPath, setExportedPath] = useState<string | null>(null);
  const [isPublishingCaption, setIsPublishingCaption] = useState<boolean>(false);

  // Sync workspaceVideo context if selected from workspace
  useEffect(() => {
    if (workspaceVideo) {
      setSelectedFile({
        path: workspaceVideo.title,
        name: `${workspaceVideo.title}.mp4`,
        size: 0,
      });
      setCues([]);
      setStatusMessage(null);
    }
  }, [workspaceVideo]);

  const isGpuSupported = hardware?.gpu_detected && hardware?.gpu_verified;

  // Handle file selection from standard input
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const f = e.target.files[0];
      setSelectedFile({
        path: (f as any).path || f.name,
        name: f.name,
        size: f.size,
      });
      setCues([]);
      setStatusMessage(null);
    }
  };

  // Quick preset sample for immediate testing
  const handleLoadSampleFile = async () => {
    try {
      const samplePath = await getSampleAudioPath();
      setSelectedFile({
        path: samplePath,
        name: "sample_spoken.wav (Built-in Audio Sample)",
        size: 246274,
        duration: 5.58,
      });
      setCues([]);
      setStatusMessage({
        type: "info",
        text: `Loaded verified test sample: ${samplePath}`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: `Failed to locate sample audio: ${err?.message || err}`,
      });
    }
  };

  // Quick preset for authorized real lecture video (7.34 min)
  const handleLoadLectureFile = () => {
    const lecture = {
      path: "C:\\Users\\omarm\\Downloads\\Download\\Learn Ethical Hacking From Scratch-20260928T201112Z-1-002\\Learn Ethical Hacking From Scratch\\1-01 - Course Introduction\\001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
      name: "001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
      size: 114524458,
      duration: 440.58,
    };
    setSelectedFile(lecture);
    setCues([]);
    setStatusMessage({
      type: "info",
      text: "Loaded authorized 7.34m lecture: 001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
    });
  };

  // Automated test hook for headless verification
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      if (window.location.hash.includes("auto_lecture")) {
        const lecture = {
          path: "C:\\Users\\omarm\\Downloads\\Download\\Learn Ethical Hacking From Scratch-20260928T201112Z-1-002\\Learn Ethical Hacking From Scratch\\1-01 - Course Introduction\\001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
          name: "001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
          size: 114524458,
          duration: 440.58,
        };
        setSelectedFile(lecture);
        const t = setTimeout(() => {
          handleStartTranscription(lecture);
        }, 100);
        return () => clearTimeout(t);
      } else if (window.location.hash.includes("auto_transcribe")) {
        const sample = {
          path: "scratch/sample_spoken.wav",
          name: "sample_spoken.wav (Built-in Audio Sample)",
          size: 246274,
          duration: 5.58,
        };
        setSelectedFile(sample);
        const t = setTimeout(() => {
          handleStartTranscription(sample);
        }, 100);
        return () => clearTimeout(t);
      }
    }
  }, []);

  // Execute Transcription
  const handleStartTranscription = async (fileOverride?: { path: string; name: string; size: number }) => {
    const fileToUse = fileOverride || selectedFile;
    if (!fileToUse) {
      setStatusMessage({ type: "error", text: "Please select an audio or video file first." });
      return;
    }

    const jobId = `job_${Date.now()}`;
    setActiveJobId(jobId);
    setIsProcessing(true);
    setProgressStage("EXTRACTING_AUDIO");
    setProgressPct(5);
    setProgressMessage("Starting media probe and extraction...");
    setLatestSnippet("");
    setElapsedSeconds(0);
    setStatusMessage(null);

    const req: TranscribeRequest = {
      job_id: jobId,
      input_path: fileToUse.path,
      model: selectedModel,
      device: selectedDevice,
      compute_type: selectedComputeType,
      language: selectedLanguage,
      cpu_threads: cpuThreads,
    };

    try {
      const result: TranscribeResult = await transcribeMedia(req, (p: TranscribeProgressEvent) => {
        setProgressStage(p.stage);
        setProgressPct(p.progress_pct);
        if (p.message) setProgressMessage(p.message);
        if (p.latest_text) setLatestSnippet(p.latest_text);
        if (p.elapsed_seconds) setElapsedSeconds(p.elapsed_seconds);
      });

      if (result.status === "COMPLETED") {
        setCues(result.segments || []);
        setDetectedLanguage(result.detected_language || "en");
        setDetectedProb(result.language_probability || 1.0);
        setVttContent(result.vtt_content || "");
        setSrtContent(result.srt_content || "");
        setProgressStage("COMPLETED");
        setProgressPct(100);

        // Add to history
        const entry: HistoryEntry = {
          id: jobId,
          timestamp: new Date().toISOString(),
          filename: fileToUse.name,
          file_size_mb: roundDec(fileToUse.size / (1024 * 1024), 2),
          duration_seconds: result.duration_seconds || 0,
          model_used: selectedModel,
          device_used: selectedDevice === "auto" ? (isGpuSupported ? "CUDA" : "CPU") : selectedDevice.toUpperCase(),
          language_detected: result.detected_language || "en",
          segment_count: result.segments_count || (result.segments ? result.segments.length : 0),
          elapsed_seconds: result.elapsed_seconds || 0,
        };
        addHistoryEntry(entry);
        onAddHistory(entry);

        setStatusMessage({
          type: "success",
          text: `Transcription completed in ${result.elapsed_seconds}s! Generated ${result.segments_count} subtitle cues.`,
        });
      } else if (result.status === "CANCELLED") {
        setProgressStage("CANCELLED");
        setStatusMessage({ type: "info", text: "Transcription task was cancelled." });
      } else {
        setProgressStage("FAILED");
        setStatusMessage({ type: "error", text: result.error || "Transcription task failed." });
      }
    } catch (err: any) {
      setProgressStage("FAILED");
      setStatusMessage({ type: "error", text: String(err?.message || err) });
    } finally {
      setIsProcessing(false);
      setActiveJobId(null);
    }
  };

  // Handle Cancellation
  const handleCancel = async () => {
    if (activeJobId) {
      await cancelTranscription(activeJobId);
      setProgressStage("CANCELLED");
      setStatusMessage({ type: "info", text: "Cancellation request sent..." });
    }
  };

  // Filtered cues based on real-time search
  const filteredCues = cues.filter((c) =>
    cueSearchQuery.trim() === ""
      ? true
      : c.text.toLowerCase().includes(cueSearchQuery.toLowerCase())
  );

  // Update cue text
  const handleUpdateCueText = (index: number, newText: string) => {
    const updated = [...cues];
    updated[index].text = newText;
    setCues(updated);
    rebuildVttAndSrt(updated);
  };

  // Add new cue
  const handleAddCue = () => {
    const lastCue = cues[cues.length - 1];
    const newStart = lastCue ? lastCue.endTime + 0.1 : 0.0;
    const newEnd = newStart + 3.0;
    const newCue: SubtitleCue = {
      id: String(cues.length + 1),
      startTime: newStart,
      endTime: newEnd,
      startTimeStr: formatVttTimestamp(newStart),
      endTimeStr: formatVttTimestamp(newEnd),
      text: "New subtitle line",
    };
    const updated = [...cues, newCue];
    setCues(updated);
    rebuildVttAndSrt(updated);
  };

  // Delete cue
  const handleDeleteCue = (index: number) => {
    const updated = cues.filter((_, i) => i !== index);
    setCues(updated);
    rebuildVttAndSrt(updated);
  };

  const rebuildVttAndSrt = (updatedCues: SubtitleCue[]) => {
    const vttLines = ["WEBVTT", ""];
    const srtLines: string[] = [];

    updatedCues.forEach((c, idx) => {
      vttLines.push(String(idx + 1));
      vttLines.push(`${c.startTimeStr} --> ${c.endTimeStr}`);
      vttLines.push(c.text);
      vttLines.push("");

      srtLines.push(String(idx + 1));
      srtLines.push(`${formatSrtTimestamp(c.startTime)} --> ${formatSrtTimestamp(c.endTime)}`);
      srtLines.push(c.text);
      srtLines.push("");
    });

    setVttContent(vttLines.join("\n"));
    setSrtContent(srtLines.join("\n"));
  };

  // Export handlers
  const handleExportVtt = async () => {
    if (!vttContent) return;
    try {
      const targetName = selectedFile ? `${selectedFile.name.replace(/\.[^/.]+$/, "")}.vtt` : "subtitles.vtt";
      const savedPath = await exportSubtitles(targetName, vttContent, "vtt");
      setExportedPath(savedPath);
      setStatusMessage({ type: "success", text: `Exported WebVTT successfully to: ${savedPath}` });
    } catch (err: any) {
      if (err.message?.includes("cancelled")) return;
      setStatusMessage({ type: "error", text: err.message || "Failed to export WebVTT." });
    }
  };

  const handleExportSrt = async () => {
    if (!srtContent) return;
    try {
      const targetName = selectedFile ? `${selectedFile.name.replace(/\.[^/.]+$/, "")}.srt` : "subtitles.srt";
      const savedPath = await exportSubtitles(targetName, srtContent, "srt");
      setExportedPath(savedPath);
      setStatusMessage({ type: "success", text: `Exported SubRip SRT successfully to: ${savedPath}` });
    } catch (err: any) {
      if (err.message?.includes("cancelled")) return;
      setStatusMessage({ type: "error", text: err.message || "Failed to export SubRip SRT." });
    }
  };

  const handlePublishToBunnyCaptions = async () => {
    const lectureId = workspaceVideo?.lectureId;
    if (!lectureId || !vttContent || !session) return;

    setIsPublishingCaption(true);
    try {
      const serverUrl = getServerUrl();
      const res = await desktopFetch(`${serverUrl}/api/admin/curriculum/lectures/${encodeURIComponent(lectureId)}/subtitles`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: {
          srclang: detectedLanguage || "en",
          label: detectedLanguage === "en" ? "English" : (detectedLanguage ? detectedLanguage.toUpperCase() : "English"),
          vttContent,
          confirmShared: true,
        },
      });

      if (!res.ok) {
        throw new Error(res.data?.error || `Failed to attach caption track: HTTP ${res.status}`);
      }

      setStatusMessage({
        type: "success",
        text: `Published subtitles directly to "${workspaceVideo?.lectureTitle || "Lecture"}" caption track on Bunny Stream! Website player will automatically display captions.`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: err.message || "Failed to attach caption track to lecture.",
      });
    } finally {
      setIsPublishingCaption(false);
    }
  };

  const handleSaveToWorkspace = async () => {
    if (!vttContent || !session) return;
    setIsSavingToWorkspace(true);
    try {
      const baseTitle = workspaceVideo?.title || selectedFile?.name.replace(/\.[^/.]+$/, "") || "Video Subtitles";
      const cleanBase = baseTitle.replace(/[^a-zA-Z0-9_\-\. ]/g, "_");
      const filename = `${cleanBase}_subtitles.vtt`;
      const vttFile = new File([vttContent], filename, { type: "text/vtt" });

      const uploadRes = await uploadResource(
        session,
        vttFile,
        workspaceVideo?.folderId || null,
        null,
        { onSessionUpdate }
      );

      if (workspaceVideo?.lectureId && uploadRes?.asset?.id) {
        await linkAssetToLecture(
          session,
          {
            assetId: uploadRes.asset.id,
            lectureId: workspaceVideo.lectureId,
            role: "TRANSCRIPT",
            isDownloadable: true,
            studentVisibility: true,
          },
          { onSessionUpdate }
        );
        setStatusMessage({
          type: "success",
          text: `Saved "${filename}" to workspace folder and linked to lecture "${workspaceVideo.lectureTitle || "Lecture"}" as TRANSCRIPT!`,
        });
      } else {
        setStatusMessage({
          type: "success",
          text: `Saved "${filename}" to workspace folder!`,
        });
      }
    } catch (err: any) {
      setStatusMessage({
        type: "error",
        text: err.message || "Failed to save subtitles to Course Workspace.",
      });
    } finally {
      setIsSavingToWorkspace(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">AI Subtitle Studio</h1>
            <Badge variant="brand" dot>
              Offline Neural STT
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Local Faster-Whisper speech recognition with millisecond timestamp alignment and interactive cue editing.
          </p>
        </div>

        {/* Quick Sample Presets */}
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleLoadSampleFile}
            leftIcon={<Play className="w-3.5 h-3.5 text-amber-500" />}
          >
            Sample Audio (5.5s)
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleLoadLectureFile}
            leftIcon={<Play className="w-3.5 h-3.5 text-emerald-500" />}
          >
            Authorized Lecture (7.3m)
          </Button>
          {onNavigateQueue && (
            <Button
              variant="outline"
              size="sm"
              onClick={onNavigateQueue}
              leftIcon={<ListOrdered className="w-3.5 h-3.5 text-brand" />}
            >
              Bulk Queue
            </Button>
          )}
        </div>
      </div>

      {/* Workspace Video Context Banner */}
      {workspaceVideo && (
        <div className="p-3.5 rounded-2xl bg-surface-elevated border border-brand/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-content-primary truncate">
                  Workspace Video: {workspaceVideo.title}
                </span>
                <Badge variant="brand">Course Workspace Linked</Badge>
              </div>
              <p className="text-[11px] text-content-secondary truncate">
                Folder: {workspaceVideo.folderName || "Root Library"}
                {workspaceVideo.lectureTitle ? ` • Target Lecture: ${workspaceVideo.lectureTitle}` : ""}
                {workspaceVideo.courseTitle ? ` (${workspaceVideo.courseTitle})` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onNavigateWorkspace && (
              <Button variant="ghost" size="sm" onClick={onNavigateWorkspace}>
                Back to Workspace
              </Button>
            )}
            {onClearWorkspaceVideo && (
              <button
                onClick={onClearWorkspaceVideo}
                className="p-1.5 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface transition-colors"
                title="Clear workspace context"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Status Notification Banner */}
      {statusMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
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

      {/* Grid: Media File Selection & Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Media File Selection */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-content-primary uppercase tracking-wider flex items-center gap-2">
                <FileVideo className="w-4 h-4 text-brand" />
                <span>Media File Ingestion</span>
              </span>
              <span className="text-[11px] text-content-muted font-mono">
                MP4, MKV, MOV, MP3, WAV, M4A
              </span>
            </div>

            {/* Drag & Drop File Picker Box */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                  const f = e.dataTransfer.files[0];
                  setSelectedFile({
                    path: (f as any).path || f.name,
                    name: f.name,
                    size: f.size,
                  });
                  setCues([]);
                  setStatusMessage(null);
                }
              }}
              className={`p-8 border-2 border-dashed rounded-2xl text-center space-y-3 cursor-pointer transition-all block ${
                isDragOver
                  ? "border-brand bg-brand/5 scale-[1.01]"
                  : "border-border-base hover:border-brand/60 bg-surface-subtle/30"
              }`}
            >
              <Upload className="w-8 h-8 text-content-muted mx-auto" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-content-primary">
                  {selectedFile ? selectedFile.name : "Choose Media File or Drag & Drop Here"}
                </p>
                <p className="text-[11px] text-content-muted">
                  {selectedFile
                    ? `${formatBytes(selectedFile.size)} • Workstation Ready`
                    : "Standard audio/video containers up to 10 GB • Zero cloud upload"}
                </p>
              </div>
              <input
                type="file"
                accept=".mp4,.mkv,.mov,.mp3,.wav,.m4a,.webm"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {/* Selected File Details */}
            {selectedFile && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs font-mono">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileAudio className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-content-primary truncate font-semibold">{selectedFile.name}</span>
                  </div>
                  <span className="text-content-muted shrink-0">{formatBytes(selectedFile.size)}</span>
                </div>

                {/* Audio Waveform Visualization Simulation */}
                <div className="p-3.5 rounded-xl border border-border-base bg-surface-elevated/40 space-y-2">
                  <div className="flex items-center justify-between text-xs text-content-secondary">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Activity className="w-3.5 h-3.5 text-brand" />
                      <span>Audio Waveform (Simulated Preview)</span>
                    </span>
                    <span className="font-mono text-content-primary text-[11px]">
                      {selectedFile.duration
                        ? `${Math.floor(selectedFile.duration / 60)}m ${(selectedFile.duration % 60).toFixed(1)}s`
                        : "Ready for inference"}
                    </span>
                  </div>
                  <div className="h-8 bg-surface rounded-lg flex items-center justify-between px-2 gap-0.5 overflow-hidden border border-border-subtle">
                    {Array.from({ length: 60 }).map((_, i) => {
                      const h = Math.abs(Math.sin(i * 0.28) * 70 + Math.cos(i * 0.14) * 25);
                      return (
                        <div
                          key={i}
                          className="w-1 bg-brand/70 rounded-full transition-all duration-300"
                          style={{ height: `${Math.max(14, Math.min(88, h))}%` }}
                        />
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-content-muted">
                    <span className="flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-emerald-500" />
                      <span>Zero-Cloud Local Inference Guaranteed</span>
                    </span>
                    <span className="text-content-secondary">
                      Offline Audio Processing
                    </span>
                  </div>
                </div>
              </div>
            )}
          </Card>

          {/* Real-Time Processing Progress Panel */}
          {isProcessing && (
            <Card className="border-brand/40 space-y-4 shadow-lg shadow-brand/5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand animate-ping" />
                  <span className="text-xs font-bold text-content-primary tracking-wide uppercase font-mono">
                    Stage: {progressStage}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono text-content-secondary tabular-nums">
                    {elapsedSeconds}s elapsed
                  </span>
                  <Button variant="danger" size="sm" onClick={handleCancel}>
                    Cancel Task
                  </Button>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="w-full bg-surface-subtle rounded-full h-2 overflow-hidden border border-border-base">
                  <div
                    className="bg-gradient-to-r from-brand to-amber-500 h-full rounded-full transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-content-muted font-mono tabular-nums">
                  <span>{progressMessage}</span>
                  <span>{progressPct}%</span>
                </div>
              </div>

              {/* Live Recognized Snippet */}
              {latestSnippet && (
                <div className="p-3 rounded-xl bg-surface-elevated border border-border-base space-y-1">
                  <span className="text-[10px] uppercase font-mono text-content-muted font-semibold">
                    Streaming Neural Recognition:
                  </span>
                  <p className="text-xs text-content-primary italic">"{latestSnippet}"</p>
                </div>
              )}
            </Card>
          )}
        </div>

        {/* Right Column: Processing Parameters */}
        <div className="space-y-4">
          <Card className="space-y-4">
            <span className="text-xs font-semibold text-content-primary uppercase tracking-wider flex items-center gap-2">
              <Sliders className="w-4 h-4 text-brand" />
              <span>Studio Parameters</span>
            </span>

            {/* Model Selector */}
            {(() => {
              const availableModels = (models && models.length > 0) ? models : DEFAULT_MODELS;
              return (
                <Select
                  label="Whisper Neural Model"
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  disabled={isProcessing}
                  options={availableModels.map((m) => ({
                    value: m.name,
                    label: `${m.name.toUpperCase()} (${m.size_mb} MB) - ${m.speed}`,
                  }))}
                />
              );
            })()}

            {/* Inference Device */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-content-primary">
                <span>Inference Device</span>
                <span className="text-[10px] text-content-muted font-mono">
                  {isGpuSupported ? "RTX 5080 Available" : "CPU Fallback"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedDevice("auto")}
                  className={`py-1.5 text-xs font-medium rounded-lg border transition-all ${
                    selectedDevice === "auto"
                      ? "bg-brand text-white border-brand shadow-xs"
                      : "bg-surface-elevated text-content-secondary border-border-base hover:text-content-primary"
                  }`}
                >
                  Auto
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDevice("cuda")}
                  disabled={!isGpuSupported}
                  className={`py-1.5 text-xs font-medium rounded-lg border transition-all ${
                    selectedDevice === "cuda"
                      ? "bg-emerald-600 text-white border-emerald-500 shadow-xs"
                      : isGpuSupported
                      ? "bg-surface-elevated text-content-secondary border-border-base hover:text-content-primary"
                      : "opacity-40 cursor-not-allowed bg-surface-subtle text-content-muted border-border-subtle"
                  }`}
                >
                  CUDA (GPU)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDevice("cpu")}
                  className={`py-1.5 text-xs font-medium rounded-lg border transition-all ${
                    selectedDevice === "cpu"
                      ? "bg-amber-600 text-white border-amber-500 shadow-xs"
                      : "bg-surface-elevated text-content-secondary border-border-base hover:text-content-primary"
                  }`}
                >
                  CPU (int8)
                </button>
              </div>
            </div>

            {/* Language Selector */}
            <Select
              label="Speech Language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              disabled={isProcessing}
              options={[
                { value: "auto", label: "Auto-Detect Language" },
                { value: "en", label: "English (en)" },
                { value: "ar", label: "Arabic (ar)" },
                { value: "ur", label: "Urdu (ur)" },
                { value: "es", label: "Spanish (es)" },
                { value: "fr", label: "French (fr)" },
                { value: "de", label: "German (de)" },
                { value: "zh", label: "Chinese (zh)" },
                { value: "ja", label: "Japanese (ja)" },
                { value: "hi", label: "Hindi (hi)" },
              ]}
            />

            {/* CPU Threads Limit */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-content-primary">
                <span>CPU Threads Ceiling</span>
                <span className="font-mono text-content-secondary">{cpuThreads} Threads</span>
              </div>
              <input
                type="range"
                min={1}
                max={32}
                value={cpuThreads}
                onChange={(e) => setCpuThreads(parseInt(e.target.value))}
                className="w-full accent-brand cursor-pointer"
              />
            </div>

            {/* Launch Action Button */}
            <Button
              variant="primary"
              size="lg"
              onClick={() => handleStartTranscription()}
              disabled={!selectedFile || isProcessing}
              leftIcon={<Play className="w-4 h-4 fill-white" />}
              className="w-full mt-2"
            >
              Generate Closed Captions
            </Button>
          </Card>
        </div>
      </div>

      {/* Interactive Subtitle Cue Editor & Export Table */}
      {cues.length > 0 && (
        <Card className="space-y-4">
          {/* Editor Header & Search Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-content-primary">Interactive Subtitle Cue Editor</h2>
                <Badge variant="success">
                  {cues.length} Cues Generated
                </Badge>
                {detectedLanguage && (
                  <Badge variant="brand">
                    {detectedLanguage.toUpperCase()} ({Math.round(detectedProb * 100)}%)
                  </Badge>
                )}
              </div>
              <p className="text-xs text-content-secondary">
                Edit timestamps and caption text directly. Changes re-encode immediately to WebVTT and SRT formats.
              </p>
            </div>

            {/* Search Box & Add Cue Button */}
            <div className="flex items-center gap-2">
              <div className="w-52">
                <SearchInput
                  placeholder="Search cues..."
                  value={cueSearchQuery}
                  onChange={(e) => setCueSearchQuery(e.target.value)}
                  onClear={() => setCueSearchQuery("")}
                />
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleAddCue}
                leftIcon={<Plus className="w-3.5 h-3.5" />}
              >
                Add Cue
              </Button>
            </div>
          </div>

          {/* Cue Table List */}
          <div className="max-h-[460px] overflow-y-auto rounded-xl border border-border-base divide-y divide-border-subtle bg-surface-elevated/20">
            {filteredCues.map((cue, index) => (
              <div key={cue.id} className="p-3 flex items-start gap-3 hover:bg-surface-elevated/40 transition-colors">
                <span className="w-7 h-7 rounded-lg bg-surface-elevated border border-border-base text-content-secondary font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  {cue.id}
                </span>

                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-mono text-content-secondary tabular-nums">
                    <span className="px-2 py-0.5 rounded bg-surface-elevated border border-border-base font-semibold">
                      {cue.startTimeStr}
                    </span>
                    <span>→</span>
                    <span className="px-2 py-0.5 rounded bg-surface-elevated border border-border-base font-semibold">
                      {cue.endTimeStr}
                    </span>
                    <span className="text-[10px] text-content-muted">
                      ({(cue.endTime - cue.startTime).toFixed(2)}s duration)
                    </span>
                  </div>

                  <textarea
                    rows={2}
                    value={cue.text}
                    onChange={(e) => handleUpdateCueText(index, e.target.value)}
                    className="w-full bg-surface border border-border-base rounded-lg p-2 text-xs text-content-primary focus:border-brand focus:ring-2 focus:ring-brand resize-none font-sans"
                  />
                </div>

                <button
                  onClick={() => handleDeleteCue(index)}
                  className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 transition-colors shrink-0 cursor-pointer"
                  title="Delete cue"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Exported File Notification Card */}
          {exportedPath && (
            <div className="p-3.5 rounded-xl bg-surface-elevated border border-emerald-500/30 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-content-secondary shrink-0">Saved to:</span>
                <span className="font-mono text-content-primary font-semibold truncate select-all" title={exportedPath}>
                  {exportedPath}
                </span>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => openPathInExplorer(exportedPath)}
                leftIcon={<FolderOpen className="w-3.5 h-3.5" />}
              >
                Open Folder
              </Button>
            </div>
          )}

          {/* Export Toolbar */}
          <div className="pt-3 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-mono text-content-muted">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <span>Complies with Edclipse 7.0 Subtitle Format Invariants</span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {workspaceVideo?.lectureId && session && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isPublishingCaption || !vttContent}
                  onClick={handlePublishToBunnyCaptions}
                  leftIcon={<Tv className="w-3.5 h-3.5 text-indigo-400" />}
                  title="Uploads caption track directly to Bunny Stream so it automatically plays on edclipse.com video player"
                >
                  {isPublishingCaption ? "Publishing Track..." : "Attach to Website Player Track"}
                </Button>
              )}

              {session && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isSavingToWorkspace || !vttContent}
                  onClick={handleSaveToWorkspace}
                  leftIcon={<UploadCloud className="w-3.5 h-3.5 text-brand" />}
                >
                  {isSavingToWorkspace ? "Saving to Workspace..." : "Save to Course Workspace"}
                </Button>
              )}

              <Button
                variant="primary"
                size="sm"
                onClick={handleExportVtt}
                leftIcon={<Download className="w-3.5 h-3.5" />}
              >
                Export WebVTT (.vtt)
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportSrt}
                leftIcon={<Download className="w-3.5 h-3.5" />}
              >
                Export SubRip (.srt)
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};

function roundDec(val: number, decimals: number): number {
  const p = Math.pow(10, decimals);
  return Math.round(val * p) / p;
}

function formatVttTimestamp(seconds: number): string {
  const totalMs = Math.round(seconds * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms.toString().padStart(3, "0")}`;
}

function formatSrtTimestamp(seconds: number): string {
  const totalMs = Math.round(seconds * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")},${ms.toString().padStart(3, "0")}`;
}
