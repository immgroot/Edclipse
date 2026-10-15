import React, { useState } from "react";
import { Modal } from "./ui/Modal";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { DesktopVideoItem } from "../types";
import {
  FileVideo,
  Copy,
  Check,
  Clock,
  HardDrive,
  Eye,
  Calendar,
  Layers,
  BookOpen,
  AlertCircle,
  Play,
} from "lucide-react";

export interface VideoDetailsModalProps {
  video: DesktopVideoItem | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenPreview?: (video: DesktopVideoItem) => void;
}

export const VideoDetailsModal: React.FC<VideoDetailsModalProps> = ({
  video,
  isOpen,
  onClose,
  onOpenPreview,
}) => {
  const [copiedGuid, setCopiedGuid] = useState<boolean>(false);

  if (!video) return null;

  const handleCopyGuid = () => {
    navigator.clipboard.writeText(video.id);
    setCopiedGuid(true);
    setTimeout(() => setCopiedGuid(false), 2000);
  };

  const formatDuration = (seconds: number): string => {
    if (!seconds || seconds <= 0) return "--:--";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hrs > 0) {
      return `${hrs}h ${remMins}m ${secs}s`;
    }
    return `${mins}m ${secs}s`;
  };

  const formatBytes = (bytes: number): string => {
    if (!bytes || bytes <= 0) return "0 MB";
    const mb = bytes / (1024 * 1024);
    if (mb < 1000) return `${mb.toFixed(2)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  };

  const formatDate = (iso: string): string => {
    try {
      return new Date(iso).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <FileVideo className="w-4 h-4 text-brand" />
          <span>Video Asset Details</span>
        </div>
      }
      subtitle={video.title}
      maxWidth="lg"
      footer={
        <div className="flex items-center justify-between w-full">
          {onOpenPreview && (
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Play className="w-3.5 h-3.5 fill-current" />}
              onClick={() => {
                onClose();
                onOpenPreview(video);
              }}
            >
              Play Preview
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* GUID Identifier Card */}
        <div className="p-3 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[10px] font-semibold text-content-muted uppercase tracking-wider block">
              Bunny Stream Video GUID
            </span>
            <code className="text-xs font-mono font-bold text-content-primary select-all break-all">
              {video.id}
            </code>
          </div>
          <button
            onClick={handleCopyGuid}
            className="p-2 rounded-lg bg-surface hover:bg-surface-subtle border border-border-subtle text-content-secondary hover:text-content-primary transition-colors shrink-0 cursor-pointer"
            title="Copy GUID to clipboard"
          >
            {copiedGuid ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Technical Specs Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle">
            <div className="flex items-center gap-1.5 text-content-secondary mb-1">
              <Clock className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Duration</span>
            </div>
            <p className="text-xs font-mono font-bold text-content-primary">{formatDuration(video.length)}</p>
          </div>

          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle">
            <div className="flex items-center gap-1.5 text-content-secondary mb-1">
              <HardDrive className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Storage Size</span>
            </div>
            <p className="text-xs font-mono font-bold text-content-primary">{formatBytes(video.storageSize)}</p>
          </div>

          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle">
            <div className="flex items-center gap-1.5 text-content-secondary mb-1">
              <Eye className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Views</span>
            </div>
            <p className="text-xs font-mono font-bold text-content-primary">{video.views.toLocaleString()}</p>
          </div>

          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle">
            <div className="flex items-center gap-1.5 text-content-secondary mb-1">
              <Layers className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Dimensions</span>
            </div>
            <p className="text-xs font-mono font-bold text-content-primary">
              {video.width > 0 && video.height > 0 ? `${video.width} × ${video.height}` : "Auto"}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle">
            <div className="flex items-center gap-1.5 text-content-secondary mb-1">
              <Calendar className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Uploaded</span>
            </div>
            <p className="text-[11px] font-medium text-content-primary truncate">{formatDate(video.dateUploaded)}</p>
          </div>

          <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-subtle">
            <div className="flex items-center gap-1.5 text-content-secondary mb-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium">Transcoding</span>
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
              {video.status} (Code {video.rawStatusCode})
            </Badge>
          </div>
        </div>

        {/* Resolutions */}
        <div className="p-3 rounded-xl bg-surface border border-border-base">
          <span className="text-xs font-bold text-content-primary block mb-2">Available CDN Resolutions</span>
          <div className="flex flex-wrap gap-1.5">
            {(Array.isArray(video.availableResolutions)
              ? video.availableResolutions
              : typeof video.availableResolutions === "string"
              ? (video.availableResolutions as string).split(",").map((s) => s.trim()).filter(Boolean)
              : []
            ).map((res) => (
              <Badge key={res} variant="neutral" size="sm">
                {res}
              </Badge>
            ))}
            {(!video.availableResolutions || (Array.isArray(video.availableResolutions) && video.availableResolutions.length === 0)) && (
              <span className="text-xs text-content-muted">Standard definition only</span>
            )}
            {video.hasMP4Fallback && (
              <Badge variant="brand" size="sm">
                MP4 Fallback
              </Badge>
            )}
          </div>
        </div>

        {/* Lecture Assignments Section */}
        <div className="p-3 rounded-xl bg-surface border border-border-base space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-brand" />
              <span className="text-xs font-bold text-content-primary">Curriculum Lecture Assignments</span>
            </div>
            {video.isAssigned ? (
              <Badge variant={video.assignedCount > 1 ? "warning" : "success"} size="sm">
                {video.assignedCount > 1 ? `Shared: ${video.assignedCount} Lectures` : "Assigned (1)"}
              </Badge>
            ) : (
              <Badge variant="neutral" size="sm">
                Unassigned Asset
              </Badge>
            )}
          </div>

          {video.assignedCount > 1 && (
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Shared Asset Warning:</strong> This Bunny video GUID is linked to multiple lectures. Subtitle
                modifications will impact all attached courses.
              </span>
            </div>
          )}

          {video.assignedLectures && video.assignedLectures.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {video.assignedLectures.map((lec) => (
                <div
                  key={lec.lectureId}
                  className="p-2.5 rounded-lg bg-surface-elevated border border-border-subtle flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-content-primary truncate">{lec.lectureTitle}</p>
                    <p className="text-[11px] text-content-muted mt-0.5 truncate">
                      {lec.courseTitle} &bull; {lec.sectionTitle}
                    </p>
                  </div>
                  <Badge variant={lec.lectureStatus === "PUBLISHED" ? "success" : "neutral"} size="sm">
                    {lec.lectureStatus}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-content-muted py-2">
              This video asset is currently not linked to any course curriculum lectures in PostgreSQL.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
};
