"use client";

import React, { useState, useEffect } from "react";
import {
  ToggleLeft,
  ToggleRight,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Sliders,
  Power,
  Users,
  X,
  Search,
} from "lucide-react";

interface Feature {
  id: string;
  key: string;
  name: string;
  description: string | null;
  category: string;
  globalEnabled: boolean;
  killSwitchActive: boolean;
  killReason: string | null;
  betaAccessOnly: boolean;
  overrides?: Array<{
    id: string;
    userId: string;
    enabled: boolean;
    user: {
      name: string | null;
      email: string | null;
    };
  }>;
}

export default function FeaturesAdminPage() {
  const [features, setFeatures] = useState<Feature[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Search filter
  const [search, setSearch] = useState("");

  // Kill Switch Modal
  const [killModalFeature, setKillModalFeature] = useState<Feature | null>(null);
  const [killReason, setKillReason] = useState("");
  const [submittingKill, setSubmittingKill] = useState(false);

  const fetchFeatures = async () => {
    try {
      const res = await fetch("/api/admin/features");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load features");
      setFeatures(data.features || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeatures();
  }, []);

  const handleToggleGlobal = async (key: string, currentVal: boolean) => {
    try {
      const res = await fetch("/api/admin/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SET_GLOBAL",
          key,
          enabled: !currentVal,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(data.message);
      fetchFeatures();
    } catch (err: any) {
      alert(err.message || "Failed to update global state");
    }
  };

  const handleConfirmKillSwitch = async () => {
    if (!killModalFeature) return;
    setSubmittingKill(true);
    try {
      const isCurrentlyKilled = killModalFeature.killSwitchActive;
      const res = await fetch("/api/admin/features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "KILL_SWITCH",
          key: killModalFeature.key,
          killActive: !isCurrentlyKilled,
          reason: killReason || "Triggered manually via Admin Control Console",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setKillModalFeature(null);
      setKillReason("");
      setSuccessMsg(data.message);
      fetchFeatures();
    } catch (err: any) {
      alert(err.message || "Failed to update kill switch");
    } finally {
      setSubmittingKill(false);
    }
  };

  const filteredFeatures = features.filter(
    (f) =>
      f.name.toLowerCase().includes(search.toLowerCase()) ||
      f.key.toLowerCase().includes(search.toLowerCase()) ||
      f.category.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Sliders className="w-7 h-7 text-purple-400" />
            Feature Flags & Circuit Breakers
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Authoritative runtime toggles for platform modules with emergency circuit breaker kill switches.
          </p>
        </div>

        <button
          onClick={fetchFeatures}
          className="flex items-center gap-2 px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Reload Flags</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/50 flex items-center justify-between text-red-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/50 flex items-center justify-between text-emerald-300 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search Input */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter features by name or key..."
          className="w-full pl-10 pr-4 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
        />
      </div>

      {/* Feature Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full py-12 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
            <span>Loading feature definitions...</span>
          </div>
        ) : filteredFeatures.length === 0 ? (
          <div className="col-span-full py-12 text-center text-xs text-zinc-500">
            No features matched your search criteria.
          </div>
        ) : (
          filteredFeatures.map((f) => {
            const isKilled = f.killSwitchActive;

            return (
              <div
                key={f.id}
                className={`p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                  isKilled
                    ? "bg-red-950/20 border-red-900/60 shadow-lg shadow-red-950/20"
                    : f.globalEnabled
                    ? "bg-zinc-900/80 border-zinc-800/90"
                    : "bg-zinc-950 border-zinc-900 opacity-80"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                      {f.category}
                    </span>

                    {isKilled && (
                      <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold uppercase tracking-wider animate-pulse">
                        CIRCUIT KILLED
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-bold text-white mb-1">{f.name}</h3>
                  <code className="text-[11px] text-purple-400 font-mono block mb-2">{f.key}</code>
                  <p className="text-xs text-zinc-400 leading-relaxed mb-4">
                    {f.description || "No description provided."}
                  </p>

                  {isKilled && f.killReason && (
                    <div className="p-2.5 rounded-lg bg-red-950/60 border border-red-800/60 text-[11px] text-red-300 mb-4">
                      <strong>Kill Reason:</strong> {f.killReason}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-zinc-800/80 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Global Status:</span>
                    <button
                      onClick={() => handleToggleGlobal(f.key, f.globalEnabled)}
                      disabled={isKilled}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                        f.globalEnabled
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                          : "bg-zinc-800 text-zinc-500"
                      } ${isKilled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      {f.globalEnabled ? "ENABLED" : "DISABLED"}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-zinc-400">Emergency Circuit:</span>
                    <button
                      onClick={() => {
                        setKillModalFeature(f);
                        setKillReason(f.killReason || "");
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        isKilled
                          ? "bg-red-600 hover:bg-red-500 text-white shadow-md shadow-red-950/50"
                          : "bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isKilled ? "Disengage Kill" : "Trip Kill Switch"}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* KILL SWITCH CONFIRMATION MODAL */}
      {killModalFeature && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-900 border border-red-800/60 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-950/60 border border-red-500/40 flex items-center justify-center text-red-400 flex-shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  {killModalFeature.killSwitchActive ? "Disengage Kill Switch" : "Trigger Emergency Kill Switch"}
                </h2>
                <p className="text-xs text-zinc-400">
                  Feature: <span className="text-red-400 font-mono">{killModalFeature.key}</span>
                </p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 mb-4 leading-relaxed">
              {killModalFeature.killSwitchActive
                ? "Disengaging the emergency kill switch restores normal feature resolution and evaluation for this module."
                : "Engaging this circuit breaker immediately drops all student access to this feature globally across every device and endpoint regardless of subscription tier or beta overrides."}
            </p>

            {!killModalFeature.killSwitchActive && (
              <div className="mb-4">
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Reason for Incident / Audit Log
                </label>
                <input
                  type="text"
                  required
                  value={killReason}
                  onChange={(e) => setKillReason(e.target.value)}
                  placeholder="e.g. Upstream API outage or security concern"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 placeholder-zinc-600"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setKillModalFeature(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingKill}
                onClick={handleConfirmKillSwitch}
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-lg transition-colors flex items-center gap-1.5 ${
                  killModalFeature.killSwitchActive
                    ? "bg-zinc-700 hover:bg-zinc-600"
                    : "bg-red-600 hover:bg-red-500 shadow-red-950/40"
                }`}
              >
                {submittingKill && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {killModalFeature.killSwitchActive ? "Disengage Kill Switch" : "Confirm Emergency Kill"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
