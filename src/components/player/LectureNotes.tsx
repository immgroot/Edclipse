"use client";

import React, { useState, useEffect } from "react";
import { Plus, Trash2, Clock, StickyNote, Send } from "lucide-react";
import { NoteData } from "@/lib/types";
import { formatTime } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";

interface LectureNotesProps {
  courseId: string;
  lectureId: string;
  getCurrentTime?: () => number;
  onSeek?: (seconds: number) => void;
}

export function LectureNotes({
  courseId,
  lectureId,
  getCurrentTime,
  onSeek,
}: LectureNotesProps) {
  const { success, error } = useToast();
  const [notes, setNotes] = useState<NoteData[]>([]);
  const [content, setContent] = useState("");
  const [includeTimestamp, setIncludeTimestamp] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch notes for this lecture
  const loadNotes = async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`/api/notes?lectureId=${lectureId}`);
      if (res.ok) {
        const data = await res.json();
        setNotes(data.notes || []);
      }
    } catch {
      error("Failed to load notes");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (lectureId) loadNotes();
  }, [lectureId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    let timestamp: number | null = null;
    if (includeTimestamp && getCurrentTime) {
      timestamp = Math.floor(getCurrentTime());
    }

    try {
      setIsSubmitting(true);
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          lectureId,
          content: content.trim(),
          timestamp,
        }),
      });

      if (res.ok) {
        setContent("");
        success("Note saved");
        await loadNotes();
      } else {
        error("Failed to save note");
      }
    } catch {
      error("Failed to save note");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    try {
      const res = await fetch(`/api/notes/${noteId}`, { method: "DELETE" });
      if (res.ok) {
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
        success("Note deleted");
      }
    } catch {
      error("Failed to delete note");
    }
  };

  return (
    <div className="space-y-6">
      {/* Create Note Input Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 flex flex-col gap-3"
      >
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Take a personal study note for this lecture..."
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-violet-500 transition-colors resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {getCurrentTime && (
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeTimestamp}
                onChange={(e) => setIncludeTimestamp(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-zinc-700 bg-zinc-800 text-violet-600 accent-violet-600"
              />
              <span className="flex items-center gap-1 text-violet-300 font-mono">
                <Clock className="w-3 h-3" />
                Attach current timestamp ({formatTime(getCurrentTime())})
              </span>
            </label>
          )}

          <button
            type="submit"
            disabled={!content.trim() || isSubmitting}
            className="ml-auto px-4 py-2 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Send className="w-3 h-3" />
            <span>{isSubmitting ? "Saving..." : "Save Note"}</span>
          </button>
        </div>
      </form>

      {/* Notes List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="text-center py-8 text-xs text-zinc-400">Loading notes...</div>
        ) : notes.length === 0 ? (
          <div className="text-center py-10 bg-zinc-900/20 border border-dashed border-zinc-800/80 rounded-xl">
            <StickyNote className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
            <p className="text-sm text-zinc-400">You haven't added any notes yet.</p>
            <p className="text-xs text-zinc-400 mt-1">
              Add personal notes or command snippets with timestamps as you watch.
            </p>
          </div>
        ) : (
          notes.map((note) => (
            <div
              key={note.id}
              className="bg-zinc-900/40 border border-zinc-800/80 rounded-xl p-4 flex flex-col gap-2 hover:border-zinc-700/80 transition-colors"
            >
              <div className="flex items-center justify-between">
                {note.timestamp !== null && note.timestamp !== undefined ? (
                  <button
                    onClick={() => onSeek && onSeek(note.timestamp!)}
                    className="flex items-center gap-1 text-xs font-mono font-medium text-violet-400 hover:text-violet-300 bg-violet-950/40 border border-violet-800/40 px-2 py-0.5 rounded transition-colors"
                    title="Jump to this moment in video"
                  >
                    <Clock className="w-3 h-3" />
                    <span>{formatTime(note.timestamp)}</span>
                  </button>
                ) : (
                  <span className="text-xs text-zinc-400 font-mono">General note</span>
                )}

                <button
                  onClick={() => handleDelete(note.id)}
                  className="text-zinc-500 hover:text-rose-400 p-1 rounded transition-colors"
                  title="Delete note"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {note.content}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
