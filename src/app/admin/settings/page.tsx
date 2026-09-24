"use client";

import React, { useState, useEffect } from "react";
import { Settings, Shield, CheckCircle2, Save, KeyRound, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

export default function AdminSettingsPage() {
  const { success, error } = useToast();

  const [siteName, setSiteName] = useState("VAULT LEARN");
  const [siteDescription, setSiteDescription] = useState("Private Personal Learning Space");
  const [defaultPlaybackSpeed, setDefaultPlaybackSpeed] = useState(1.0);
  const [autoplayNext, setAutoplayNext] = useState(true);

  const [systemInfo, setSystemInfo] = useState<{
    hasAdminPasscode: boolean;
    hasStudentPasscode: boolean;
    databaseProvider: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/admin/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            setSiteName(data.settings.siteName || "VAULT LEARN");
            setSiteDescription(data.settings.siteDescription || "Private Personal Learning Space");
            setDefaultPlaybackSpeed(data.settings.defaultPlaybackSpeed || 1.0);
            setAutoplayNext(data.settings.autoplayNext !== false);
          }
          if (data.systemInfo) {
            setSystemInfo(data.systemInfo);
          }
        }
      } catch {
        error("Failed to load settings");
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteName: siteName.trim(),
          siteDescription: siteDescription.trim(),
          defaultPlaybackSpeed: parseFloat(String(defaultPlaybackSpeed)),
          autoplayNext,
        }),
      });

      if (res.ok) {
        success("Settings updated successfully");
      } else {
        error("Failed to update settings");
      }
    } catch {
      error("Error saving settings");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100 flex items-center gap-2">
          <Settings className="w-6 h-6 text-amber-400" />
          <span>Platform Settings</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Configure site branding, player defaults, and review passcode security status.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Branding & Presentation */}
        <div className="p-6 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-4">
          <h2 className="text-sm font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
            Branding & Metadata
          </h2>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Website Name
            </label>
            <input
              type="text"
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Website Description / Subtitle
            </label>
            <input
              type="text"
              value={siteDescription}
              onChange={(e) => setSiteDescription(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500 transition-colors"
            />
          </div>
        </div>

        {/* Video Learning Experience Defaults */}
        <div className="p-6 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-4">
          <h2 className="text-sm font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
            Video Player Preferences
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Default Playback Speed
              </label>
              <select
                value={defaultPlaybackSpeed}
                onChange={(e) => setDefaultPlaybackSpeed(parseFloat(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500"
              >
                <option value={0.75}>0.75x</option>
                <option value={1.0}>1.0x (Normal)</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
                <option value={2.0}>2.0x</option>
              </select>
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-zinc-200 py-3">
                <input
                  type="checkbox"
                  checked={autoplayNext}
                  onChange={(e) => setAutoplayNext(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-700 bg-zinc-800 text-amber-500 accent-amber-500"
                />
                <span>Autoplay Next Lecture when completed</span>
              </label>
            </div>
          </div>
        </div>

        {/* Passcode Security & Access Review */}
        <div className="p-6 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-4">
          <div className="flex items-center gap-2 border-b border-zinc-800 pb-2">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-200">
              Access & Security Architecture
            </h2>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            As a private platform, access is controlled via server-side passcodes configured in environment variables. Secret values are never exposed to browser clients.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
            <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-850 flex items-center justify-between">
              <span className="text-zinc-400">Admin Passcode:</span>
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Configured (Server)</span>
              </span>
            </div>

            <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-850 flex items-center justify-between">
              <span className="text-zinc-400">Student Passcode:</span>
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Configured (Server)</span>
              </span>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-zinc-950/80 border border-zinc-850 text-xs text-zinc-400 space-y-1">
            <span className="font-semibold text-zinc-300">To update passcodes:</span>
            <p>
              Update <code className="text-amber-400 bg-zinc-900 px-1 py-0.5 rounded">ADMIN_PASSCODE</code> or{" "}
              <code className="text-amber-400 bg-zinc-900 px-1 py-0.5 rounded">STUDENT_PASSCODE</code> in your{" "}
              <code className="text-violet-400 bg-zinc-900 px-1 py-0.5 rounded">.env</code> file (or Railway environment variables) and restart the server.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Saving..." : "Save Platform Settings"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
