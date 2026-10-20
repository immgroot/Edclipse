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
      <div className="min-h-screen flex flex-col bg-stone-50/50 dark:bg-[#09090d]">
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
    <div className="min-h-screen flex flex-col bg-stone-50/50 dark:bg-[#09090d]">
      <Navbar />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div>
          <h1 className="text-xl font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-violet-500 dark:text-violet-400" />
            <span>My Study Notes</span>
          </h1>
          <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1">
            All notes and timestamped annotations captured across your courses.
          </p>
        </div>

        {isLoading ? (
          <div className="text-center py-20 text-xs text-zinc-500 font-mono">
            Loading notes...
          </div>
        ) : notes.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="You haven't added any notes yet."
            description="Write notes with timestamps in the lecture player to easily review key concepts later."
          />
        ) : (
          <div className="space-y-4">
            {notes.map((note) => (
              <Card
                key={note.id}
                variant="default"
                className="flex flex-col gap-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-stone-900 dark:text-zinc-200">
                      {note.course?.title}
                    </span>
                    <span className="text-stone-400 dark:text-zinc-600">•</span>
                    <span className="text-xs text-stone-500 dark:text-zinc-400">
                      {note.lecture?.title}
                    </span>
                    {note.timestamp !== null && note.timestamp !== undefined && (
                      <Badge
                        variant="brand"
                        size="sm"
                        icon={<Clock className="w-3 h-3" />}
                      >
                        {formatTime(note.timestamp)}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {note.course && note.lecture && (
                      <Link
                        href={`/learn/${note.course.slug}/${note.lecture.id}`}
                        className={getButtonClassName({
                          variant: "secondary",
                          size: "sm",
                        })}
                      >
                        <span>Open Lecture</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => handleDelete(note.id, e)}
                      title="Delete note"
                      className="text-stone-400 hover:text-rose-600 dark:text-zinc-500 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <p className="text-sm text-stone-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed bg-stone-50/80 dark:bg-zinc-950/40 p-3 rounded-xl border border-stone-200/80 dark:border-zinc-850">
                  {note.content}
                </p>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
