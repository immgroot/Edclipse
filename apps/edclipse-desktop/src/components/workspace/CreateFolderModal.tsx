import React, { useState, useEffect } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Folder, Palette } from "lucide-react";
import { WorkspaceFolderItem } from "../../types";

export interface CreateFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    parentId?: string | null;
    color?: string | null;
  }) => Promise<void>;
  folders: WorkspaceFolderItem[];
  defaultParentId?: string | null;
}

const PRESET_COLORS = [
  { label: "Default Amber", value: "#fbbf24" },
  { label: "Indigo", value: "#818cf8" },
  { label: "Emerald", value: "#34d399" },
  { label: "Rose", value: "#fb7185" },
  { label: "Sky Blue", value: "#38bdf8" },
  { label: "Violet", value: "#a78bfa" },
  { label: "Fuchsia", value: "#e879f9" },
  { label: "Orange", value: "#fb923c" },
];

export const CreateFolderModal: React.FC<CreateFolderModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  folders,
  defaultParentId = null,
}) => {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<string>(defaultParentId || "root");
  const [color, setColor] = useState<string>("#fbbf24");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync state when modal opens or defaultParentId changes
  useEffect(() => {
    if (isOpen) {
      setName("");
      setParentId(defaultParentId || "root");
      setError(null);
    }
  }, [isOpen, defaultParentId]);

  // Flatten folders tree for the select dropdown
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

  const folderOptions = [
    { value: "root", label: "📁 Root (No parent folder)" },
    ...flattenFolders(folders),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter a folder name.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onSubmit({
        name: name.trim(),
        parentId: parentId === "root" ? null : parentId,
        color,
      });
      setName("");
      setColor("#fbbf24");
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to create folder.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create New Folder"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5">
            Folder Name
          </label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Module 1 - Getting Started"
            autoFocus
            disabled={isSubmitting}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5">
            Parent Folder Location
          </label>
          <Select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            options={folderOptions}
            disabled={isSubmitting}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5 flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-content-muted" />
            <span>Folder Color Accent</span>
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            {PRESET_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setColor(c.value)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                  color === c.value ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-surface" : "hover:scale-105"
                }`}
                style={{ backgroundColor: c.value }}
                title={c.label}
              >
                {color === c.value && <Folder className="w-3.5 h-3.5 text-black/70 fill-current" />}
              </button>
            ))}
          </div>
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
            {isSubmitting ? "Creating..." : "Create Folder"}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
