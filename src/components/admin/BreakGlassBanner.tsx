"use client";

import React, { useState, useEffect } from "react";
import { Flame, AlertTriangle, Clock, X, ShieldAlert, CheckCircle2 } from "lucide-react";

interface BreakGlassSession {
  id: string;
  scope: string;
  justification: string;
  expiresAt: string;
  createdAt: string;
}

interface BreakGlassBannerProps {
  onSessionChanged?: () => void;
}

export function BreakGlassBanner({ onSessionChanged }: BreakGlassBannerProps) {
  const [activeSession, setActiveSession] = useState<BreakGlassSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [ending, setEnding] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [scope, setScope] = useState("SECURITY_INCIDENT");
  const [justification, setJustification] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [triggerError, setTriggerError] = useState<string | null>(null);
  const [isSubmittingTrigger, setIsSubmittingTrigger] = useState(false);

  const fetchActiveSession = async () => {
    try {
      const res = await fetch("/api/admin/staff/break-glass");
      const data = await res.json();
      if (data.success && data.activeSessions && data.activeSessions.length > 0) {
        setActiveSession(data.activeSessions[0]);
      } else {
        setActiveSession(null);
      }
    } catch {
      setActiveSession(null);
    }
  };

  useEffect(() => {
    fetchActiveSession();
    const interval = setInterval(fetchActiveSession, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, []);

  const handleEndSession = async () => {
    if (!activeSession) return;
    setEnding(true);
    try {
      const res = await fetch(`/api/admin/staff/break-glass?sessionId=${activeSession.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success) {
        setActiveSession(null);
        if (onSessionChanged) onSessionChanged();
      } else {
        alert(data.error || "Failed to end emergency session");
      }
    } catch (err: any) {
      alert(err.message || "Failed to end emergency session");
    } finally {
      setEnding(false);
    }
  };

  const handleTriggerBreakGlass = async () => {
    if (!justification.trim()) {
      setTriggerError("Business justification is strictly required for emergency elevation.");
      return;
    }
    setIsSubmittingTrigger(true);
    setTriggerError(null);
    try {
      const res = await fetch("/api/admin/staff/break-glass", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          justification: justification.trim(),
          durationMinutes,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Emergency elevation failed");
      setModalOpen(false);
      setJustification("");
      fetchActiveSession();
      if (onSessionChanged) onSessionChanged();
    } catch (err: any) {
      setTriggerError(err.message);
    } finally {
      setIsSubmittingTrigger(false);
    }
  };

  // If no active session and modal closed, render trigger button or nothing
  if (!activeSession && !modalOpen) return null;

  return (
    <>
      {/* Active Session Warning Banner */}
      {activeSession && (
        <div className="bg-red-950/80 border-b border-red-500/50 text-red-200 px-6 py-2.5 flex items-center justify-between shadow-lg">
          <div className="flex items-center space-x-3 text-xs">
            <span className="p-1.5 rounded-lg bg-red-600/30 text-red-400 animate-pulse border border-red-500/40">
              <Flame className="w-4 h-4" />
            </span>
            <div>
              <span className="font-bold uppercase tracking-wider text-red-100">
                🚨 EMERGENCY ACCESS ACTIVE (Break-Glass Elevation)
              </span>
              <span className="mx-2 text-red-400/60">|</span>
              <span className="font-mono text-red-300">Scope: {activeSession.scope}</span>
              <span className="mx-2 text-red-400/60">|</span>
              <span className="text-red-300 italic truncate max-w-sm inline-block align-bottom">
                "{activeSession.justification}"
              </span>
              <span className="mx-2 text-red-400/60">|</span>
              <span className="font-mono text-zinc-200">
                Expires: {new Date(activeSession.expiresAt).toLocaleTimeString()}
              </span>
            </div>
          </div>

          <button
            onClick={handleEndSession}
            disabled={ending}
            className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold shadow-xs transition"
          >
            {ending ? "Ending Access..." : "End Emergency Session Now"}
          </button>
        </div>
      )}

      {/* Trigger Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg dark:bg-[#181824] bg-stone-50 border border-red-500/40 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
              <div className="flex items-center space-x-2">
                <Flame className="w-5 h-5 text-red-400" />
                <h3 className="font-bold text-white text-base">Emergency Break-Glass Access Elevation</h3>
              </div>
              <button onClick={() => setModalOpen(false)} className="text-stone-500 dark:text-stone-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-red-950/30 border border-red-900/40 rounded-xl text-red-300 text-xs flex items-start space-x-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <strong>HIGH SEVERITY AUDIT EVENT:</strong> Break-glass elevation temporarily unlocks operational
                privileges strictly bounded by your branch ceiling. Immutable audit records are generated immediately.
              </div>
            </div>

            {triggerError && (
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs">
                {triggerError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Emergency Scope</label>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-red-500"
                >
                  <option value="SECURITY_INCIDENT">SECURITY_INCIDENT (Account takeover, breach investigation)</option>
                  <option value="CRITICAL_SUPPORT">CRITICAL_SUPPORT (Outage, high-priority ticket blocking)</option>
                  <option value="BILLING_EMERGENCY">BILLING_EMERGENCY (Payment gateway malfunction, stranded transactions)</option>
                </select>
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
                  Business Justification * (Mandatory & Audited)
                </label>
                <textarea
                  rows={3}
                  placeholder="Detail the operational crisis necessitating emergency privilege elevation..."
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-red-500"
                />
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Duration (Minutes, max 240m / 4h)</label>
                <input
                  type="number"
                  min={15}
                  max={240}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(parseInt(e.target.value) || 60)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 font-mono text-xs focus:outline-none focus:border-red-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-stone-500 dark:text-stone-400 hover:text-white text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTriggerBreakGlass}
                disabled={isSubmittingTrigger}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                {isSubmittingTrigger ? "Activating..." : "Confirm & Elevate Privileges"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
