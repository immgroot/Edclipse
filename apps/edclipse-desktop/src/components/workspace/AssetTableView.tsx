import React from "react";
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

export interface AssetTableViewProps {
  assets: UnifiedAssetItem[];
  onPreview?: (asset: UnifiedAssetItem) => void;
  onOpenInSubtitleStudio?: (asset: UnifiedAssetItem) => void;
  onInspect: (asset: UnifiedAssetItem) => void;
  onAddToFolder?: (asset: UnifiedAssetItem) => void;
  onUnlink?: (asset: UnifiedAssetItem) => void;
  currentFolderId?: string | null;
  selectedAssetIds?: Set<string>;
  onToggleSelectAsset?: (assetId: string) => void;
  onToggleSelectAll?: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return "—";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

export const AssetTableView: React.FC<AssetTableViewProps> = ({
  assets,
  onPreview,
  onOpenInSubtitleStudio,
  onInspect,
  onAddToFolder,
  onUnlink,
  currentFolderId,
  selectedAssetIds,
  onToggleSelectAsset,
  onToggleSelectAll,
}) => {
  const allSelected = assets.length > 0 && selectedAssetIds
    ? assets.every((a) => selectedAssetIds.has(a.id))
    : false;

  const getAssetIcon = (type: AssetType) => {
    switch (type) {
      case "VIDEO":
        return <Video className="w-4 h-4 text-indigo-400" />;
      case "DOCUMENT":
        return <FileText className="w-4 h-4 text-rose-400" />;
      case "NOTE":
        return <FileText className="w-4 h-4 text-amber-400" />;
      case "IMAGE":
        return <ImageIcon className="w-4 h-4 text-blue-400" />;
      case "ARCHIVE":
        return <Archive className="w-4 h-4 text-emerald-400" />;
      case "AUDIO":
        return <Music className="w-4 h-4 text-purple-400" />;
      default:
        return <File className="w-4 h-4 text-content-muted" />;
    }
  };

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-border-base bg-surface">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-border-base bg-surface-elevated/50 text-[11px] font-semibold text-content-muted uppercase tracking-wider">
            {onToggleSelectAll && (
              <th className="py-3 px-3 w-8">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-border-base text-brand focus:ring-brand cursor-pointer accent-brand"
                />
              </th>
            )}
            <th className="py-3 px-4">Name</th>
            <th className="py-3 px-3">Type</th>
            <th className="py-3 px-3">Size</th>
            <th className="py-3 px-3">Duration</th>
            <th className="py-3 px-3">Placements</th>
            <th className="py-3 px-3">Lecture Link</th>
            <th className="py-3 px-3">Date Added</th>
            <th className="py-3 px-4 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">
          {assets.map((asset) => {
            const isVideo = asset.assetType === "VIDEO";
            const placementsCount = asset.placements?.length || asset.placementCount || 0;
            const lectureAssoc =
              asset.lectureAssociations && asset.lectureAssociations.length > 0
                ? asset.lectureAssociations[0]
                : null;

            const isSelected = Boolean(selectedAssetIds?.has(asset.id));

            return (
              <tr
                key={asset.id}
                onClick={() => onInspect(asset)}
                className={`group hover:bg-surface-elevated cursor-pointer transition-colors ${
                  isSelected ? "bg-brand/10 font-semibold" : ""
                }`}
              >
                {/* Select Checkbox */}
                {onToggleSelectAsset && (
                  <td
                    className="py-2.5 px-3 w-8"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelectAsset(asset.id);
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      className="w-4 h-4 rounded border-border-base text-brand focus:ring-brand cursor-pointer accent-brand"
                    />
                  </td>
                )}

                {/* Name & Icon */}
                <td className="py-2.5 px-4">
                  <div className="flex items-center gap-2.5 min-w-[200px] max-w-sm">
                    <div className="w-7 h-7 rounded-lg bg-surface-elevated flex items-center justify-center shrink-0 border border-border-subtle">
                      {getAssetIcon(asset.assetType)}
                    </div>
                    <span
                      className="font-medium text-content-primary truncate group-hover:text-brand transition-colors"
                      title={asset.title}
                    >
                      {asset.title}
                    </span>
                  </div>
                </td>

                {/* Type */}
                <td className="py-2.5 px-3">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase tracking-wider ${
                      asset.assetType === "VIDEO"
                        ? "bg-indigo-500/15 text-indigo-400"
                        : asset.assetType === "DOCUMENT"
                        ? "bg-rose-500/15 text-rose-400"
                        : asset.assetType === "NOTE"
                        ? "bg-amber-500/15 text-amber-400"
                        : asset.assetType === "ARCHIVE"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-surface-elevated text-content-muted"
                    }`}
                  >
                    {asset.assetType}
                  </span>
                </td>

                {/* Size */}
                <td className="py-2.5 px-3 font-mono text-content-secondary">
                  {formatBytes(asset.byteSize)}
                </td>

                {/* Duration */}
                <td className="py-2.5 px-3 font-mono text-content-secondary">
                  {formatDuration(asset.durationSeconds)}
                </td>

                {/* Placements */}
                <td className="py-2.5 px-3 font-mono text-content-secondary">
                  {placementsCount > 0 ? (
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      📁 {placementsCount}
                    </span>
                  ) : (
                    <span className="text-content-muted">—</span>
                  )}
                </td>

                {/* Lecture Link */}
                <td className="py-2.5 px-3">
                  {lectureAssoc ? (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 truncate max-w-[140px]"
                      title={`${lectureAssoc.courseTitle || ""} - ${lectureAssoc.lectureTitle || "Lecture"}`}
                    >
                      <LinkIcon className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{lectureAssoc.lectureTitle || "Lecture"}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] text-content-muted italic">Unlinked</span>
                  )}
                </td>

                {/* Date Added */}
                <td className="py-2.5 px-3 text-content-muted whitespace-nowrap">
                  {new Date(asset.createdAt).toLocaleDateString()}
                </td>

                {/* Actions */}
                <td className="py-2.5 px-4 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {isVideo && onOpenInSubtitleStudio && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenInSubtitleStudio(asset);
                        }}
                        className="p-1 rounded text-content-muted hover:text-brand hover:bg-surface-subtle transition-colors cursor-pointer"
                        title="Generate Subtitles with AI"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {isVideo && onPreview && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onPreview(asset);
                        }}
                        className="p-1 rounded text-content-muted hover:text-brand hover:bg-surface-subtle transition-colors"
                        title="Preview video"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspect(asset);
                      }}
                      className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface-subtle transition-colors"
                      title="Inspect asset"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>

                    {onAddToFolder && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddToFolder(asset);
                        }}
                        className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface-subtle transition-colors"
                        title="Place in another folder"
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
                        className="p-1 rounded text-content-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        title="Unlink from this folder"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
