"use client";

import React, { useState } from "react";
import { AlertTriangle, Layers, Film, Check, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";

export interface SharedLectureItem {
  lectureId: string;
  lectureTitle: string;
  sectionId: string;
  sectionTitle: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  isCurrentLecture: boolean;
}

export interface SharedBunnyGuidModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (confirmationToken: string) => void;
  actionType: "upload" | "replace" | "delete";
  affectedLectures: SharedLectureItem[];
  confirmationToken: string;
  bunnyVideoId: string;
  srclang?: string;
  isLoading?: boolean;
}

export function SharedBunnyGuidModal({
  isOpen,
  onClose,
  onConfirm,
  actionType,
  affectedLectures,
  confirmationToken,
  bunnyVideoId,
  srclang,
  isLoading = false,
}: SharedBunnyGuidModalProps) {
  const [hasAcknowledged, setHasAcknowledged] = useState(false);

  const actionVerb =
    actionType === "delete"
      ? "Deleting"
      : actionType === "replace"
      ? "Replacing"
      : "Uploading";

  const handleConfirm = () => {
    if (!hasAcknowledged) return;
    onConfirm(confirmationToken);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Shared Video Caption Warning"
      description="This video asset is linked to multiple course lectures."
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        {/* Warning Banner */}
        <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-600/50 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-200/90 space-y-1">
            <p className="font-semibold text-amber-300">
              {actionVerb} this caption track affects {affectedLectures.length} lectures!
            </p>
            <p className="leading-relaxed">
              Bunny Stream stores subtitles on the underlying video asset. Any modifications
              or deletions will immediately synchronize to all lectures sharing this video GUID.
            </p>
          </div>
        </div>

        {/* Video GUID Info */}
        <div className="p-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 text-xs font-mono flex items-center justify-between">
          <span className="text-zinc-500">Bunny Video GUID:</span>
          <span className="text-zinc-300 font-semibold">{bunnyVideoId}</span>
        </div>

        {/* List of Affected Lectures */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-violet-400" />
              <span>Affected Lectures ({affectedLectures.length})</span>
            </span>
          </div>

          <div className="max-h-48 overflow-y-auto rounded-lg border border-zinc-800 divide-y divide-zinc-800/80 bg-zinc-950/50">
            {affectedLectures.map((item) => (
              <div
                key={item.lectureId}
                className={`p-2.5 text-xs flex items-center justify-between gap-3 ${
                  item.isCurrentLecture ? "bg-amber-500/10" : ""
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-200 truncate">
                      {item.lectureTitle}
                    </span>
                    {item.isCurrentLecture && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[10px] font-semibold font-mono shrink-0">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 truncate">
                    Course: <span className="text-zinc-400">{item.courseTitle}</span> • Section:{" "}
                    <span className="text-zinc-400">{item.sectionTitle}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Acknowledgement Checkbox */}
        <div className="pt-2">
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-zinc-900/80 border border-zinc-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hasAcknowledged}
              onChange={(e) => setHasAcknowledged(e.target.checked)}
              className="mt-0.5 rounded border-zinc-700 text-amber-500 focus:ring-amber-500"
            />
            <span className="text-xs text-zinc-300 leading-snug">
              I understand that {actionVerb.toLowerCase()}{" "}
              {srclang ? `the "${srclang.toUpperCase()}" track` : "this caption track"} will
              update playback for all {affectedLectures.length} lectures listed above.
            </span>
          </label>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 rounded-lg"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!hasAcknowledged || isLoading}
            className={`px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors ${
              actionType === "delete"
                ? "bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                : "bg-amber-500 hover:bg-amber-400 text-zinc-950 disabled:opacity-50 disabled:cursor-not-allowed"
            }`}
          >
            {isLoading ? (
              <span>Applying...</span>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Confirm & Apply to All ({affectedLectures.length})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}
