import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { FolderPlus, Info } from "lucide-react";
import { WorkspaceFolderItem } from "../../types";

export interface BulkAddToFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  assetIds: string[];
  folders: WorkspaceFolderItem[];
  onBulkAddToFolder: (assetIds: string[], folderId: string) => Promise<void>;
}

export const BulkAddToFolderModal: React.FC<BulkAddToFolderModalProps> = ({
  isOpen,
  onClose,
  assetIds,
  folders,
  onBulkAddToFolder,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!assetIds || assetIds.length === 0) return null;

  // Flatten available folders
  const flattenOptions = (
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
        result = result.concat(flattenOptions(item.children, `${prefix}  └─ `));
      }
    }
    return result;
  };

  const folderOptions = flattenOptions(folders);

  // Default selection to first folder if not set
  if (!selectedFolderId && folderOptions.length > 0) {
    setSelectedFolderId(folderOptions[0].value);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolderId) {
      setError("Please select a target folder.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onBulkAddToFolder(assetIds, selectedFolderId);
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to place assets into folder.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Place ${assetIds.length} Selected Assets into Folder`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
            {error}
          </div>
        )}

        <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle text-xs text-content-secondary flex items-start gap-2.5">
          <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-content-primary">Bulk Zero-Duplication Placement:</p>
            <p>
              Placing these {assetIds.length} assets creates lightweight folder references.
              The underlying files are never duplicated in storage.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5 flex items-center gap-1.5">
            <FolderPlus className="w-3.5 h-3.5 text-brand" />
            <span>Target Destination Folder</span>
          </label>
          <Select
            value={selectedFolderId}
            onChange={(e) => setSelectedFolderId(e.target.value)}
            options={folderOptions}
            disabled={isSubmitting || folderOptions.length === 0}
          />
          {folderOptions.length === 0 && (
            <p className="mt-1 text-xs text-content-muted italic">
              No folders created yet. Please create a folder first.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-border-subtle">
          <Button
            variant="ghost"
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={!selectedFolderId || isSubmitting || folderOptions.length === 0}
          >
            <FolderPlus className="w-3.5 h-3.5 mr-1.5" />
            <span>{isSubmitting ? "Placing Assets..." : `Place ${assetIds.length} Assets`}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
};
