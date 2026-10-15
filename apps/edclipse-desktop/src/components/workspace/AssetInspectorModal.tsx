import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import {
  Video,
  FileText,
  File,
  Play,
  Folder,
  FolderPlus,
  Trash2,
  Link as LinkIcon,
  Edit2,
  Check,
  Sparkles,
} from "lucide-react";
import {
  UnifiedAssetItem,
  WorkspaceFolderItem,
} from "../../types";

export interface AssetInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: UnifiedAssetItem | null;
  folders: WorkspaceFolderItem[];
  currentFolderId?: string | null;
  onPreview?: (asset: UnifiedAssetItem) => void;
  onOpenInSubtitleStudio?: (asset: UnifiedAssetItem) => void;
  onUpdateTitle?: (assetId: string, newTitle: string) => Promise<void>;
  onAddToFolder?: (assetId: string, folderId: string) => Promise<void>;
  onUnlinkPlacement?: (assetId: string, folderId: string) => Promise<void>;
  onOpenLinkLecture?: (asset: UnifiedAssetItem) => void;
  onUnlinkLecture?: (assetId: string, lectureId: string) => Promise<void>;
  onDeleteAssetGlobally?: (assetId: string) => Promise<void>;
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
  return `${mins}:${secs < 10 ? "0" : ""}${secs} (${seconds}s)`;
}

export const AssetInspectorModal: React.FC<AssetInspectorModalProps> = ({
  isOpen,
  onClose,
  asset,
  folders,
  currentFolderId: _currentFolderId,
  onPreview,
  onOpenInSubtitleStudio,
  onUpdateTitle,
  onAddToFolder,
  onUnlinkPlacement,
  onOpenLinkLecture,
  onUnlinkLecture,
  onDeleteAssetGlobally,
}) => {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [selectedAddFolderId, setSelectedAddFolderId] = useState("");
  const [isAddingPlacement, setIsAddingPlacement] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showGlobalDeleteConfirm, setShowGlobalDeleteConfirm] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!asset) return null;

  const isVideo = asset.assetType === "VIDEO";

  const handleStartEditTitle = () => {
    setEditedTitle(asset.title);
    setIsEditingTitle(true);
  };

  const handleSaveTitle = async () => {
    if (!editedTitle.trim() || editedTitle.trim() === asset.title) {
      setIsEditingTitle(false);
      return;
    }
    setIsSavingTitle(true);
    setErrorMessage(null);
    try {
      if (onUpdateTitle) {
        await onUpdateTitle(asset.id, editedTitle.trim());
      }
      setIsEditingTitle(false);
      setStatusMessage("Asset title updated successfully.");
      setTimeout(() => setStatusMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to update title.");
    } finally {
      setIsSavingTitle(false);
    }
  };

  // Flatten available folders
  const flattenFolders = (
    items: WorkspaceFolderItem[],
    prefix: string = ""
  ): { value: string; label: string }[] => {
    let result: { value: string; label: string }[] = [];
    for (const item of items) {
      result.push({
        value: item.id,
        label: `${prefix}${item.name}`,
      });
      if (item.children && item.children.length > 0) {
        result = result.concat(flattenFolders(item.children, `${prefix}  └─ `));
      }
    }
    return result;
  };

  const folderOptions = flattenFolders(folders);

  const handleAddPlacement = async () => {
    if (!selectedAddFolderId || !onAddToFolder) return;
    setIsAddingPlacement(true);
    setErrorMessage(null);
    try {
      await onAddToFolder(asset.id, selectedAddFolderId);
      setSelectedAddFolderId("");
      setStatusMessage("Placed in folder successfully.");
      setTimeout(() => setStatusMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to add folder placement.");
    } finally {
      setIsAddingPlacement(false);
    }
  };

  const handleUnlink = async (folderId: string) => {
    if (!onUnlinkPlacement) return;
    setErrorMessage(null);
    try {
      await onUnlinkPlacement(asset.id, folderId);
      setStatusMessage("Unlinked from folder.");
      setTimeout(() => setStatusMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to unlink from folder.");
    }
  };

  const handleDeleteGlobally = async () => {
    if (!onDeleteAssetGlobally) return;
    setIsDeleting(true);
    setErrorMessage(null);
    try {
      await onDeleteAssetGlobally(asset.id);
      onClose();
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to delete asset globally.");
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Asset Inspector"
      maxWidth="lg"
    >
      <div className="space-y-5 text-xs select-none">
        {/* Status / Error alerts */}
        {statusMessage && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
            {errorMessage}
          </div>
        )}

        {/* Header Hero Area */}
        <div className="p-4 rounded-2xl bg-surface-elevated border border-border-base flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-surface flex items-center justify-center shrink-0 border border-border-subtle shadow-xs">
              {isVideo ? (
                <Video className="w-5 h-5 text-indigo-400" />
              ) : asset.assetType === "DOCUMENT" ? (
                <FileText className="w-5 h-5 text-rose-400" />
              ) : (
                <File className="w-5 h-5 text-brand" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              {isEditingTitle ? (
                <div className="flex items-center gap-2">
                  <Input
                    value={editedTitle}
                    onChange={(e) => setEditedTitle(e.target.value)}
                    autoFocus
                    disabled={isSavingTitle}
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleSaveTitle}
                    disabled={isSavingTitle}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-content-primary truncate" title={asset.title}>
                    {asset.title}
                  </h3>
                  <button
                    onClick={handleStartEditTitle}
                    className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface-subtle transition-colors"
                    title="Rename asset"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-brand/15 text-brand">
                  {asset.assetType}
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-surface text-content-secondary border border-border-subtle">
                  {asset.storageProvider}
                </span>
                <span className="text-content-muted">•</span>
                <span className="font-mono text-content-secondary">{formatBytes(asset.byteSize)}</span>
                {isVideo && asset.durationSeconds && (
                  <>
                    <span className="text-content-muted">•</span>
                    <span className="font-mono text-content-secondary">{formatDuration(asset.durationSeconds)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons for Video */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {isVideo && onOpenInSubtitleStudio && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onOpenInSubtitleStudio(asset);
                  onClose();
                }}
              >
                <Sparkles className="w-3.5 h-3.5 mr-1 text-brand" />
                <span>Subtitle Studio</span>
              </Button>
            )}

            {isVideo && onPreview && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onPreview(asset)}
              >
                <Play className="w-3.5 h-3.5 mr-1 fill-current" />
                <span>Preview</span>
              </Button>
            )}
          </div>
        </div>

        {/* Metadata Properties Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-surface-elevated/50 border border-border-subtle">
            <span className="block text-[10px] font-mono text-content-muted uppercase">MIME Type</span>
            <span className="font-mono text-xs text-content-primary truncate block mt-0.5" title={asset.mimeType || "video/mp4"}>
              {asset.mimeType || "video/mp4"}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-surface-elevated/50 border border-border-subtle">
            <span className="block text-[10px] font-mono text-content-muted uppercase">Bunny Video ID</span>
            <span className="font-mono text-xs text-content-primary truncate block mt-0.5" title={asset.bunnyVideoId || "N/A"}>
              {asset.bunnyVideoId || "N/A"}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-surface-elevated/50 border border-border-subtle">
            <span className="block text-[10px] font-mono text-content-muted uppercase">Version</span>
            <span className="font-mono text-xs text-content-primary block mt-0.5">
              v{asset.version} (Canonical)
            </span>
          </div>

          <div className="p-3 rounded-xl bg-surface-elevated/50 border border-border-subtle">
            <span className="block text-[10px] font-mono text-content-muted uppercase">Created Date</span>
            <span className="text-xs text-content-primary block mt-0.5">
              {new Date(asset.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Zero-Duplication Placements Section */}
        <div className="p-4 rounded-2xl bg-surface border border-border-base space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Folder className="w-4 h-4 text-amber-400" />
              <span className="font-semibold text-content-primary">
                Folder Placements ({asset.placements?.length || 0})
              </span>
            </div>
            <span className="text-[10px] font-mono text-content-muted">
              Zero-Duplication References
            </span>
          </div>

          {/* List existing placements */}
          {asset.placements && asset.placements.length > 0 ? (
            <div className="space-y-1.5">
              {asset.placements.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-2 rounded-xl bg-surface-elevated border border-border-subtle"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="font-medium text-content-primary truncate">
                      {p.folderName || "Folder"}
                    </span>
                    {p.folderPath && (
                      <span className="text-[10px] font-mono text-content-muted truncate">
                        ({p.folderPath})
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => handleUnlink(p.folderId)}
                    className="p-1 rounded text-content-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    title="Remove from this folder"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-content-muted italic">
              This asset is in the root library and has not been placed into any folders yet.
            </p>
          )}

          {/* Add to another folder inline */}
          <div className="pt-2 border-t border-border-subtle flex items-center gap-2">
            <select
              value={selectedAddFolderId}
              onChange={(e) => setSelectedAddFolderId(e.target.value)}
              className="flex-1 bg-surface-elevated border border-border-base rounded-xl px-3 py-1.5 text-xs text-content-primary focus:outline-none focus:ring-2 focus:ring-brand"
            >
              <option value="">Select target folder to place this asset...</option>
              {folderOptions.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={!selectedAddFolderId || isAddingPlacement}
              onClick={handleAddPlacement}
            >
              <FolderPlus className="w-3.5 h-3.5 mr-1" />
              <span>{isAddingPlacement ? "Placing..." : "Place in Folder"}</span>
            </Button>
          </div>
        </div>

        {/* Curriculum & Lecture Association Section */}
        <div className="p-4 rounded-2xl bg-surface border border-border-base space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LinkIcon className="w-4 h-4 text-emerald-400" />
              <span className="font-semibold text-content-primary">
                Curriculum & Lecture Linkage ({asset.lectureAssociations?.length || 0})
              </span>
            </div>
            {onOpenLinkLecture && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenLinkLecture(asset)}
              >
                <LinkIcon className="w-3.5 h-3.5 mr-1 text-emerald-400" />
                <span>Link to Lecture</span>
              </Button>
            )}
          </div>

          {asset.lectureAssociations && asset.lectureAssociations.length > 0 ? (
            <div className="space-y-1.5">
              {asset.lectureAssociations.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-500/5 border border-emerald-500/15"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-content-primary truncate">
                        {l.lectureTitle || "Lecture"}
                      </p>
                      <p className="text-[10px] text-content-muted truncate">
                        Course: {l.courseTitle || "Course"} • Role: {l.relationshipType}
                      </p>
                    </div>
                  </div>

                  {onUnlinkLecture && (
                    <button
                      onClick={() => onUnlinkLecture(asset.id, l.lectureId)}
                      className="p-1 rounded text-content-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 ml-2"
                      title="Unlink from this lecture"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-surface-elevated/50 text-content-muted italic">
              Not currently attached to any syllabus lecture. Click &quot;Link to Lecture&quot; to connect this asset to course syllabus items.
            </div>
          )}
        </div>

        {/* Global Destruction Confirmation / Danger Zone */}
        <div className="pt-3 border-t border-border-subtle flex items-center justify-between">
          <div>
            {showGlobalDeleteConfirm ? (
              <div className="flex items-center gap-2">
                <span className="text-rose-400 text-xs font-semibold">
                  Confirm permanent removal?
                </span>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={handleDeleteGlobally}
                  disabled={isDeleting}
                >
                  {isDeleting ? "Deleting..." : "Yes, Delete Globally"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowGlobalDeleteConfirm(false)}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <button
                onClick={() => setShowGlobalDeleteConfirm(true)}
                className="text-xs text-rose-400 hover:text-rose-300 hover:underline flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Asset Globally</span>
              </button>
            )}
          </div>

          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
