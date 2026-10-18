import React, { useState } from "react";
import {
  Video,
  FileText,
  File,
  Image as ImageIcon,
  Archive,
  Music,
  Play,
  Info,
  FolderPlus,
  Trash2,
  Link as LinkIcon,
  Sparkles,
} from "lucide-react";
import { UnifiedAssetItem, AssetType } from "../../types";

export interface AssetCardProps {
  asset: UnifiedAssetItem;
  onPreview?: (asset: UnifiedAssetItem) => void;
  onOpenInSubtitleStudio?: (asset: UnifiedAssetItem) => void;
  onInspect: (asset: UnifiedAssetItem) => void;
  onAddToFolder?: (asset: UnifiedAssetItem) => void;
  onUnlink?: (asset: UnifiedAssetItem) => void;
  currentFolderId?: string | null;
  isSelected?: boolean;
  onToggleSelect?: (assetId: string) => void;
  hasActiveSelection?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export const AssetCard: React.FC<AssetCardProps> = ({
  asset,
  onPreview,
  onOpenInSubtitleStudio,
  onInspect,
  onAddToFolder,
  onUnlink,
  currentFolderId,
  isSelected,
  onToggleSelect,
  hasActiveSelection,
}) => {
  const [imgError, setImgError] = useState(false);

  const getAssetIcon = (type: AssetType) => {
    switch (type) {
      case "VIDEO":
        return <Video className="w-8 h-8 text-indigo-400" />;
      case "DOCUMENT":
        return <FileText className="w-8 h-8 text-rose-400" />;
      case "NOTE":
        return <FileText className="w-8 h-8 text-amber-400" />;
      case "IMAGE":
        return <ImageIcon className="w-8 h-8 text-blue-400" />;
      case "ARCHIVE":
        return <Archive className="w-8 h-8 text-emerald-400" />;
      case "AUDIO":
        return <Music className="w-8 h-8 text-purple-400" />;
      default:
        return <File className="w-8 h-8 text-content-muted" />;
    }
  };

  const isVideo = asset.assetType === "VIDEO";
  const hasThumbnail = isVideo && asset.thumbnailUrl && !imgError;
  const durationStr = formatDuration(asset.durationSeconds);
  const sizeStr = formatBytes(asset.byteSize);
  const placementsCount = asset.placements?.length || asset.placementCount || 0;
  const lectureAssoc = asset.lectureAssociations && asset.lectureAssociations.length > 0
    ? asset.lectureAssociations[0]
    : null;

  return (
    <div
      onClick={() => onInspect(asset)}
      className={`group relative flex flex-col bg-surface border rounded-2xl overflow-hidden hover:border-border-strong hover:shadow-lg transition-all duration-200 cursor-pointer select-none ${
        isSelected ? "border-brand ring-2 ring-brand/50 bg-brand/5 shadow-md" : "border-border-base"
      }`}
    >
      {/* Top Preview / Thumbnail Area */}
      <div className="relative aspect-video w-full bg-surface-elevated flex items-center justify-center overflow-hidden">
        {/* Selection Checkbox */}
        {onToggleSelect && (
          <label
            className={`absolute top-2 right-2 z-20 transition-opacity duration-150 cursor-pointer ${
              isSelected || hasActiveSelection ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={Boolean(isSelected)}
              onChange={(e) => {
                e.stopPropagation();
                onToggleSelect(asset.id);
              }}
              className="w-4 h-4 rounded border-border-base text-brand focus:ring-brand cursor-pointer accent-brand"
            />
          </label>
        )}
        {hasThumbnail ? (
          <img
            src={asset.thumbnailUrl!}
            alt={asset.title}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 p-4 text-center">
            {getAssetIcon(asset.assetType)}
            <span className="text-[10px] font-mono text-content-muted uppercase tracking-wider">
              {asset.assetType}
            </span>
          </div>
        )}

        {/* Video duration pill */}
        {isVideo && durationStr && (
          <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono font-medium backdrop-blur-xs">
            {durationStr}
          </div>
        )}

        {/* Play & Studio overlay for videos */}
        {isVideo && (
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity duration-200">
            {onOpenInSubtitleStudio && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInSubtitleStudio(asset);
                }}
                className="w-10 h-10 rounded-full bg-surface-elevated/90 hover:bg-white text-brand flex items-center justify-center shadow-lg hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                title="Generate Subtitles with AI"
              >
                <Sparkles className="w-5 h-5" />
              </button>
            )}
            {onPreview && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onPreview(asset);
                }}
                className="w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center shadow-lg hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                title="Preview video"
              >
                <Play className="w-5 h-5 ml-0.5 fill-current" />
              </button>
            )}
          </div>
        )}

        {/* Type Badge in Top Left */}
        <div className="absolute top-2 left-2">
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider font-mono uppercase ${
              asset.assetType === "VIDEO"
                ? "bg-indigo-500/80 text-white"
                : asset.assetType === "DOCUMENT"
                ? "bg-rose-500/80 text-white"
                : asset.assetType === "NOTE"
                ? "bg-amber-500/80 text-white"
                : asset.assetType === "ARCHIVE"
                ? "bg-emerald-500/80 text-white"
                : "bg-surface-elevated/90 text-content-primary"
            }`}
          >
            {asset.assetType}
          </span>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-3.5 flex flex-col flex-1 justify-between gap-2.5">
        <div>
          <h4
            className="text-xs font-semibold text-content-primary truncate group-hover:text-brand transition-colors"
            title={asset.title}
          >
            {asset.title}
          </h4>
          <div className="flex items-center gap-2 mt-1 text-[11px] text-content-muted">
            <span>{sizeStr}</span>
            <span>•</span>
            <span>{new Date(asset.createdAt).toLocaleDateString()}</span>
          </div>
        </div>

        {/* Association & Placement Metadata Badges */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border-subtle">
          {placementsCount > 0 && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-surface-elevated text-content-secondary border border-border-subtle"
              title={`Placed in ${placementsCount} folder(s)`}
            >
              📁 {placementsCount} {placementsCount === 1 ? "folder" : "folders"}
            </span>
          )}

          {lectureAssoc ? (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 truncate max-w-[160px]"
              title={`Linked to: ${lectureAssoc.courseTitle || ""} - ${lectureAssoc.lectureTitle || "Lecture"}`}
            >
              <LinkIcon className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{lectureAssoc.lectureTitle || "Lecture"}</span>
            </span>
          ) : (
            <span className="text-[10px] text-content-muted font-mono italic">
              Unlinked
            </span>
          )}
        </div>

        {/* Hover Action Row */}
        <div className="flex items-center justify-between pt-1 border-t border-border-subtle text-content-muted">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onInspect(asset);
            }}
            className="flex items-center gap-1 text-[11px] hover:text-content-primary transition-colors"
            title="Inspect asset details"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Inspect</span>
          </button>

          <div className="flex items-center gap-1">
            {onAddToFolder && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToFolder(asset);
                }}
                className="p-1 rounded hover:text-content-primary hover:bg-surface-elevated transition-colors"
                title="Add to folder (place copy)"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            )}

            {currentFolderId && onUnlink && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onUnlink(asset);
                }}
                className="p-1 rounded hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                title="Unlink from this folder"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
