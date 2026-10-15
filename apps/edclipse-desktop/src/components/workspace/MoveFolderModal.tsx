import React, { useState } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { Move, AlertTriangle } from "lucide-react";
import { WorkspaceFolderItem } from "../../types";

export interface MoveFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  folder: WorkspaceFolderItem | null;
  folders: WorkspaceFolderItem[];
  onMove: (folderId: string, targetParentId: string | null) => Promise<void>;
}

export const MoveFolderModal: React.FC<MoveFolderModalProps> = ({
  isOpen,
  onClose,
  folder,
  folders,
  onMove,
}) => {
  const [targetParentId, setTargetParentId] = useState<string>("root");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!folder) return null;

  // Collect all descendant IDs to exclude them from the selection (cycle prevention)
  const collectDescendantIds = (item: WorkspaceFolderItem): Set<string> => {
    const ids = new Set<string>([item.id]);
    if (item.children) {
      for (const child of item.children) {
        const sub = collectDescendantIds(child);
        sub.forEach((id) => ids.add(id));
      }
    }
    return ids;
  };

  const excludedIds = collectDescendantIds(folder);

  // Flatten available destination folders
  const flattenOptions = (
    items: WorkspaceFolderItem[],
    prefix: string = ""
  ): { value: string; label: string }[] => {
    let result: { value: string; label: string }[] = [];
    for (const item of items) {
      if (!excludedIds.has(item.id)) {
        result.push({
          value: item.id,
          label: `${prefix}${item.name}`,
        });
        if (item.children && item.children.length > 0) {
          result = result.concat(flattenOptions(item.children, `${prefix}  └─ `));
        }
      }
    }
    return result;
  };

  const options = [
    { value: "root", label: "📁 Root (Top-level workspace)" },
    ...flattenOptions(folders),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const dest = targetParentId === "root" ? null : targetParentId;

    if (dest === folder.parentId) {
      onClose();
      return;
    }

    try {
      await onMove(folder.id, dest);
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to move folder.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Move Folder: "${folder.name}"`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle text-xs text-content-secondary space-y-1">
          <p className="font-semibold text-content-primary">Zero-Duplication Safety:</p>
          <p>
            Moving this folder will update its materialized path and preserve all contained assets and nested subfolders.
            Descendant folders are safely omitted to prevent circular references.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5 flex items-center gap-1.5">
            <Move className="w-3.5 h-3.5 text-content-muted" />
            <span>Select Destination Parent Folder</span>
          </label>
          <Select
            value={targetParentId}
            onChange={(e) => setTargetParentId(e.target.value)}
            options={options}
            disabled={isSubmitting}
          />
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
            disabled={isSubmitting}
          >
            {isSubmitting ? "Moving..." : "Confirm Move"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
