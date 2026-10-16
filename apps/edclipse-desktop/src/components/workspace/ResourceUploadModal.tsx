import React, { useState, useRef, useEffect } from "react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import {
  UploadCloud,
  FileText,
  AlertTriangle,
  X,
  Folder,
  CloudOff,
  CheckCircle2,
} from "lucide-react";
import {
  DesktopSession,
  WorkspaceFolderItem,
  UnifiedAssetItem,
} from "../../types";
import {
  uploadResource,
  fetchStorageConfig,
  StorageConfigStatus,
} from "../../services/desktopWorkspace";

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
  ".vtt",
  ".srt",
  ".json",
  ".js",
  ".py",
  ".html",
];

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

interface QueuedFile {
  file: File;
  id: string;
  status: "PENDING" | "UPLOADING" | "COMPLETED" | "FAILED";
  error?: string;
  progress: number;
}

export const ResourceUploadModal: React.FC<ResourceUploadModalProps> = ({
  isOpen,
  onClose,
  session,
  folders,
  defaultFolderId,
  onUploadSuccess,
}) => {
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [targetFolderId, setTargetFolderId] = useState<string>(defaultFolderId || "root");
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [currentFileIndex, setCurrentFileIndex] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [storageConfig, setStorageConfig] = useState<StorageConfigStatus | null>(null);
  const [isCheckingStorage, setIsCheckingStorage] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen && session) {
      setIsCheckingStorage(true);
      fetchStorageConfig(session)
        .then((cfg) => {
          setStorageConfig(cfg);
        })
        .catch((err) => {
          setStorageConfig({
            success: false,
            provider: "bunny_storage",
            isConfigured: false,
            zoneName: null,
            status: "NOT_CONFIGURED",
            message: err.message || "Failed to query storage configuration.",
          });
        })
        .finally(() => {
          setIsCheckingStorage(false);
        });
    }
  }, [isOpen, session]);

  const isStorageDisabled = storageConfig !== null && !storageConfig.isConfigured;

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

  const addFilesToQueue = (fileList: FileList | File[]) => {
    if (isStorageDisabled) return;
    setError(null);
    const newQueue: QueuedFile[] = [];
    const rejected: string[] = [];

    Array.from(fileList).forEach((file) => {
      const ext = "." + file.name.split(".").pop()?.toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        rejected.push(file.name);
      } else {
        newQueue.push({
          file,
          id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          status: "PENDING",
          progress: 0,
        });
      }
    });

    if (rejected.length > 0) {
      setError(`Excluded unsupported files: ${rejected.slice(0, 3).join(", ")}${rejected.length > 3 ? ` (+${rejected.length - 3} more)` : ""}`);
    }

    if (newQueue.length > 0) {
      setQueuedFiles((prev) => [...prev, ...newQueue]);
    }
  };

  const removeFileFromQueue = (id: string) => {
    setQueuedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isStorageDisabled) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      addFilesToQueue(e.dataTransfer.files);
    }
  };

  const handleUploadAll = async () => {
    if (queuedFiles.length === 0 || !session || isStorageDisabled) return;
    setIsUploading(true);
    setError(null);

    const pending = queuedFiles.filter((q) => q.status === "PENDING" || q.status === "FAILED");
    let completedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < pending.length; i++) {
      const current = pending[i];
      setCurrentFileIndex(i);

      setQueuedFiles((prev) =>
        prev.map((q) => (q.id === current.id ? { ...q, status: "UPLOADING", progress: 30 } : q))
      );

      try {
        setQueuedFiles((prev) =>
          prev.map((q) => (q.id === current.id ? { ...q, progress: 60 } : q))
        );

        const res = await uploadResource(
          session,
          current.file,
          targetFolderId === "root" ? null : targetFolderId
        );

        setQueuedFiles((prev) =>
          prev.map((q) => (q.id === current.id ? { ...q, status: "COMPLETED", progress: 100 } : q))
        );
        completedCount++;
        onUploadSuccess(res.asset);
      } catch (err: any) {
        failedCount++;
        setQueuedFiles((prev) =>
          prev.map((q) =>
            q.id === current.id
              ? { ...q, status: "FAILED", error: err.message || "Upload failed", progress: 0 }
              : q
          )
        );
      }
    }

    setIsUploading(false);
    if (failedCount > 0) {
      setError(`Completed ${completedCount} files. ${failedCount} file(s) failed.`);
    } else {
      handleClose();
    }
  };

  const handleClose = () => {
    setQueuedFiles([]);
    setError(null);
    setIsUploading(false);
    onClose();
  };

  const totalQueueBytes = queuedFiles.reduce((acc, q) => acc + q.file.size, 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Upload Educational Resources"
      maxWidth="lg"
    >
      <div className="space-y-4 text-xs select-none">
        {/* Storage Provider Status Banner */}
        {isCheckingStorage && (
          <div className="p-2.5 rounded-xl bg-surface border border-border-subtle text-content-muted flex items-center gap-2 text-[11px]">
            <div className="w-3.5 h-3.5 border-2 border-brand border-t-transparent rounded-full animate-spin" />
            <span>Verifying Bunny Storage configuration status...</span>
          </div>
        )}

        {isStorageDisabled && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-xs text-amber-200">
              <CloudOff className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Cloud Storage Not Configured (Safe Standby)</span>
            </div>
            <p className="text-[11px] text-amber-300/80 leading-relaxed">
              Bunny Storage edge zone is not configured on this server. Cloud resource uploads are disabled until an approved storage provider is provisioned.
            </p>
          </div>
        )}

        {storageConfig?.isConfigured && (
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span>Bunny Storage Connected: <strong className="font-mono text-emerald-300">{storageConfig.zoneName}</strong></span>
            </div>
            <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Active</span>
          </div>
        )}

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
            disabled={isUploading || isStorageDisabled}
          />
        </div>

        {/* Drag and Drop Multi-File Zone */}
        <div
          onDragOver={(e) => {
            if (isStorageDisabled) return;
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!isStorageDisabled && !isUploading) fileInputRef.current?.click();
          }}
          className={`p-6 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-2 transition-all ${
            isStorageDisabled
              ? "border-border-subtle bg-surface/50 opacity-60 cursor-not-allowed text-content-muted"
              : isDragOver
              ? "border-brand bg-brand/10 text-brand cursor-pointer"
              : "border-border-base bg-surface hover:border-border-strong hover:bg-surface-elevated text-content-muted cursor-pointer"
          }`}
        >
          <input
            type="file"
            multiple
            ref={fileInputRef}
            disabled={isStorageDisabled || isUploading}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                addFilesToQueue(e.target.files);
              }
            }}
            className="hidden"
          />
          <div className="w-10 h-10 rounded-2xl bg-surface-elevated flex items-center justify-center text-brand shadow-xs">
            {isStorageDisabled ? (
              <CloudOff className="w-5 h-5 text-content-muted" />
            ) : (
              <UploadCloud className="w-5 h-5" />
            )}
          </div>
          <div className="text-center">
            <p className="text-xs font-semibold text-content-primary">
              {isStorageDisabled ? (
                "Resource uploads disabled"
              ) : (
                <>Drag & drop single or multiple files here, or <span className="text-brand">browse</span></>
              )}
            </p>
            <p className="text-[11px] text-content-muted mt-0.5">
              PDFs, DOCX, Notes (MD/TXT), Images, ZIP archives, or Code files
            </p>
          </div>
        </div>

        {/* Upload Queue Listing */}
        {queuedFiles.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-content-secondary">
              <span>Upload Queue ({queuedFiles.length} files • {formatBytes(totalQueueBytes)})</span>
              {!isUploading && (
                <button
                  type="button"
                  onClick={() => setQueuedFiles([])}
                  className="text-rose-400 hover:text-rose-300 text-[10px] uppercase font-mono"
                >
                  Clear All
                </button>
              )}
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 divide-y divide-border-subtle">
              {queuedFiles.map((q) => (
                <div
                  key={q.id}
                  className="pt-1.5 pb-1 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <FileText className="w-4 h-4 text-violet-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-content-primary truncate">{q.file.name}</p>
                      <div className="flex items-center gap-2 text-[10px] text-content-muted font-mono">
                        <span>{formatBytes(q.file.size)}</span>
                        {q.status === "UPLOADING" && (
                          <span className="text-brand font-semibold">Uploading ({q.progress}%)...</span>
                        )}
                        {q.status === "COMPLETED" && (
                          <span className="text-emerald-400 font-semibold flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" /> Uploaded
                          </span>
                        )}
                        {q.status === "FAILED" && (
                          <span className="text-rose-400 font-semibold">{q.error || "Failed"}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {!isUploading && q.status !== "COMPLETED" && (
                    <button
                      type="button"
                      onClick={() => removeFileFromQueue(q.id)}
                      className="p-1 rounded text-content-muted hover:text-rose-400 transition-colors"
                      title="Remove file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Global Progress Bar */}
        {isUploading && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] font-mono text-content-muted">
              <span>Uploading {currentFileIndex + 1} of {queuedFiles.length}...</span>
              <span>{Math.round(((currentFileIndex + 1) / queuedFiles.length) * 100)}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-elevated overflow-hidden">
              <div
                className="h-full bg-brand rounded-full transition-all duration-300"
                style={{ width: `${Math.round(((currentFileIndex + 1) / queuedFiles.length) * 100)}%` }}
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
            disabled={queuedFiles.length === 0 || isUploading || isStorageDisabled}
            onClick={handleUploadAll}
          >
            <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
            <span>
              {isUploading
                ? `Uploading (${currentFileIndex + 1}/${queuedFiles.length})...`
                : `Upload ${queuedFiles.length} File${queuedFiles.length === 1 ? "" : "s"} to Bunny`}
            </span>
          </Button>
        </div>
      </div>
    </Modal>
  );
};
