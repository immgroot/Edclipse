"use client";

import React, { useState, useEffect } from "react";
import { Clock, X, CheckCircle2, AlertTriangle, RefreshCw, Sliders } from "lucide-react";

interface SlaPolicy {
  id: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  firstResponseMinutes: number;
  resolutionMinutes: number;
  warningThresholdMinutes: number;
  updatedAt: string;
}

interface SlaPolicyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export function SlaPolicyModal({ isOpen, onClose, onSaved }: SlaPolicyModalProps) {
  const [policies, setPolicies] = useState<SlaPolicy[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchPolicies = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/support/sla-policy");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load SLA policies");
      setPolicies(data.policies || []);
    } catch (err: any) {
      setError(err.message || "Failed to fetch policies");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchPolicies();
      setSuccess(null);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUpdatePolicy = (priority: string, field: keyof SlaPolicy, value: number) => {
    setPolicies((prev) =>
      prev.map((p) => (p.priority === priority ? { ...p, [field]: Math.max(1, value) } : p))
    );
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/support/sla-policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          policies: policies.map((p) => ({
            priority: p.priority,
            firstResponseMinutes: p.firstResponseMinutes,
            resolutionMinutes: p.resolutionMinutes,
            warningThresholdMinutes: p.warningThresholdMinutes,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save SLA policies");
      setSuccess("SLA policies saved and operational queue updated.");
      if (onSaved) onSaved();
    } catch (err: any) {
      setError(err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-300">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Support SLA Policy Configuration</h3>
              <p className="text-xs text-zinc-400">Configure response and resolution thresholds per priority tier</p>
            </div>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-zinc-500">
            <RefreshCw className="w-5 h-5 animate-spin text-purple-400" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2 text-[11px] font-semibold text-zinc-400 px-3 uppercase tracking-wider">
              <div>Priority Tier</div>
              <div>First Response (min)</div>
              <div>Resolution Target (min)</div>
              <div>Warning Alert (min)</div>
            </div>

            <div className="divide-y divide-zinc-800/60 border border-zinc-800/80 rounded-xl bg-zinc-900/40 overflow-hidden">
              {policies.map((p) => {
                const badgeColor =
                  p.priority === "URGENT"
                    ? "bg-red-500/20 text-red-300 border-red-500/30"
                    : p.priority === "HIGH"
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                    : p.priority === "NORMAL"
                    ? "bg-blue-500/20 text-blue-300 border-blue-500/30"
                    : "bg-zinc-800 text-zinc-400 border-zinc-700";

                return (
                  <div key={p.priority} className="p-3 grid grid-cols-4 gap-2 items-center text-xs">
                    <div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${badgeColor}`}>
                        {p.priority}
                      </span>
                    </div>

                    <div>
                      <input
                        type="number"
                        min={5}
                        value={p.firstResponseMinutes}
                        onChange={(e) =>
                          handleUpdatePolicy(p.priority, "firstResponseMinutes", parseInt(e.target.value) || 0)
                        }
                        className="w-24 px-2.5 py-1 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 font-mono text-xs focus:outline-none focus:border-purple-500"
                      />
                    </div>

                    <div>
                      <input
                        type="number"
                        min={15}
                        value={p.resolutionMinutes}
                        onChange={(e) =>
                          handleUpdatePolicy(p.priority, "resolutionMinutes", parseInt(e.target.value) || 0)
                        }
                        className="w-24 px-2.5 py-1 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 font-mono text-xs focus:outline-none focus:border-purple-500"
                      />
                    </div>

                    <div>
                      <input
                        type="number"
                        min={5}
                        value={p.warningThresholdMinutes}
                        onChange={(e) =>
                          handleUpdatePolicy(p.priority, "warningThresholdMinutes", parseInt(e.target.value) || 0)
                        }
                        className="w-24 px-2.5 py-1 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-200 font-mono text-xs focus:outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end space-x-2 pt-3 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-zinc-400 hover:text-white text-xs font-semibold"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || loading}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Policies"}
          </button>
        </div>
      </div>
    </div>
  );
}
