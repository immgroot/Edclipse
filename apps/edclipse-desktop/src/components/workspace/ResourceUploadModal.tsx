import React, { useState, useRef } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import {
  UploadCloud,
  FileText,
  AlertTriangle,
  X,
  Folder,
} from "lucide-react";
import {
  DesktopSession,
  WorkspaceFolderItem,
  UnifiedAssetItem,
} from "../../types";
import { uploadResource } from "../../services/desktopWorkspace";

export interface ResourceUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: DesktopSession | null;
  folders: WorkspaceFolderItem[];
  defaultFolderId?: string | null;
  onUploadSuccess: (asset: UnifiedAssetItem) => void;
}

const ALLOWED_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".txt",
  ".md",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".zip",
  ".tar.gz",
  ".mp3",
  ".wav",
];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

export const ResourceUploadModal: React.FC<ResourceUploadModalProps> = ({
  isOpen,
  onClose,
  session,
  folders,
  defaultFolderId,
  onUploadSuccess,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetFolderId, setTargetFolderId] = useState<string>(defaultFolderId || "root");
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const folderOptions = [
    { value: "root", label: "📁 Root Library (No Folder)" },
    ...flattenFolders(folders),
  ];

  const handleFileSelect = (file: File) => {
    setError(null);
    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError(`Unsupported file type (${ext}). Allowed: PDF, DOCX, TXT, MD, Images, ZIP, MP3.`);
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!selectedFile || !session) return;
    setIsUploading(true);
    setUploadProgress(20);
    setError(null);

    try {
      setUploadProgress(50);
      const res = await uploadResource(
        session,
        selectedFile,
        targetFolderId === "root" ? null : targetFolderId
      );
      setUploadProgress(100);
      onUploadSuccess(res.asset);
      handleClose();
    } catch (err: any) {
      setError(err.message || "Failed to upload file to Bunny Storage.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleClose = () => {
    setSelectedFile(null);
    setError(null);
    setUploadProgress(0);
    setIsUploading(false);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Upload Educational Resource"
      maxWidth="md"
    >
      <div className="space-y-4 text-xs select-none">
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Target Folder Selector */}
        <div>
          <label className="block text-xs font-semibold text-content-primary mb-1.5 flex items-center gap-1.5">
            <Folder className="w-3.5 h-3.5 text-amber-400" />
            <span>Place into Course Folder</span>
          </label>
          <Select
            value={targetFolderId}
            onChange={(e) => setTargetFolderId(e.target.value)}
            options={folderOptions}
            disabled={isUploading}
          />
        </div>

        {/* Drop Zone */}
        {!selectedFile ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`p-8 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-3 cursor-pointer transition-all ${
              isDragOver
                ? "border-brand bg-brand/10 text-brand"
                : "border-border-base bg-surface hover:border-border-strong hover:bg-surface-elevated text-content-muted"
            }`}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  handleFileSelect(e.target.files[0]);
                }
              }}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-surface-elevated flex items-center justify-center text-brand shadow-xs">
              <UploadCloud className="w-6 h-6" />
            </div>
            <div className="text-center">
              <p className="text-xs font-semibold text-content-primary">
                Drag and drop your file here, or <span className="text-brand">browse</span>
              </p>
              <p className="text-[11px] text-content-muted mt-1">
                PDFs, DOCX, Notes (MD/TXT), Images, ZIP archives, or Audio worksheets
              </p>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-surface flex items-center justify-center text-brand shrink-0 border border-border-subtle">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-content-primary truncate" title={selectedFile.name}>
                  {selectedFile.name}
                </p>
                <p className="text-[10px] font-mono text-content-muted">
                  {formatBytes(selectedFile.size)} • {selectedFile.type || "binary"}
                </p>
              </div>
            </div>

            {!isUploading && (
              <button
                onClick={() => setSelectedFile(null)}
                className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface transition-colors"
                title="Remove selected file"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Upload Progress */}
        {isUploading && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-content-muted">
              <span>Streaming to Bunny Storage...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-brand rounded-full transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-border-subtle">
          <Button
            variant="ghost"
            type="button"
            onClick={handleClose}
            disabled={isUploading}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            type="button"
            disabled={!selectedFile || isUploading}
            onClick={handleUpload}
          >
            <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
            <span>{isUploading ? "Uploading..." : "Upload to Bunny Storage"}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
};
