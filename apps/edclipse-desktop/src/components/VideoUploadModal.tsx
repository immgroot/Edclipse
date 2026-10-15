import React, { useState, useRef, useEffect } from "react";
import { Modal } from "./ui/Modal";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import {
  DesktopSession,
  DesktopUploadProgress,
  DesktopVideoUploadTicket,
  UploadHistoryEntry,
  VideoProcessingStatus,
} from "../types";
import {
  createVideoUploadTicket,
  verifyVideoUploadCompletion,
  fetchVideoStatus,
} from "../services/desktopVideo";
import {
  DesktopTusUploadController,
  validateVideoFile,
  formatFileSize,
  SUPPORTED_VIDEO_EXTENSIONS,
} from "../services/desktopTusUploader";
import {
  Upload,
  FileVideo,
  Play,
  Pause,
  RotateCcw,
  X,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Gauge,
  HardDrive,
  Copy,
  Check,
  Sparkles,
} from "lucide-react";

export interface VideoUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: DesktopSession | null;
  onSessionUpdate?: (updated: DesktopSession) => void;
  onUploadSuccess?: (entry: UploadHistoryEntry) => void;
  onOpenStudioWithGuid?: (guid: string) => void;
}

export const VideoUploadModal: React.FC<VideoUploadModalProps> = ({
  isOpen,
  onClose,
  session,
  onSessionUpdate,
  onUploadSuccess,
  onOpenStudioWithGuid,
}) => {
  const canUpload = Boolean(session?.capabilities?.["content.curriculum.video.upload"]);

  // File & Form State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoTitle, setVideoTitle] = useState<string>("");
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Upload Engine & Controller State
  const uploaderRef = useRef<DesktopTusUploadController | null>(null);
  const [progress, setProgress] = useState<DesktopUploadProgress>({
    state: "idle",
    percentage: 0,
    bytesUploaded: 0,
    totalBytes: 0,
  });

  // Post-Upload & Ticket State
  const [currentTicket, setCurrentTicket] = useState<DesktopVideoUploadTicket | null>(null);
  const [completedGuid, setCompletedGuid] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState<VideoProcessingStatus | null>(null);
  const [rawStatusCode, setRawStatusCode] = useState<number | null>(null);
  const [copiedGuid, setCopiedGuid] = useState<boolean>(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Initialize or reset controller on open/close
  useEffect(() => {
    if (!isOpen) {
      if (uploaderRef.current && (progress.state === "uploading" || progress.state === "resuming")) {
        uploaderRef.current.pause();
      }
      // Reset form on modal close if completed or idle
      if (progress.state === "completed" || progress.state === "idle") {
        resetForm();
      }
    }
  }, [isOpen]);

  // Prevent orphaned background uploads on component unmount
  useEffect(() => {
    return () => {
      if (uploaderRef.current) {
        uploaderRef.current.cancel();
      }
    };
  }, []);

  // Demo state hydration for headless screenshot verification
  useEffect(() => {
    if (typeof window === "undefined" || !isOpen) return;
    const hash = window.location.hash;

    if (hash.includes("demo_upload_uploading")) {
      setSelectedFile(new File([""], "1-01 - Course Introduction.mp4", { type: "video/mp4" }));
      setVideoTitle("1-01 - Course Introduction & Architectural Overview");
      setProgress({
        state: "uploading",
        percentage: 64,
        bytesUploaded: 320 * 1024 * 1024,
        totalBytes: 500 * 1024 * 1024,
        speedFormatted: "4.8 MB/s",
        timeRemainingFormatted: "37s",
        chunkIndex: 64,
        totalChunks: 100,
      });
    } else if (hash.includes("demo_upload_paused")) {
      setSelectedFile(new File([""], "1-02 - Environment Setup.mp4", { type: "video/mp4" }));
      setVideoTitle("1-02 - Installing Dependencies & Python Environment");
      setProgress({
        state: "paused",
        percentage: 42,
        bytesUploaded: 210 * 1024 * 1024,
        totalBytes: 500 * 1024 * 1024,
        speedFormatted: "0 KB/s",
        timeRemainingFormatted: "--",
        chunkIndex: 42,
        totalChunks: 100,
      });
    } else if (hash.includes("demo_upload_completed")) {
      setSelectedFile(new File([""], "1-01 - Course Introduction.mp4", { type: "video/mp4" }));
      setVideoTitle("1-01 - Course Introduction & Architectural Overview");
      setCompletedGuid("b8c4598a-4d22-45bb-b68a-f5e5dfad4101");
      setProcessingStatus("PROCESSING");
      setRawStatusCode(2);
      setProgress({
        state: "completed",
        percentage: 100,
        bytesUploaded: 154200000,
        totalBytes: 154200000,
      });
    } else if (hash.includes("demo_upload_selected")) {
      setSelectedFile(new File([""], "01-ethical-hacking-intro.mp4", { type: "video/mp4" }));
      setVideoTitle("01 - Ethical Hacking from Scratch - Lab Architecture");
    }
  }, [isOpen]);

  // Status Polling after transfer completion
  useEffect(() => {
    if (!completedGuid || !session || !isOpen) return;

    let isMounted = true;
    let timer: any = null;

    async function pollStatus() {
      if (!completedGuid || !session) return;
      try {
        const res = await fetchVideoStatus(completedGuid, session, onSessionUpdate);
        if (isMounted && res.success) {
          setProcessingStatus(res.status);
          setRawStatusCode(res.rawStatusCode);
          if (res.status === "READY" || res.status === "FAILED") {
            return; // Stop polling when terminal
          }
        }
      } catch {
        // Tolerant of transient status query errors
      }

      if (isMounted) {
        timer = setTimeout(pollStatus, 5000);
      }
    }

    pollStatus();

    return () => {
      isMounted = false;
      if (timer) clearTimeout(timer);
    };
  }, [completedGuid, session]);

  const resetForm = () => {
    setSelectedFile(null);
    setVideoTitle("");
    setValidationError(null);
    setCurrentTicket(null);
    setCompletedGuid(null);
    setProcessingStatus(null);
    setRawStatusCode(null);
    setShowCancelConfirm(false);
    setProgress({
      state: "idle",
      percentage: 0,
      bytesUploaded: 0,
      totalBytes: 0,
    });
  };

  const handleFileSelect = (file: File) => {
    const val = validateVideoFile(file);
    if (!val.valid) {
      setValidationError(val.error || "Invalid file format.");
      setSelectedFile(null);
      return;
    }

    setValidationError(null);
    setSelectedFile(file);

    // Derive initial video title from file name (strip extension)
    const baseName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
    setVideoTitle(baseName);
  };

  const onFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileSelect(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileSelect(file);
    }
  };

  // Start Upload
  const handleStartUpload = async () => {
    if (!selectedFile || !session || !canUpload) return;

    setValidationError(null);
    setShowCancelConfirm(false);

    uploaderRef.current = new DesktopTusUploadController();

    setProgress({
      state: "preparing",
      percentage: 0,
      bytesUploaded: 0,
      totalBytes: selectedFile.size,
    });

    try {
      // 1. Request presigned TUS upload ticket from backend
      const ticket = await createVideoUploadTicket(
        {
          title: videoTitle.trim() || selectedFile.name,
          fileSize: selectedFile.size,
          fileType: selectedFile.type || "video/mp4",
        },
        session,
        onSessionUpdate
      );

      if (!ticket.success || !ticket.videoId) {
        throw new Error(ticket.error || "Failed to initiate upload ticket.");
      }

      setCurrentTicket(ticket);

      // 2. Execute direct resumable TUS upload to Bunny Stream
      const result = await uploaderRef.current.start({
        file: selectedFile,
        ticket,
        onProgress: (p) => setProgress(p),
      });

      if (result.success) {
        // 3. Verify completion through server-authoritative PATCH check
        setProgress((prev) => ({
          ...prev,
          state: "verifying",
          timeRemainingFormatted: "Verifying CDN transfer...",
        }));

        const completion = await verifyVideoUploadCompletion(ticket.videoId, session, onSessionUpdate);

        setCompletedGuid(ticket.videoId);
        setProcessingStatus(completion.verifiedStatus || "PROCESSING");

        setProgress({
          state: "completed",
          percentage: 100,
          bytesUploaded: selectedFile.size,
          totalBytes: selectedFile.size,
        });

        // 4. Notify parent view & record upload history
        const historyEntry: UploadHistoryEntry = {
          id: `upl_${Date.now()}`,
          videoId: ticket.videoId,
          title: videoTitle.trim() || selectedFile.name,
          fileName: selectedFile.name,
          fileSize: selectedFile.size,
          uploadedAt: new Date().toISOString(),
          status: "completed",
          storageSize: completion.storageSize,
          duration: completion.duration,
        };
        onUploadSuccess?.(historyEntry);
      }
    } catch (err: any) {
      if (err.message === "UPLOAD_PAUSED") {
        // State already handled by controller
        return;
      }
      if (err.message === "UPLOAD_CANCELLED") {
        resetForm();
        return;
      }

      setProgress((prev) => ({
        ...prev,
        state: "failed",
        error: err.message || "Upload encountered an unexpected error.",
      }));
    }
  };

  // Pause Upload
  const handlePause = () => {
    uploaderRef.current?.pause();
    setProgress((prev) => ({
      ...prev,
      state: "paused",
    }));
  };

  // Resume Upload
  const handleResume = async () => {
    if (!uploaderRef.current || !selectedFile || !session) return;
    try {
      setProgress((prev) => ({
        ...prev,
        state: "resuming",
        timeRemainingFormatted: "Resuming...",
      }));

      const result = await uploaderRef.current.resume();
      if (result?.success && currentTicket) {
        setProgress((prev) => ({
          ...prev,
          state: "verifying",
          timeRemainingFormatted: "Verifying CDN transfer...",
        }));

        const completion = await verifyVideoUploadCompletion(currentTicket.videoId, session, onSessionUpdate);
        setCompletedGuid(currentTicket.videoId);
        setProcessingStatus(completion.verifiedStatus || "PROCESSING");

        setProgress({
          state: "completed",
          percentage: 100,
          bytesUploaded: selectedFile.size,
          totalBytes: selectedFile.size,
        });

        const historyEntry: UploadHistoryEntry = {
          id: `upl_${Date.now()}`,
          videoId: currentTicket.videoId,
          title: videoTitle.trim() || selectedFile.name,
          fileName: selectedFile.name,
          fileSize: selectedFile.size,
          uploadedAt: new Date().toISOString(),
          status: "completed",
          storageSize: completion.storageSize,
          duration: completion.duration,
        };
        onUploadSuccess?.(historyEntry);
      }
    } catch (err: any) {
      if (err.message === "UPLOAD_PAUSED") return;
      if (err.message === "UPLOAD_CANCELLED") {
        resetForm();
        return;
      }
      setProgress((prev) => ({
        ...prev,
        state: "failed",
        error: err.message || "Failed to resume upload.",
      }));
    }
  };

  // Cancel Upload
  const handleCancel = () => {
    uploaderRef.current?.cancel();
    const wasClosing = showCancelConfirm;
    resetForm();
    if (wasClosing) {
      onClose();
    }
  };

  const handleCopyGuid = () => {
    if (!completedGuid) return;
    navigator.clipboard.writeText(completedGuid);
    setCopiedGuid(true);
    setTimeout(() => setCopiedGuid(false), 2000);
  };

  const isUploading = progress.state === "uploading" || progress.state === "resuming";
  const isPaused = progress.state === "paused";
  const isVerifying = progress.state === "verifying";
  const isCompleted = progress.state === "completed";
  const isFailed = progress.state === "failed";

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (isUploading) {
          setShowCancelConfirm(true);
        } else {
          onClose();
        }
      }}
      title={
        <div className="flex items-center gap-2">
          <Upload className="w-4 h-4 text-brand" />
          <span>Upload Video to Bunny Stream</span>
        </div>
      }
      subtitle="Direct, resumable high-speed media upload to Edclipse video library"
      maxWidth="lg"
      footer={
        <div className="flex items-center justify-between w-full">
          <div>
            {isUploading && (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Pause className="w-3.5 h-3.5 text-amber-500" />}
                onClick={handlePause}
              >
                Pause
              </Button>
            )}
            {isPaused && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Play className="w-3.5 h-3.5 fill-current" />}
                onClick={handleResume}
              >
                Resume Upload
              </Button>
            )}
            {isFailed && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                onClick={handleStartUpload}
              >
                Retry Upload
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isCompleted && (
              <Button
                variant="ghost"
                size="sm"
                disabled={isVerifying}
                onClick={() => {
                  if (isUploading) {
                    setShowCancelConfirm(true);
                  } else {
                    onClose();
                  }
                }}
              >
                {isUploading ? "Cancel" : "Close"}
              </Button>
            )}

            {progress.state === "idle" && (
              <Button
                variant="primary"
                size="sm"
                disabled={!selectedFile || !canUpload || !videoTitle.trim()}
                leftIcon={<Upload className="w-3.5 h-3.5" />}
                onClick={handleStartUpload}
              >
                Start Upload
              </Button>
            )}

            {isCompleted && (
              <Button variant="primary" size="sm" onClick={onClose}>
                Done & View in Library
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Permission Barrier Banner */}
        {!canUpload && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Missing Upload Permission</p>
              <p className="mt-0.5 text-[11px] text-content-secondary">
                Your staff account lacks canonical capability{" "}
                <code className="font-mono font-bold text-rose-500">content.curriculum.video.upload</code>. Contact your
                platform founder or administrator.
              </p>
            </div>
          </div>
        )}

        {/* Cancellation Confirmation Prompt */}
        {showCancelConfirm && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>An active transfer is in progress. Are you sure you want to cancel?</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="danger" size="sm" onClick={handleCancel}>
                Yes, Cancel
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setShowCancelConfirm(false)}>
                Keep Uploading
              </Button>
            </div>
          </div>
        )}

        {/* State: Completed Banner */}
        {isCompleted && completedGuid && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold">Upload Successfully Completed!</h3>
                  <p className="text-xs text-content-secondary mt-0.5">
                    Binary transfer verified and confirmed by Bunny Stream.
                  </p>
                </div>
              </div>
              <Badge
                variant={processingStatus === "READY" ? "success" : "info"}
                size="sm"
                dot
              >
                {processingStatus === "READY"
                  ? "READY (Transcoded)"
                  : `PROCESSING (Code ${rawStatusCode ?? 1})`}
              </Badge>
            </div>

            {/* Video Identifier Box */}
            <div className="p-3 rounded-lg bg-surface border border-border-base flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-semibold text-content-muted tracking-wider block">
                  Assigned Bunny Video GUID
                </span>
                <code className="text-xs font-mono font-bold text-content-primary truncate block">
                  {completedGuid}
                </code>
              </div>
              <button
                onClick={handleCopyGuid}
                className="p-1.5 rounded-md hover:bg-surface-elevated text-content-muted hover:text-content-primary transition-colors cursor-pointer"
                title="Copy GUID"
              >
                {copiedGuid ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            {/* Workflow Bridges */}
            <div className="flex items-center justify-between pt-1 text-xs">
              {onOpenStudioWithGuid && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenStudioWithGuid(completedGuid);
                  }}
                  className="inline-flex items-center gap-1.5 text-brand hover:underline font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Open directly in AI Subtitle Studio</span>
                </button>
              )}
              <button
                onClick={resetForm}
                className="text-content-muted hover:text-content-primary transition-colors cursor-pointer ml-auto"
              >
                Upload another video
              </button>
            </div>
          </div>
        )}

        {/* State: Idle / File Selection Dropzone */}
        {progress.state === "idle" && (
          <div className="space-y-3">
            <input
              type="file"
              ref={fileInputRef}
              onChange={onFileInputChange}
              accept={SUPPORTED_VIDEO_EXTENSIONS.join(",")}
              className="hidden"
            />

            {!selectedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`p-8 rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center text-center cursor-pointer ${
                  isDragOver
                    ? "border-brand bg-brand/5 scale-[0.99]"
                    : "border-border-base hover:border-brand/50 hover:bg-surface-elevated/40"
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-surface-elevated border border-border-subtle flex items-center justify-center mb-3 text-brand shadow-sm">
                  <Upload className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-content-primary">Choose a video or drag it here</h4>
                <p className="text-xs text-content-secondary mt-1 max-w-xs">
                  MP4, MOV, MKV, WebM, AVI up to 10 GB. Fast, resumable direct transfer to Bunny Stream CDN.
                </p>
                <Button variant="secondary" size="sm" className="mt-4 pointer-events-none">
                  Select Video File
                </Button>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2 rounded-lg bg-brand/10 text-brand shrink-0">
                      <FileVideo className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-content-primary truncate">{selectedFile.name}</p>
                      <p className="text-[11px] text-content-muted mt-0.5">
                        {formatFileSize(selectedFile.size)} &bull; {selectedFile.type || "Video Asset"}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedFile(null);
                      setVideoTitle("");
                    }}
                    className="p-1 rounded-md text-content-muted hover:text-content-primary hover:bg-surface transition-colors cursor-pointer"
                    title="Remove selected file"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Title Input */}
                <div>
                  <label className="text-[11px] font-semibold text-content-secondary block mb-1">
                    Video Title in Bunny Library
                  </label>
                  <input
                    type="text"
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    placeholder="Enter video asset title..."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-surface border border-border-base text-content-primary focus:outline-none focus:ring-1 focus:ring-brand"
                    maxLength={255}
                  />
                </div>
              </div>
            )}

            {validationError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-500 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}
          </div>
        )}

        {/* State: In Progress / Uploading / Paused / Verifying / Failed */}
        {progress.state !== "idle" && !isCompleted && (
          <div className="p-4 rounded-xl bg-surface-elevated border border-border-base space-y-4">
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-content-primary truncate">{videoTitle || selectedFile?.name}</h4>
                <p className="text-[11px] text-content-muted mt-0.5">
                  {formatFileSize(progress.bytesUploaded)} of {formatFileSize(progress.totalBytes)}
                  {selectedFile && ` &bull; ${selectedFile.name}`}
                </p>
              </div>
              <Badge
                variant={
                  isFailed
                    ? "danger"
                    : isPaused
                    ? "warning"
                    : isVerifying
                    ? "brand"
                    : "info"
                }
                size="sm"
                dot
              >
                {progress.state.toUpperCase()}
              </Badge>
            </div>

            {/* Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-content-secondary">
                  {isVerifying ? "Verifying with CDN..." : `${progress.percentage}% Uploaded`}
                </span>
                <span className="font-mono text-content-muted">
                  {progress.timeRemainingFormatted ? `ETA: ${progress.timeRemainingFormatted}` : ""}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface border border-border-subtle overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    isFailed
                      ? "bg-rose-500"
                      : isPaused
                      ? "bg-amber-500"
                      : isVerifying
                      ? "bg-purple-500 animate-pulse"
                      : "bg-brand"
                  }`}
                  style={{ width: `${Math.max(2, progress.percentage)}%` }}
                />
              </div>
            </div>

            {/* Telemetry Strip */}
            <div className="grid grid-cols-3 gap-2 text-xs pt-1">
              <div className="p-2 rounded-lg bg-surface border border-border-subtle flex items-center gap-2">
                <Gauge className="w-3.5 h-3.5 text-content-muted" />
                <div className="min-w-0">
                  <span className="text-[10px] text-content-muted uppercase tracking-wider block font-semibold">Speed</span>
                  <span className="font-mono font-bold text-content-primary">{progress.speedFormatted || "0 KB/s"}</span>
                </div>
              </div>

              <div className="p-2 rounded-lg bg-surface border border-border-subtle flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 text-content-muted" />
                <div className="min-w-0">
                  <span className="text-[10px] text-content-muted uppercase tracking-wider block font-semibold">Remaining</span>
                  <span className="font-mono font-bold text-content-primary">{progress.timeRemainingFormatted || "--"}</span>
                </div>
              </div>

              <div className="p-2 rounded-lg bg-surface border border-border-subtle flex items-center gap-2">
                <HardDrive className="w-3.5 h-3.5 text-content-muted" />
                <div className="min-w-0">
                  <span className="text-[10px] text-content-muted uppercase tracking-wider block font-semibold">Chunks</span>
                  <span className="font-mono font-bold text-content-primary">
                    {progress.chunkIndex ?? 1} / {progress.totalChunks ?? 1}
                  </span>
                </div>
              </div>
            </div>

            {/* Error Banner */}
            {isFailed && progress.error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-500 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Upload Interrupted</p>
                  <p className="mt-0.5 text-[11px] text-content-secondary">{progress.error}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
