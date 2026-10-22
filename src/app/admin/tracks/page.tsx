"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function AdminTracksPage() {
  return (
    <div className="max-w-4xl mx-auto py-12 px-4 space-y-6 animate-fade-in">
      <div className="p-8 rounded-3xl bg-white dark:dark:bg-[#12121a] bg-stone-50 border border-stone-200 dark:dark:border-[#272732] border-stone-200 shadow-xs space-y-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400">
          <Compass className="w-8 h-8" />
        </div>
        <div className="space-y-2 max-w-lg mx-auto">
          <h1 className="text-xl font-bold text-stone-900 dark:text-stone-900 dark:text-stone-100">
            Specialized Learning Tracks Decommissioned
          </h1>
          <p className="text-xs text-stone-400 dark:text-stone-500 dark:text-stone-500 dark:text-stone-400 leading-relaxed">
            The Specialized Learning Tracks administrative interface has been removed from the active Edclipse product in Staff &amp; Permissions 3.2. Existing database records are preserved safely in storage, but tracks are no longer managed through this console.
          </p>
        </div>
        <div className="pt-2 flex justify-center">
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl dark:bg-[#181824] bg-stone-900 text-white dark:text-stone-100 hover:dark:bg-[#202030] hover:bg-stone-800 text-xs font-semibold shadow-xs transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Return to Admin Console</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
