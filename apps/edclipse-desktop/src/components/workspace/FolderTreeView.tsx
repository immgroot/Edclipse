import React, { useState } from "react";
import {
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Plus,
  MoreVertical,
  Edit2,
  Move,
  Trash2,
  HardDrive,
  FolderTree,
} from "lucide-react";
import { WorkspaceFolderItem } from "../../types";

export interface FolderTreeViewProps {
  folders: WorkspaceFolderItem[];
  activeFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (folder: WorkspaceFolderItem) => void;
  onMoveFolder: (folder: WorkspaceFolderItem) => void;
  onDeleteFolder: (folder: WorkspaceFolderItem) => void;
  totalAssetsCount?: number;
}

export const FolderTreeView: React.FC<FolderTreeViewProps> = ({
  folders,
  activeFolderId,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
  totalAssetsCount = 0,
}) => {
  // Set of expanded folder IDs
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    // Auto-expand root folders that have children
    folders.forEach((f) => {
      if (f.children && f.children.length > 0) {
        initial.add(f.id);
      }
    });
    return initial;
  });

  // Track which folder has an open menu
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const toggleExpand = (e: React.MouseEvent, folderId: string) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const renderFolderItem = (folder: WorkspaceFolderItem, level: number = 0) => {
    const isExpanded = expandedIds.has(folder.id);
    const isActive = activeFolderId === folder.id;
    const hasChildren = folder.children && folder.children.length > 0;
    const paddingLeft = level * 16 + 8;

    return (
      <div key={folder.id} className="select-none">
        <div
          onClick={() => onSelectFolder(folder.id)}
          className={`group relative flex items-center justify-between py-1.5 pr-2 rounded-lg text-xs cursor-pointer transition-colors duration-150 ${
            isActive
              ? "bg-brand/15 text-brand font-semibold shadow-xs"
              : "text-content-secondary hover:text-content-primary hover:bg-surface-elevated"
          }`}
          style={{ paddingLeft: `${paddingLeft}px` }}
        >
          {/* Left: Expand Chevron + Folder Icon + Name */}
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {hasChildren ? (
              <button
                onClick={(e) => toggleExpand(e, folder.id)}
                className="p-0.5 rounded text-content-muted hover:text-content-primary hover:bg-surface-subtle transition-colors"
                title={isExpanded ? "Collapse folder" : "Expand folder"}
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}

            {isExpanded ? (
              <FolderOpen
                className={`w-4 h-4 shrink-0 ${
                  folder.color ? "" : isActive ? "text-brand" : "text-amber-400"
                }`}
                style={folder.color ? { color: folder.color } : undefined}
              />
            ) : (
              <Folder
                className={`w-4 h-4 shrink-0 ${
                  folder.color ? "" : isActive ? "text-brand" : "text-amber-400"
                }`}
                style={folder.color ? { color: folder.color } : undefined}
              />
            )}

            <span className="truncate" title={folder.name}>
              {folder.name}
            </span>
          </div>

          {/* Right: Badge / Actions */}
          <div className="flex items-center gap-1 shrink-0 ml-1">
            {/* Item count */}
            {folder.itemCount !== undefined && folder.itemCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-surface-elevated text-content-muted group-hover:hidden">
                {folder.itemCount}
              </span>
            )}

            {/* Quick Actions (visible on group hover) */}
            <div className="hidden group-hover:flex items-center gap-0.5">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onCreateFolder(folder.id);
                }}
                className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface-subtle transition-colors"
                title="Add subfolder"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpenId(menuOpenId === folder.id ? null : folder.id);
                }}
                className="p-1 rounded text-content-muted hover:text-content-primary hover:bg-surface-subtle transition-colors"
                title="Folder options"
              >
                <MoreVertical className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Context Dropdown Menu */}
          {menuOpenId === folder.id && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-2 top-8 z-30 w-36 py-1 bg-surface-elevated border border-border-base rounded-xl shadow-xl text-xs backdrop-blur-md"
            >
              <button
                onClick={() => {
                  setMenuOpenId(null);
                  onCreateFolder(folder.id);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-content-secondary hover:text-content-primary hover:bg-surface-subtle"
              >
                <Plus className="w-3.5 h-3.5 text-content-muted" />
                <span>New Subfolder</span>
              </button>
              <button
                onClick={() => {
                  setMenuOpenId(null);
                  onRenameFolder(folder);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-content-secondary hover:text-content-primary hover:bg-surface-subtle"
              >
                <Edit2 className="w-3.5 h-3.5 text-content-muted" />
                <span>Rename</span>
              </button>
              <button
                onClick={() => {
                  setMenuOpenId(null);
                  onMoveFolder(folder);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-content-secondary hover:text-content-primary hover:bg-surface-subtle"
              >
                <Move className="w-3.5 h-3.5 text-content-muted" />
                <span>Move</span>
              </button>
              <div className="my-1 border-t border-border-subtle" />
              <button
                onClick={() => {
                  setMenuOpenId(null);
                  onDeleteFolder(folder);
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>

        {/* Nested Child Folders */}
        {isExpanded && hasChildren && (
          <div className="space-y-0.5 mt-0.5">
            {folder.children!.map((child) => renderFolderItem(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-surface border-r border-border-base select-none">
      {/* Top Header of the Tree */}
      <div className="p-3 border-b border-border-subtle flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FolderTree className="w-4 h-4 text-brand" />
          <span className="text-xs font-bold uppercase tracking-wider text-content-primary">
            Workspace Tree
          </span>
        </div>
        <button
          onClick={() => onCreateFolder(null)}
          className="p-1 rounded-lg text-content-muted hover:text-brand hover:bg-surface-elevated transition-colors"
          title="Create root folder"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Tree Content */}
      <div
        className="flex-1 p-2 space-y-1 overflow-y-auto"
        onClick={() => setMenuOpenId(null)}
      >
        {/* All Files (Root) Entry */}
        <div
          onClick={() => onSelectFolder(null)}
          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors duration-150 ${
            activeFolderId === null
              ? "bg-brand/15 text-brand font-semibold shadow-xs"
              : "text-content-secondary hover:text-content-primary hover:bg-surface-elevated"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <HardDrive
              className={`w-4 h-4 shrink-0 ${
                activeFolderId === null ? "text-brand" : "text-content-muted"
              }`}
            />
            <span className="truncate font-medium">All Files (Root)</span>
          </div>
          {totalAssetsCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-surface-elevated text-content-muted">
              {totalAssetsCount}
            </span>
          )}
        </div>

        {/* Separator */}
        <div className="my-1.5 border-t border-border-subtle" />

        {/* Folder Hierarchy */}
        {folders.length === 0 ? (
          <div className="p-4 text-center text-content-muted text-xs">
            <p>No folders yet.</p>
            <button
              onClick={() => onCreateFolder(null)}
              className="mt-2 text-brand hover:underline font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Create first folder
            </button>
          </div>
        ) : (
          folders.map((folder) => renderFolderItem(folder, 0))
        )}
      </div>
    </div>
  );
};
