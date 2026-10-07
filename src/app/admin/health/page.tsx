"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
  Database,
  Video,
  Mail,
  Coins,
  ArrowRight,
  ShieldCheck,
  Layers,
  Wrench,
  Clock,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface HealthData {
  success: boolean;
  timestamp: string;
  latencyMs: number | null;
  status: "HEALTHY" | "WARNING" | "CRITICAL";
  issues: string[];
  services: {
    database: {
      status: string;
      latencyMs: number | null;
      label: string;
    };
    bunnyStream: {
      status: string;
      configuredKey: boolean;
      configuredLibrary: boolean;
      label: string;
    };
    email: {
      status: string;
      label: string;
    };
    regionalEngine: {
      status: string;
      label: string;
    };
  };
  diagnostics: {
    emptyPublishedCourses: Array<{ id: string; title: string; slug: string }>;
    corruptedWallets: Array<{
      id: string;
      email: string | null;
      balanceMinor: number;
      currency: string | null;
      region: string | null;
    }>;
    unmappedTiers: Array<{
      id: string;
      name: string;
      slug: string;
      accessMode: string;
    }>;
    stalePaymentsCount: number;
    expiredSessionsCount: number;
  };
}

export default function PlatformHealthPage() {
  const { success, error } = useToast();
  const { hasCapability } = useAdminPermissions();
  const canRunDiagnostics = hasCapability("system.health.diagnostics.run");
  const canViewAccessMatrix = hasCapability("commerce.matrix.view") || hasCapability("commerce.matrix.enter");
  const [data, setData] = useState<HealthData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRemediating, setIsRemediating] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    action: string;
    title: string;
    description: string;
    confirmButtonText: string;
  } | null>(null);

  const loadHealthData = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/health");
      if (res.ok) {
        const json = await res.json();
        setData(json);
      } else {
        error("Failed to load platform diagnostics.");
      }
    } catch {
      error("Network error executing platform health checks.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHealthData();
  }, []);

  const handleRemediate = async (action: string) => {
    setIsRemediating(action);
    try {
      const res = await fetch("/api/admin/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await res.json();
      if (res.ok && result.success) {
        success(result.message || "Remediation applied successfully.");
        await loadHealthData();
      } else {
        error(result.error || "Failed to execute remediation.");
      }
    } catch {
      error("Remediation request failed.");
    } finally {
      setIsRemediating(null);
    }
  };

  const onConfirmRemediate = async () => {
    if (!confirmModal) return;
    const action = confirmModal.action;
    setConfirmModal(null);
    await handleRemediate(action);
  };

  return (
    <div className="space-y-8 pb-12 max-w-6xl animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-400">
            <Activity className="w-3.5 h-3.5" />
            <span>System Operations & Telemetry</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mt-1">
            Platform Configuration Health Center
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            End-to-end infrastructural connectivity, database invariant diagnostics, and safe 1-click self-healing tools.
          </p>
        </div>

        <button
          type="button"
          onClick={loadHealthData}
          disabled={isLoading}
          className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 transition-colors flex items-center gap-2 cursor-pointer shadow-md self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>{isLoading ? "Running Diagnostics..." : "Run Diagnostic Now"}</span>
        </button>
      </div>

      {isLoading && !data ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-28 rounded-2xl bg-zinc-900 border border-zinc-800" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 rounded-2xl bg-zinc-900/60 border border-zinc-800" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-zinc-900/40 border border-zinc-800" />
        </div>
      ) : data ? (
        <div className="space-y-8">
          {/* 1. Overall Platform Health Banner */}
          <div
            className={`p-6 rounded-3xl border transition-all ${
              data.status === "HEALTHY"
                ? "bg-emerald-950/20 border-emerald-500/40 shadow-xl shadow-emerald-950/20"
                : data.status === "WARNING"
                ? "bg-amber-950/20 border-amber-500/40 shadow-xl shadow-amber-950/20"
                : "bg-rose-950/30 border-rose-500/50 shadow-xl shadow-rose-950/30"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div
                  className={`p-3 rounded-2xl shrink-0 ${
                    data.status === "HEALTHY"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : data.status === "WARNING"
                      ? "bg-amber-500/20 text-amber-400"
                      : "bg-rose-500/20 text-rose-400"
                  }`}
                >
                  {data.status === "HEALTHY" ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : data.status === "WARNING" ? (
                    <AlertTriangle className="w-6 h-6" />
                  ) : (
                    <ShieldAlert className="w-6 h-6" />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold text-zinc-100">
                      {data.status === "HEALTHY"
                        ? "All Core Systems Operational & Invariants Met"
                        : data.status === "WARNING"
                        ? "Platform Attention Recommended: Configuration Alerts"
                        : "Critical System Alert: Core Service Degraded"}
                    </h2>
                    {hasCapability("system.health.telemetry.view") && data.latencyMs !== null && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900/80 border border-zinc-800 text-zinc-400">
                        {data.latencyMs}ms check
                      </span>
                    )}
                  </div>

                  {data.issues.length === 0 ? (
                    <p className="text-xs text-zinc-300 mt-1">
                      PostgreSQL connection healthy, video CDN streaming validated, regional commerce active, and no corrupted data states detected.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-1 text-xs text-zinc-300">
                      {data.issues.map((issue, idx) => (
                        <li key={idx} className="flex items-center gap-1.5 text-amber-300">
                          <span>•</span>
                          <span>{issue}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="text-[11px] font-mono text-zinc-500 block">
                  Last Diagnostic Run
                </span>
                <span className="text-xs font-mono text-zinc-300 block mt-0.5">
                  {new Date(data.timestamp).toLocaleTimeString()}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Core Services & Connectivity Grid */}
          <div className="space-y-3">
            <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400 font-bold">
              Infrastructure & Services Telemetry
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* PostgreSQL Database */}
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300">Database</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400">
                    <Database className="w-4 h-4" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        data.services.database.status === "OPERATIONAL"
                          ? "bg-emerald-400 shadow-sm shadow-emerald-400/50"
                          : "bg-rose-400 shadow-sm shadow-rose-400/50"
                      }`}
                    />
                    <span className="text-sm font-bold text-zinc-100 font-mono">
                      {data.services.database.status}
                    </span>
                  </div>
                  {hasCapability("system.health.telemetry.view") && data.services.database.latencyMs !== null && (
                    <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                      Latency: {data.services.database.latencyMs}ms
                    </span>
                  )}
                </div>
              </div>

              {/* Bunny Stream CDN */}
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300">Video CDN</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400">
                    <Video className="w-4 h-4" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        data.services.bunnyStream.status === "OPERATIONAL"
                          ? "bg-emerald-400 shadow-sm shadow-emerald-400/50"
                          : "bg-amber-400 shadow-sm shadow-amber-400/50"
                      }`}
                    />
                    <span className="text-sm font-bold text-zinc-100 font-mono">
                      {data.services.bunnyStream.status}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                    Exclusive Player: Bunny Stream
                  </span>
                </div>
              </div>

              {/* Transactional Email */}
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300">Email Delivery</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400">
                    <Mail className="w-4 h-4" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        data.services.email.status === "OPERATIONAL"
                          ? "bg-emerald-400 shadow-sm shadow-emerald-400/50"
                          : "bg-zinc-500"
                      }`}
                    />
                    <span className="text-sm font-bold text-zinc-100 font-mono">
                      {data.services.email.status}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                    Provider: Resend API
                  </span>
                </div>
              </div>

              {/* Regional Pricing Engine */}
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300">Pricing Engine</span>
                  <div className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400">
                    <Coins className="w-4 h-4" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                    <span className="text-sm font-bold text-zinc-100 font-mono">
                      {data.services.regionalEngine.status}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500 font-mono mt-0.5 block">
                    PKR / INR / USD Isolated Ledgers
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Data Integrity & Self-Healing Remediation Actions */}
          <div className="p-6 rounded-3xl bg-zinc-900/60 border border-zinc-800 space-y-5">
            <div>
              <h2 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-violet-400" />
                <span>Data Invariant Diagnostics & 1-Click Self-Healing</span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Detect anomalous database states and safely remediate them without manual SQL scripts.
              </p>
            </div>

            <div className="space-y-3.5 pt-1">
              {/* Remediation Item 1: Zero-Lecture Published Courses */}
              <div className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-200">
                      Published Courses with 0 Lectures
                    </span>
                    {data.diagnostics.emptyPublishedCourses.length > 0 ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-950/80 text-amber-300 border border-amber-800/50">
                        {data.diagnostics.emptyPublishedCourses.length} Detected
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/50">
                        0 Issues (Clean)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-xl">
                    Prevents students from purchasing or enrolling in published courses that have no curriculum video content.
                  </p>
                </div>

                {data.diagnostics.emptyPublishedCourses.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(isRemediating) || !canRunDiagnostics}
                    title={canRunDiagnostics ? "Revert empty courses to Draft" : "Diagnostics & self-healing remediation restricted (system.health.diagnostics.run required)"}
                    onClick={() =>
                      setConfirmModal({
                        action: "UNPUBLISH_EMPTY_COURSES",
                        title: "Confirm Unpublishing Empty Courses",
                        description: `You are about to revert ${data.diagnostics.emptyPublishedCourses.length} course(s) with 0 lectures from PUBLISHED back to DRAFT. This prevents students from enrolling in empty courses.`,
                        confirmButtonText: `Revert ${data.diagnostics.emptyPublishedCourses.length} Course(s) to Draft`,
                      })
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold text-amber-300 bg-amber-950/60 border border-amber-800/50 transition-colors flex items-center gap-1.5 shrink-0 ${
                      canRunDiagnostics && !isRemediating ? "hover:bg-amber-900/60 cursor-pointer" : "opacity-50 cursor-not-allowed"
                    }`}
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>
                      {isRemediating === "UNPUBLISH_EMPTY_COURSES"
                        ? "Converting..."
                        : "Revert to Draft"}
                    </span>
                  </button>
                )}
              </div>

              {/* Remediation Item 2: Missing Wallet Currencies */}
              <div className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-200">
                      Standardize User Wallet Currencies
                    </span>
                    {data.diagnostics.corruptedWallets.length > 0 ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-950/80 text-amber-300 border border-amber-800/50">
                        {data.diagnostics.corruptedWallets.length} Unset
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/50">
                        All Standardized
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-xl">
                    Populates missing wallet currency values based on each user's regional profile (PK → PKR, IN → INR, Global → USD).
                  </p>
                </div>

                {data.diagnostics.corruptedWallets.length > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(isRemediating) || !canRunDiagnostics}
                    title={canRunDiagnostics ? "Standardize User Wallet Currencies" : "Diagnostics & self-healing remediation restricted (system.health.diagnostics.run required)"}
                    onClick={() =>
                      setConfirmModal({
                        action: "NORMALIZE_WALLET_CURRENCIES",
                        title: "Confirm Wallet Currency Normalization",
                        description: `You are about to standardize unset wallet currencies for user accounts according to their regional profile. Wallets with non-zero balances are safely protected and will be flagged for manual review.`,
                        confirmButtonText: "Normalize Currencies",
                      })
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold text-emerald-300 bg-emerald-950/60 border border-emerald-800/50 transition-colors flex items-center gap-1.5 shrink-0 ${
                      canRunDiagnostics && !isRemediating ? "hover:bg-emerald-900/60 cursor-pointer" : "opacity-50 cursor-not-allowed"
                    }`}
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>
                      {isRemediating === "NORMALIZE_WALLET_CURRENCIES"
                        ? "Normalizing..."
                        : "Normalize Currencies"}
                    </span>
                  </button>
                )}
              </div>

              {/* Remediation Item 3: Stale Expired Sessions */}
              <div className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-200">
                      Purge Expired User Sessions
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800">
                      {data.diagnostics.expiredSessionsCount} Expired Record{data.diagnostics.expiredSessionsCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 max-w-xl">
                    Cleans database tables of expired authentication session tokens to maintain minimal table size and high index velocity.
                  </p>
                </div>

                {data.diagnostics.expiredSessionsCount > 0 && (
                  <button
                    type="button"
                    disabled={Boolean(isRemediating) || !canRunDiagnostics}
                    title={canRunDiagnostics ? "Purge Expired User Sessions" : "Diagnostics & self-healing remediation restricted (system.health.diagnostics.run required)"}
                    onClick={() =>
                      setConfirmModal({
                        action: "CLEAR_STALE_SESSIONS",
                        title: "Confirm Purging Expired Sessions",
                        description: `You are about to delete ${data.diagnostics.expiredSessionsCount} expired user session token(s) from the database. Active sessions are not affected.`,
                        confirmButtonText: `Purge ${data.diagnostics.expiredSessionsCount} Expired Sessions`,
                      })
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-300 bg-zinc-850 border border-zinc-700/80 transition-colors flex items-center gap-1.5 shrink-0 ${
                      canRunDiagnostics && !isRemediating ? "hover:bg-zinc-800 cursor-pointer" : "opacity-50 cursor-not-allowed"
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>
                      {isRemediating === "CLEAR_STALE_SESSIONS" ? "Purging..." : "Purge Stale Sessions"}
                    </span>
                  </button>
                )}
              </div>

              {/* Remediation Item 4: Membership Tier Access Mapping */}
              <div className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-200">
                      Membership Tier Course Access Mapping
                    </span>
                    {data.diagnostics.unmappedTiers.length > 0 ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-950/80 text-amber-300 border border-amber-800/50">
                        {data.diagnostics.unmappedTiers.length} Unmapped
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-950/80 text-emerald-400 border border-emerald-800/50">
                        All Tiers Validated
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-xl">
                    Confirms that all active membership tiers either include all courses or have explicit course allowance rules assigned in the Access Matrix.
                  </p>
                </div>

                {canViewAccessMatrix && (
                  <Link
                    href="/admin/access-matrix"
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-violet-300 bg-violet-950/60 hover:bg-violet-900/60 border border-violet-800/50 transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    <span>Open Access Matrix</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirmation Modal */}
      {confirmModal && (
        <Modal
          isOpen={Boolean(confirmModal)}
          onClose={() => setConfirmModal(null)}
          title={confirmModal.title}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 space-y-1">
              <span className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-400" />
                <span>Action Confirmation Required</span>
              </span>
              <p className="text-[11px] leading-relaxed text-amber-200/90">
                {confirmModal.description}
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-zinc-800">
              <button
                type="button"
                disabled={Boolean(isRemediating)}
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(isRemediating)}
                onClick={onConfirmRemediate}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold cursor-pointer disabled:opacity-50 shadow-md shadow-violet-950/40"
              >
                {confirmModal.confirmButtonText}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
