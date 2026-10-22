import React, { useState, useEffect } from "react";
import { Modal } from "./ui/Modal";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import {
  DesktopVideoItem,
  DesktopSession,
  DesktopVideoPreviewResponse,
} from "../types";
import { fetchVideoPreview } from "../services/desktopVideo";
import { Play, Shield, Clock, HardDrive, AlertTriangle, RefreshCw, Layers } from "lucide-react";

export interface VideoPreviewModalProps {
  video: DesktopVideoItem | null;
  isOpen: boolean;
  onClose: () => void;
  session: DesktopSession | null;
  onSessionUpdate?: (updated: DesktopSession) => void;
}

export const VideoPreviewModal: React.FC<VideoPreviewModalProps> = ({
  video,
  isOpen,
  onClose,
  session,
  onSessionUpdate,
}) => {
  const [previewData, setPreviewData] = useState<DesktopVideoPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const abortController = new AbortController();

    async function loadPreview() {
      if (!isOpen || !video || !session) {
        setPreviewData(null);
        setError(null);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const res = await fetchVideoPreview(
          video.id,
          session,
          onSessionUpdate,
          abortController.signal
        );
        if (isMounted) {
          setPreviewData(res);
        }
      } catch (err: any) {
        if (isMounted && err.name !== "AbortError") {
          setError(err.message || "Failed to load secure video preview embed.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadPreview();

    return () => {
      isMounted = false;
      abortController.abort();
    };
  }, [isOpen, video?.id, session?.accessToken]);

  if (!video) return null;

  const formatDuration = (seconds: number): string => {
    if (!seconds || seconds <= 0) return "--:--";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hrs > 0) {
      return `${hrs}:${String(remMins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
  };

  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes <= 0) return "0 MB";
    const mb = bytes / (1024 * 1024);
    if (mb < 1000) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <Play className="w-4 h-4 text-brand fill-brand" />
          <span className="truncate max-w-md">{video.title}</span>
        </div>
      }
      subtitle={`GUID: ${video.id}`}
      maxWidth="xl"
      footer={
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-2 text-[11px] text-content-muted">
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
            <span>Short-lived signed embed token (expires in 5m)</span>
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close Preview
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Video Player Container */}
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-border-base shadow-inner">
          {isLoading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white gap-3">
              <RefreshCw className="w-6 h-6 animate-spin text-brand" />
              <p className="text-xs text-white/80">Requesting signed playback token from Bunny CDN...</p>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-surface text-content-primary">
              <AlertTriangle className="w-8 h-8 text-rose-500 mb-2" />
              <p className="text-sm font-semibold text-rose-400 mb-1">Playback Unavailable</p>
              <p className="text-xs text-content-secondary max-w-sm mb-4">{error}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setError(null);
                  setIsLoading(true);
                  if (session) {
                    fetchVideoPreview(video.id, session, onSessionUpdate)
                      .then((res) => setPreviewData(res))
                      .catch((e) => setError(e.message))
                      .finally(() => setIsLoading(false));
                  }
                }}
              >
                Retry Request
              </Button>
            </div>
          ) : previewData?.embedUrl ? (
            <iframe
              src={previewData.embedUrl}
              className="w-full h-full border-0"
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              title={`Preview of ${video.title}`}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-white/60 text-xs">
              No preview stream available.
            </div>
          )}
        </div>

        {/* Video Technical Metadata Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-2.5 rounded-xl bg-surface-elevated border border-border-subtle flex items-center gap-2">
            <Clock className="w-4 h-4 text-content-muted shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] text-content-muted uppercase tracking-wider font-semibold">Duration</p>
              <p className="text-xs font-mono font-bold text-content-primary">{formatDuration(video.length)}</p>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-surface-elevated border border-border-subtle flex items-center gap-2">
            <HardDrive className="w-4 h-4 text-content-muted shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] text-content-muted uppercase tracking-wider font-semibold">Size</p>
              <p className="text-xs font-mono font-bold text-content-primary">{formatBytes(video.storageSize)}</p>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-surface-elevated border border-border-subtle flex items-center gap-2">
            <Layers className="w-4 h-4 text-content-muted shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] text-content-muted uppercase tracking-wider font-semibold">Resolutions</p>
              <p className="text-xs font-mono font-bold text-content-primary truncate">
                {Array.isArray(video.availableResolutions)
                  ? video.availableResolutions.length > 0
                    ? video.availableResolutions.join(", ")
                    : "Default"
                  : String(video.availableResolutions || "Default")}
              </p>
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-surface-elevated border border-border-subtle flex items-center justify-between">
            <div className="min-w-0">
              <p className="text-[10px] text-content-muted uppercase tracking-wider font-semibold">Status</p>
              <p className="text-xs font-semibold text-content-primary">{video.status}</p>
            </div>
            <Badge
              variant={
                video.status === "READY"
                  ? "success"
                  : video.status === "PROCESSING"
                  ? "info"
                  : video.status === "FAILED"
                  ? "danger"
                  : "warning"
              }
              size="sm"
              dot
            >
              {video.status}
            </Badge>
          </div>
        </div>

        {/* Existing Lecture Assignments Strip */}
        {video.assignedLectures && video.assignedLectures.length > 0 && (
          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-content-primary">Linked Curriculum Lectures</span>
              <Badge variant="neutral" size="sm">
                {video.assignedLectures.length} {video.assignedLectures.length === 1 ? "Lecture" : "Lectures"}
              </Badge>
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
              {video.assignedLectures.map((lec) => (
                <div
                  key={lec.lectureId}
                  className="p-2 rounded-lg bg-surface border border-border-base text-xs flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-content-primary truncate">{lec.lectureTitle}</p>
                    <p className="text-[11px] text-content-muted truncate">
                      {lec.courseTitle} &bull; {lec.sectionTitle}
                    </p>
                  </div>
                  <Badge variant={lec.lectureStatus === "PUBLISHED" ? "success" : "neutral"} size="sm">
                    {lec.lectureStatus}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
