"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Compass,
  LifeBuoy,
  User,
  BookOpen,
  ArrowRight,
  X,
  Loader2,
  CornerDownLeft,
  Lock,
} from "lucide-react";

interface SearchResults {
  navigation: Array<{ id: string; title: string; category: string; href: string; isLocked?: boolean; lockReason?: string }>;
  tickets: Array<{ id: string; ref: string; title: string; student: string; status: string; priority: string; href: string; isLocked?: boolean; lockReason?: string }>;
  students: Array<{ id: string; title: string; subtitle: string; region: string; status: string; href: string; isLocked?: boolean; lockReason?: string }>;
  courses: Array<{ id: string; title: string; subtitle: string; href: string; isLocked?: boolean; lockReason?: string }>;
}

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [lockedFeedback, setLockedFeedback] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResults>({
    navigation: [],
    tickets: [],
    students: [],
    courses: [],
  });
  const [selectedIndex, setSelectedIndex] = useState(0);

  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  // Flattened items for index-based keyboard navigation
  const flatItems = [
    ...results.navigation.map((n) => ({ ...n, type: "navigation" as const })),
    ...results.tickets.map((t) => ({ ...t, type: "ticket" as const })),
    ...results.students.map((s) => ({ ...s, type: "student" as const })),
    ...results.courses.map((c) => ({ ...c, type: "course" as const })),
  ];

  // Listen for Ctrl+K / Cmd+K and custom event
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    };

    const handleCustomOpen = () => {
      setIsOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("open-admin-command-palette", handleCustomOpen);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("open-admin-command-palette", handleCustomOpen);
    };
  }, [isOpen]);

  // Focus input on open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      fetchResults("");
    } else {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [isOpen]);

  const fetchResults = useCallback(async (q: string) => {
    try {
      setLoading(true);
      const res = await fetch(`/api/admin/command-palette?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        setResults({
          navigation: data.navigation || [],
          tickets: data.tickets || [],
          students: data.students || [],
          courses: data.courses || [],
        });
        setSelectedIndex(0);
      }
    } catch (err) {
      console.error("Failed to query command palette", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounce search
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      fetchResults(query);
    }, 180);
    return () => clearTimeout(timer);
  }, [query, isOpen, fetchResults]);

  const navigateTo = (item: string | { href: string; isLocked?: boolean; lockReason?: string }) => {
    if (typeof item === "string") {
      setIsOpen(false);
      router.push(item);
      return;
    }
    if (item.isLocked) {
      setLockedFeedback(item.lockReason || "Access to this module is locked by your staff permissions policy.");
      return;
    }
    setIsOpen(false);
    router.push(item.href);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (flatItems.length > 0 ? (prev + 1) % flatItems.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (flatItems.length > 0 ? (prev - 1 + flatItems.length) % flatItems.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const current = flatItems[selectedIndex];
      if (current) {
        navigateTo(current);
      }
    }
  };

  if (!isOpen) return null;

  let runningIndex = 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/70 backdrop-blur-sm transition-opacity"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b dark:border-[#272732] border-stone-200 dark:bg-[#181824]/60 bg-stone-50">
          <Search className="w-5 h-5 text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (lockedFeedback) setLockedFeedback(null);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search tickets (#XT8R7H), students, courses, or jump to..."
            className="flex-1 bg-transparent text-sm text-stone-900 dark:text-stone-100 placeholder-stone-400 dark:placeholder-stone-500 focus:outline-none"
          />
          {loading ? (
            <Loader2 className="w-4 h-4 text-violet-400 animate-spin shrink-0" />
          ) : query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                if (lockedFeedback) setLockedFeedback(null);
              }}
              className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-800 rounded border border-zinc-700">
              ESC
            </kbd>
          )}
        </div>

        {/* Locked Feedback Notice */}
        {lockedFeedback && (
          <div className="mx-3 my-2 p-2.5 rounded-xl bg-amber-950/40 border border-amber-800/60 flex items-center justify-between text-xs text-amber-300 animate-in fade-in">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{lockedFeedback}</span>
            </div>
            <button
              type="button"
              onClick={() => setLockedFeedback(null)}
              className="p-1 text-amber-400 hover:text-amber-200 transition-colors"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Results Container */}
        <div className="overflow-y-auto p-2 space-y-4">
          {flatItems.length === 0 && !loading && (
            <div className="py-10 text-center text-sm text-zinc-500">
              No matching pages, tickets, or students found for "{query}".
            </div>
          )}

          {/* Navigation Section */}
          {results.navigation.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[10px] font-mono font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                Navigation
              </div>
              <div className="space-y-0.5">
                {results.navigation.map((item) => {
                  const currentIndex = runningIndex++;
                  const isSelected = selectedIndex === currentIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-disabled={item.isLocked ? "true" : undefined}
                      title={item.isLocked ? (item.lockReason || "Locked") : undefined}
                      onClick={() => navigateTo(item)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        item.isLocked
                          ? isSelected
                            ? "bg-amber-950/30 text-amber-300 border border-amber-800/40 opacity-80"
                            : "text-zinc-400 hover:bg-zinc-900/60 border border-transparent opacity-75"
                          : isSelected
                            ? "dark:bg-violet-950/40 bg-violet-50 text-violet-700 dark:text-violet-300 border border-violet-500/30 font-medium"
                            : "text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181824] border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.isLocked ? (
                          <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                        ) : (
                          <Compass className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                        <span className={`truncate ${item.isLocked ? "text-zinc-400 font-normal" : "font-medium"}`}>
                          {item.title}
                        </span>
                        {item.isLocked && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-950/70 text-amber-400 border border-amber-800/40 shrink-0">
                            LOCKED
                          </span>
                        )}
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Support Tickets Section */}
          {results.tickets.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[10px] font-mono font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                Support Tickets
              </div>
              <div className="space-y-0.5">
                {results.tickets.map((t) => {
                  const currentIndex = runningIndex++;
                  const isSelected = selectedIndex === currentIndex;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => navigateTo(t.href)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        isSelected ? "dark:bg-violet-950/40 bg-violet-50 text-violet-700 dark:text-violet-300 border border-violet-500/30 font-medium" : "text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181824] border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <LifeBuoy className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="font-mono font-bold text-amber-400 shrink-0">
                          {t.ref}
                        </span>
                        <span className="font-medium truncate text-stone-900 dark:text-stone-100">{t.title}</span>
                        <span className="text-[11px] text-zinc-500 shrink-0 truncate">({t.student})</span>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-600 dark:text-stone-400 border dark:border-[#272732] border-stone-200 shrink-0">
                        {t.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Students Section */}
          {results.students.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[10px] font-mono font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                Students & Accounts
              </div>
              <div className="space-y-0.5">
                {results.students.map((s) => {
                  const currentIndex = runningIndex++;
                  const isSelected = selectedIndex === currentIndex;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => navigateTo(s.href)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        isSelected ? "dark:bg-violet-950/40 bg-violet-50 text-violet-700 dark:text-violet-300 border border-violet-500/30 font-medium" : "text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181824] border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <User className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-medium text-stone-900 dark:text-stone-100 truncate">{s.title}</span>
                        <span className="text-[11px] text-zinc-500 truncate">{s.subtitle}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 text-emerald-400 border border-emerald-800/40">
                          {s.region}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-zinc-600" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Courses Section */}
          {results.courses.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[10px] font-mono font-bold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                Courses
              </div>
              <div className="space-y-0.5">
                {results.courses.map((c) => {
                  const currentIndex = runningIndex++;
                  const isSelected = selectedIndex === currentIndex;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => navigateTo(c.href)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                        isSelected ? "dark:bg-violet-950/40 bg-violet-50 text-violet-700 dark:text-violet-300 border border-violet-500/30 font-medium" : "text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181824] border border-transparent"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BookOpen className="w-4 h-4 text-violet-400 shrink-0" />
                        <span className="font-medium text-stone-900 dark:text-stone-100 truncate">{c.title}</span>
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700 shrink-0">
                        {c.subtitle}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 border-t border-zinc-800 bg-zinc-900/40 flex items-center justify-between text-[11px] text-zinc-500">
          <div className="flex items-center gap-2">
            <span>Use</span>
            <kbd className="px-1 py-0.5 font-mono text-[10px] bg-zinc-800 rounded border border-zinc-700">↑</kbd>
            <kbd className="px-1 py-0.5 font-mono text-[10px] bg-zinc-800 rounded border border-zinc-700">↓</kbd>
            <span>to navigate</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span>Press</span>
            <kbd className="px-1 py-0.5 font-mono text-[10px] bg-zinc-800 rounded border border-zinc-700 flex items-center gap-0.5">
              <CornerDownLeft className="w-2.5 h-2.5" /> Enter
            </kbd>
            <span>to select</span>
          </div>
        </div>
      </div>
    </div>
  );
}
