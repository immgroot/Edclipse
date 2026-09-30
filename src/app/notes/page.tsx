"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { FileText, Clock, ArrowRight, Trash2 } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { formatTime } from "@/lib/utils";
import { NoteData } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";

export default function NotesPage() {
  const { isFeatureEnabled } = useSiteSettings();
  const { success, error } = useToast();
  const [notes, setNotes] = useState<NoteData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [featureBlocked, setFeatureBlocked] = useState(false);

  const loadNotes = async () => {
    try {
      const res = await fetch("/api/notes");
      if (res.status === 403 || res.status === 503) {
        setFeatureBlocked(true);
        return;
      }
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
    loadNotes();
  }, []);

  const isEnabled = isFeatureEnabled("feature.notes", true) && !featureBlocked;

  if (!isEnabled && !isLoading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#09090b]">
        <Navbar />
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <FeatureUnavailable
            title="Lecture Notes Unavailable"
            description="The notes feature is currently disabled or temporarily paused by system administrator. Your saved notes remain safely preserved."
          />
        </main>
      </div>
    );
  }

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    try {
      const res = await fetch(`/api/notes/${id}`, { method: "DELETE" });
      if (res.ok) {
        setNotes((prev) => prev.filter((n) => n.id !== id));
        success("Note deleted");
      }
    } catch {
      error("Failed to delete note");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-xl font-bold text-zinc-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-violet-400" />
            <span>My Study Notes</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            All notes and timestamped annotations captured across your courses.
          </p>
        </div>

        {isLoading ? (
          <div className="text-center py-20 text-xs text-zinc-500 font-mono">
            Loading notes...
          </div>
        ) : notes.length === 0 ? (
          <div className="text-center py-16 bg-zinc-900/30 border border-dashed border-zinc-800 rounded-2xl p-8">
            <FileText className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
            <h4 className="text-base font-medium text-zinc-300">
              You haven&apos;t added any notes yet.
            </h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              Write notes with timestamps in the lecture player to easily review key concepts later.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {notes.map((note) => (
              <div
                key={note.id}
                className="p-5 rounded-xl bg-zinc-900/60 border border-zinc-800 hover:border-zinc-700/80 transition-all flex flex-col gap-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-zinc-200">
                      {note.course?.title}
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-xs text-zinc-400">
                      {note.lecture?.title}
                    </span>
                    {note.timestamp !== null && note.timestamp !== undefined && (
                      <span className="flex items-center gap-1 text-[11px] font-mono text-violet-400 bg-violet-950/40 border border-violet-800/40 px-2 py-0.5 rounded">
                        <Clock className="w-3 h-3" />
                        {formatTime(note.timestamp)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {note.course && note.lecture && (
                      <Link
                        href={`/learn/${note.course.slug}/${note.lecture.id}`}
                        className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800/60 hover:bg-zinc-800 transition-colors"
                      >
                        <span>Open Lecture</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    )}
                    <button
                      onClick={(e) => handleDelete(note.id, e)}
                      className="text-zinc-500 hover:text-rose-400 p-1 rounded transition-colors"
                      title="Delete note"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed bg-zinc-950/40 p-3 rounded-lg border border-zinc-850">
                  {note.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
