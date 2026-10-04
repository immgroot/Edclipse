"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function AdminTracksPage() {
  return (
    <div className="max-w-4xl mx-auto py-12 px-4 space-y-6 animate-fade-in">
      <div className="p-8 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xs space-y-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
          <Compass className="w-8 h-8" />
        </div>
        <div className="space-y-2 max-w-lg mx-auto">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">
            Specialized Learning Tracks Decommissioned
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
            The Specialized Learning Tracks administrative interface has been removed from the active Edclipse product in Staff &amp; Permissions 3.2. Existing database records are preserved safely in storage, but tracks are no longer managed through this console.
          </p>
        </div>
        <div className="pt-2 flex justify-center">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 text-xs font-semibold shadow-xs transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Admin Console</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
