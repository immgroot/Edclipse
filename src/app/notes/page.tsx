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
import { Button, Badge, Card, EmptyState, getButtonClassName } from "@/components/ui";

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
      <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
        <Navbar />
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <FeatureUnavailable
            featureName="Lecture Notes"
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
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-600 dark:text-violet-400">
            <span>Student Portal</span>
            <span className="text-stone-300 dark:text-zinc-600">/</span>
            <span className="text-stone-500 dark:text-zinc-400">Study Notebook</span>
          </div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2 mt-1">
            <FileText className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <span>My Study Notes</span>
          </h1>
          <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1">
            All notes and timestamped annotations captured across your courses.
          </p>
        </div>

        {isLoading ? (
          <div className="text-center py-20 text-xs text-stone-500 dark:text-zinc-400 font-mono">
            Loading notes...
          </div>
        ) : notes.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-zinc-900/30 border border-dashed border-stone-200 dark:border-zinc-800 rounded-2xl p-8 shadow-xs">
            <FileText className="w-10 h-10 text-stone-400 dark:text-zinc-600 mx-auto mb-3" />
            <h4 className="text-base font-semibold text-stone-900 dark:text-zinc-300">
              You haven&apos;t added any notes yet.
            </h4>
            <p className="text-xs text-stone-500 dark:text-zinc-500 mt-1 max-w-sm mx-auto leading-relaxed">
              Write notes with timestamps in the lecture player to easily review key concepts later.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {notes.map((note) => (
              <div
                key={note.id}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs hover:border-violet-300 dark:hover:border-zinc-700 transition-all flex flex-col gap-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-stone-900 dark:text-zinc-200">
                      {note.course?.title}
                    </span>
                    <span className="text-stone-300 dark:text-zinc-600">•</span>
                    <span className="text-xs text-stone-600 dark:text-zinc-400">
                      {note.lecture?.title}
                    </span>
                    {note.timestamp !== null && note.timestamp !== undefined && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 border border-violet-200 dark:border-violet-800/40 font-semibold">
                        <Clock className="w-3 h-3 text-violet-600 dark:text-violet-400" />
                        <span>{formatTime(note.timestamp)}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {note.course && note.lecture && (
                      <Link
                        href={`/learn/${note.course.slug}/${note.lecture.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 text-xs font-semibold transition-colors"
                      >
                        <span>Open Lecture</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleDelete(note.id, e)}
                      title="Delete note"
                      className="p-1.5 rounded-xl text-stone-400 hover:text-rose-600 dark:text-zinc-500 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-stone-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed bg-stone-50 dark:bg-zinc-950/40 p-4 rounded-xl border border-stone-200/80 dark:border-zinc-850">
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
