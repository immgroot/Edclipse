"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  RotateCcw,
  RefreshCw,
  ArrowLeft,
  AlertTriangle,
  User,
  Clock,
  Shield,
  Laptop,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface ReviewUser {
  id: string;
  name: string | null;
  email: string | null;
  status: string;
  trialStatus: string;
  trialUsed: boolean;
  trialCourseId: string | null;
  trialAbuseScore: number;
  trialAbuseFlags: string | null;
  pricingRegion: string;
  createdAt: string;
  sessions: Array<{
    ipAddress: string | null;
    browserFamily: string | null;
    osFamily: string | null;
    countryName: string | null;
    lastSeenAt: string;
  }>;
  trustedDevices: Array<{
    deviceLabel: string | null;
    browser: string | null;
    operatingSystem: string | null;
    lastUsedAt: string;
  }>;
}

export default function AdminTrialReviewsPage() {
  const { can, hasCapability } = useAdminPermissions();
  const canApprove = hasCapability("security.trials.approve");
  const canSuspend = hasCapability("security.trials.suspend");
  const canViewSignals = hasCapability("security.trials.signals.view");
  const { success, error } = useToast();

  const [users, setUsers] = useState<ReviewUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadQueue = async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/trial-reviews");
      if (!res.ok) throw new Error("Failed to load queue");
      const data = await res.json();
      setUsers(data.users || []);
    } catch (err: any) {
      error(err.message || "Failed to load trial review queue");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadQueue();
  }, []);

  const handleDecision = async (userId: string, action: "APPROVE" | "BLOCK" | "RESET") => {
    try {
      setProcessingId(userId);
      const res = await fetch("/api/admin/trial-reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, action }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to process decision");

      success(data.message || "Decision applied successfully!");
      await loadQueue();
    } catch (err: any) {
      error(err.message || "Failed to submit decision");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href="/admin/users"
              className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Users</span>
            </Link>
            <span className="text-zinc-600">/</span>
            <span className="text-xs text-amber-400 font-mono">Security Queue</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-amber-400" />
            <span>Trial Abuse Review Queue</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1 max-w-2xl leading-relaxed">
            Review accounts flagged by privacy-conscious device token reuse, session fingerprint clustering, or serial trial creation.
          </p>
        </div>

        <button
          onClick={loadQueue}
          disabled={isLoading}
          className="p-2.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 rounded-xl border border-zinc-800 transition-colors cursor-pointer self-start sm:self-auto"
          title="Refresh Queue"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Review Cards */}
      {isLoading ? (
        <div className="p-16 text-center text-zinc-500 text-xs bg-zinc-900/30 rounded-2xl border border-zinc-800 animate-pulse">
          <Shield className="w-8 h-8 mx-auto text-zinc-600 animate-spin mb-2" />
          <p>Loading security review queue...</p>
        </div>
      ) : users.length === 0 ? (
        <div className="p-16 rounded-2xl bg-zinc-900/40 border border-zinc-800 text-center space-y-3">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
          <h3 className="text-base font-semibold text-zinc-200">Review Queue is Clear</h3>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            No pending trial security flags. Accounts are evaluated automatically with fail-safe risk scoring.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {users.map((u) => {
            let flagsList: string[] = [];
            try {
              if (u.trialAbuseFlags) flagsList = JSON.parse(u.trialAbuseFlags);
            } catch {
              flagsList = [];
            }

            const isPendingReview = u.trialStatus === "REVIEW_REQUIRED";

            return (
              <div
                key={u.id}
                className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700/80 transition-all flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 shadow-xl"
              >
                {/* User & Risk Info */}
                <div className="space-y-3 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-zinc-100">{u.name || "Student"}</span>
                    <span className="text-xs font-mono text-zinc-400">({u.email})</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700">
                      Region: {u.pricingRegion}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                        u.trialAbuseScore >= 70
                          ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                          : u.trialAbuseScore >= 40
                          ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                          : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      }`}
                    >
                      Risk Score: {u.trialAbuseScore}/100
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                        isPendingReview
                          ? "bg-amber-500/10 text-amber-300 border-amber-500/40"
                          : u.trialStatus === "ADMIN_BLOCKED"
                          ? "bg-rose-500/10 text-rose-300 border-rose-500/40"
                          : "bg-zinc-800 text-zinc-400 border-zinc-700"
                      }`}
                    >
                      Status: {u.trialStatus}
                    </span>
                  </div>

                  {/* Detected Signals */}
                  {flagsList.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="text-[10px] uppercase font-mono text-zinc-500 mr-1 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-400" />
                        Signals:
                      </span>
                      {flagsList.map((f, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-zinc-950 text-amber-300 border border-amber-500/20 text-[10px] font-mono"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Recent Session & Device Metadata */}
                  <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-3 pt-1">
                    {u.sessions.length > 0 && (
                      <span className="font-mono text-zinc-500">
                        {canViewSignals ? (
                          <>
                            IP: {u.sessions[0].ipAddress || "Unknown"} (
                            {u.sessions[0].countryName || "Unknown"}) • Browser:{" "}
                            {u.sessions[0].browserFamily || "Unknown"} on{" "}
                            {u.sessions[0].osFamily || "Unknown"}
                          </>
                        ) : (
                          <span className="italic text-zinc-600">[Device signals redacted]</span>
                        )}
                      </span>
                    )}
                    <span>•</span>
                    <span className="text-zinc-500">
                      Joined {new Date(u.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* 1-Click Action Buttons */}
                {(canApprove || canSuspend) && (
                  <div className="flex items-center gap-2 shrink-0 w-full lg:w-auto justify-end border-t lg:border-t-0 border-zinc-800 pt-3 lg:pt-0">
                    {canApprove && (
                      <button
                        onClick={() => handleDecision(u.id, "APPROVE")}
                        disabled={processingId === u.id}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve Trial</span>
                      </button>
                    )}

                    {canSuspend && (
                      <button
                        onClick={() => handleDecision(u.id, "BLOCK")}
                        disabled={processingId === u.id}
                        className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-rose-600/20 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Block Trial</span>
                      </button>
                    )}

                    {canSuspend && (
                      <button
                        onClick={() => handleDecision(u.id, "RESET")}
                        disabled={processingId === u.id}
                        className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-medium flex items-center gap-1 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
                        title="Reset user trial state to fresh eligible"
                      >
                        <RotateCcw className="w-3 h-3 text-zinc-400" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
