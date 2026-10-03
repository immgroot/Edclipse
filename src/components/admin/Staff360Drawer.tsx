"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Shield,
  ShieldAlert,
  User,
  Clock,
  KeyRound,
  Users,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sliders,
  Calendar,
  Layers,
  Activity,
  Laptop,
  Flame,
  ArrowRight,
} from "lucide-react";

interface Staff360DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  staffId: string | null;
  currentUserId: string | null;
  isSuperAdmin: boolean;
  onRefreshParent?: () => void;
}

export function Staff360Drawer({
  isOpen,
  onClose,
  staffId,
  currentUserId,
  isSuperAdmin,
  onRefreshParent,
}: Staff360DrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<
    "overview" | "permissions" | "temporary" | "delegations" | "workload" | "sessions" | "activity"
  >("overview");
  const [extendingGrantId, setExtendingGrantId] = useState<string | null>(null);
  const [togglingEligibility, setTogglingEligibility] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const fetchStaff360 = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/staff?staffId=${encodeURIComponent(id)}`);
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.error || "Failed to load staff 360 profile");
      }
      setData(result.staff360);
    } catch (err: any) {
      setError(err.message || "Failed to load profile");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && staffId) {
      fetchStaff360(staffId);
    } else {
      setData(null);
      setError(null);
    }
  }, [isOpen, staffId]);

  if (!isOpen) return null;

  const handleExtendGrant = async (grantId: string) => {
    setExtendingGrantId(grantId);
    setActionSuccess(null);
    try {
      const res = await fetch("/api/admin/staff/temporary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grantId,
          extendHours: 24,
          reason: "Supervisory 24h extension granted via Staff 360",
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to extend temporary permission");
      setActionSuccess("Temporary permission extended by 24 hours (capped at 72h max).");
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setExtendingGrantId(null);
    }
  };

  const handleToggleBreakGlassEligibility = async () => {
    if (!data) return;
    setTogglingEligibility(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_BREAK_GLASS_ELIGIBILITY",
          staffId: data.id,
          eligible: !data.isBreakGlassEligible,
          reason: `Super Admin toggled Break-Glass eligibility to ${!data.isBreakGlassEligible}`,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to update eligibility");
      if (staffId) fetchStaff360(staffId);
      if (onRefreshParent) onRefreshParent();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setTogglingEligibility(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
      <div className="w-full max-w-2xl bg-zinc-950 border-l border-zinc-800 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="p-5 border-b border-zinc-800/80 bg-zinc-900/50 flex items-start justify-between">
          <div className="flex items-center space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center font-bold text-purple-300 text-lg flex-shrink-0">
              {(data?.name || data?.email || "?").charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white">{data?.name || "Unnamed Staff Member"}</h2>
                {data?.isBreakGlassEligible && (
                  <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/30 text-[10px] font-mono flex items-center gap-1">
                    <Flame className="w-3 h-3 text-red-400" />
                    Break-Glass Eligible
                  </span>
                )}
                {data?.role === "SUPER_ADMIN" && (
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-mono">
                    OWNER
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-400 font-mono mt-0.5">{data?.email}</div>
              <div className="flex items-center gap-2 mt-2">
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[11px] font-semibold border border-zinc-700/60">
                  {data?.staffBranch?.name || "No Branch"}
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-950/60 text-purple-300 text-[11px] font-medium border border-purple-800/40">
                  {data?.staffRole?.name || data?.role}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                    data?.staffStatus === "ACTIVE"
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                      : "bg-red-500/10 text-red-400 border border-red-500/20"
                  }`}
                >
                  {data?.staffStatus || "ACTIVE"}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action success message */}
        {actionSuccess && (
          <div className="mx-5 mt-4 p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center space-x-1 border-b border-zinc-800 px-5 pt-3 overflow-x-auto text-xs scrollbar-none">
          {[
            { id: "overview", label: "Overview & Org", icon: User },
            { id: "permissions", label: "Effective Permissions", icon: Shield },
            { id: "temporary", label: "Temporary Grants", icon: Clock, count: data?.temporaryGrants?.length },
            { id: "delegations", label: "Delegations", icon: Layers },
            { id: "workload", label: "Workload", icon: Activity, count: data?.activeTicketsCount },
            { id: "sessions", label: "Sessions & Security", icon: Laptop },
            { id: "activity", label: "Activity Log", icon: Calendar },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center space-x-1.5 px-3 py-2 border-b-2 font-medium whitespace-nowrap transition ${
                  isActive
                    ? "border-purple-500 text-purple-300 font-semibold"
                    : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? "text-purple-400" : "text-zinc-500"}`} />
                <span>{tab.label}</span>
                {typeof tab.count === "number" && tab.count > 0 && (
                  <span className="text-[10px] px-1 rounded-full bg-purple-500/20 text-purple-300 font-mono">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading && (
            <div className="flex flex-col items-center justify-center py-20 text-zinc-500 space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-purple-400" />
              <p className="text-xs">Loading complete Staff 360° profile...</p>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
              {error}
            </div>
          )}

          {!loading && data && (
            <>
              {/* TAB: OVERVIEW & ORG */}
              {activeTab === "overview" && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800">
                      <span className="text-zinc-500 block mb-1">Branch</span>
                      <span className="font-semibold text-white">{data.staffBranch?.name || "None"}</span>
                      <div className="text-[10px] text-zinc-400 font-mono mt-0.5">{data.staffBranch?.code}</div>
                    </div>
                    <div className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800">
                      <span className="text-zinc-500 block mb-1">Supervisor / Hierarchy</span>
                      <span className="font-semibold text-white">
                        {data.staffRole?.parentRole?.name || "Direct Branch Administrator"}
                      </span>
                      <div className="text-[10px] text-zinc-400 font-mono mt-0.5">
                        Tier Level: {data.staffRole?.hierarchyLevel ?? "N/A"}
                      </div>
                    </div>
                  </div>

                  {/* Operational Teams */}
                  <div className="p-4 bg-zinc-900/60 rounded-xl border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-purple-400" /> Operational Teams
                      </span>
                      <span className="text-[10px] text-zinc-500 font-mono">Routing Only (Zero Security Perms)</span>
                    </div>
                    {data.teams && data.teams.length > 0 ? (
                      <div className="space-y-2">
                        {data.teams.map((tm: any) => (
                          <div
                            key={tm.id}
                            className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-950/60 border border-zinc-800/80"
                          >
                            <div>
                              <div className="font-semibold text-zinc-200">{tm.name}</div>
                              <div className="text-[10px] text-zinc-500 font-mono">{tm.code}</div>
                            </div>
                            {tm.isPrimary ? (
                              <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-mono">
                                PRIMARY TEAM
                              </span>
                            ) : (
                              <span className="text-[10px] text-zinc-500">Secondary Member</span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-zinc-500 italic">No operational team assignments.</p>
                    )}
                  </div>

                  {/* Break Glass Controls */}
                  {isSuperAdmin && data.role !== "SUPER_ADMIN" && (
                    <div className="p-4 bg-red-950/20 rounded-xl border border-red-900/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-red-300 flex items-center gap-1.5">
                            <Flame className="w-4 h-4 text-red-400" /> Emergency Break-Glass Privilege
                          </span>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Permits temporary emergency elevation during critical platform incidents.
                          </p>
                        </div>
                        <button
                          onClick={handleToggleBreakGlassEligibility}
                          disabled={togglingEligibility}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                            data.isBreakGlassEligible
                              ? "bg-red-900/40 text-red-200 border border-red-700/50 hover:bg-red-900/60"
                              : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                          }`}
                        >
                          {togglingEligibility
                            ? "Updating..."
                            : data.isBreakGlassEligible
                            ? "Revoke Eligibility"
                            : "Grant Eligibility"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Account Metadata */}
                  <div className="p-3 bg-zinc-900/40 rounded-xl border border-zinc-800/80 text-[11px] text-zinc-400 grid grid-cols-2 gap-2 font-mono">
                    <div>Created: {new Date(data.createdAt).toLocaleDateString()}</div>
                    <div>Last Login: {data.lastLoginAt ? new Date(data.lastLoginAt).toLocaleString() : "Never"}</div>
                    <div>MFA Enabled: {data.mfaEnabled ? "Yes" : "No"}</div>
                    <div>Status: {data.staffStatus}</div>
                  </div>
                </div>
              )}

              {/* TAB: EFFECTIVE PERMISSIONS */}
              {activeTab === "permissions" && (
                <div className="space-y-3">
                  <div className="p-3 bg-zinc-900/40 rounded-xl border border-zinc-800 text-xs text-zinc-400 flex items-center justify-between">
                    <span>
                      Evaluated using canonical 8-step pipeline (Owner &rarr; Branch Ceiling &rarr; Role Default &rarr; Overrides &rarr; Temp/Delegation)
                    </span>
                    <span className="font-mono text-purple-300 font-bold">
                      {data.overrides?.length || 0} Override(s)
                    </span>
                  </div>

                  <div className="divide-y divide-zinc-800/60 border border-zinc-800/80 rounded-xl bg-zinc-900/40 overflow-hidden text-xs">
                    {data.overrides && data.overrides.length > 0 ? (
                      data.overrides.map((ov: any) => (
                        <div key={ov.id} className="p-3 flex items-center justify-between">
                          <div>
                            <div className="font-mono font-semibold text-zinc-200">{ov.permission}</div>
                            {ov.reason && <div className="text-[11px] text-zinc-500 mt-0.5">{ov.reason}</div>}
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                              ov.effect === "ALLOW"
                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                : "bg-red-500/10 text-red-400 border border-red-500/20"
                            }`}
                          >
                            OVERRIDE: {ov.effect}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="p-4 text-zinc-500 text-center italic">
                        No individual permission overrides. Governed purely by Role Defaults and Branch Ceiling.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: TEMPORARY GRANTS */}
              {activeTab === "temporary" && (
                <div className="space-y-3 text-xs">
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 text-amber-300 rounded-xl">
                    Temporary authorizations automatically expire. Supervisors can extend active grants by up to 24 hours (capped at 72 hours maximum cumulative lifespan).
                  </div>

                  {data.temporaryGrants && data.temporaryGrants.length > 0 ? (
                    <div className="space-y-2">
                      {data.temporaryGrants.map((tg: any) => {
                        const isExpired = new Date(tg.expiresAt) <= new Date();
                        return (
                          <div
                            key={tg.id}
                            className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800 flex items-center justify-between"
                          >
                            <div>
                              <div className="font-mono font-semibold text-purple-300">{tg.permission}</div>
                              <div className="text-zinc-400 text-[11px] mt-0.5">{tg.reason}</div>
                              <div className="text-[10px] text-zinc-500 font-mono mt-1">
                                Expires: {new Date(tg.expiresAt).toLocaleString()}
                                {isExpired && " (EXPIRED)"}
                              </div>
                            </div>
                            {!isExpired && (
                              <button
                                onClick={() => handleExtendGrant(tg.id)}
                                disabled={extendingGrantId === tg.id}
                                className="px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-semibold transition"
                              >
                                {extendingGrantId === tg.id ? "Extending..." : "+ Extend (+24h)"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-8 text-center text-zinc-500 italic bg-zinc-900/30 rounded-xl border border-zinc-800/80">
                      No active or historical temporary grants.
                    </div>
                  )}
                </div>
              )}

              {/* TAB: DELEGATIONS */}
              {activeTab === "delegations" && (
                <div className="space-y-4 text-xs">
                  <div>
                    <h4 className="font-semibold text-zinc-300 mb-2">Delegations Granted to Others</h4>
                    {data.delegationsSent && data.delegationsSent.length > 0 ? (
                      <div className="space-y-2">
                        {data.delegationsSent.map((d: any) => (
                          <div key={d.id} className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-white">To: {d.delegatee?.name || d.delegatee?.email}</span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                Expires: {new Date(d.expiresAt).toLocaleString()}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 mt-1">{d.reason}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-zinc-500 italic">Has not delegated authority to any colleagues.</p>
                    )}
                  </div>

                  <div>
                    <h4 className="font-semibold text-zinc-300 mb-2">Delegations Received</h4>
                    {data.delegationsReceived && data.delegationsReceived.length > 0 ? (
                      <div className="space-y-2">
                        {data.delegationsReceived.map((d: any) => (
                          <div key={d.id} className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-white">From: {d.delegator?.name || d.delegator?.email}</span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                Expires: {new Date(d.expiresAt).toLocaleString()}
                              </span>
                            </div>
                            <div className="text-[11px] text-zinc-400 mt-1">{d.reason}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-zinc-500 italic">No delegations received from colleagues.</p>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: WORKLOAD */}
              {activeTab === "workload" && (
                <div className="space-y-3 text-xs">
                  <div className="p-4 bg-zinc-900/60 rounded-xl border border-zinc-800 flex items-center justify-between">
                    <div>
                      <div className="text-zinc-400 text-xs">Assigned Support Tickets</div>
                      <div className="text-2xl font-bold font-mono text-white mt-1">
                        {data.activeTicketsCount || 0}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-zinc-500 block text-[10px]">Maximum Capacity</span>
                      <span className="text-xs font-mono text-zinc-300">10 concurrent tickets</span>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: SESSIONS & SECURITY */}
              {activeTab === "sessions" && (
                <div className="space-y-3 text-xs">
                  <div className="text-zinc-400 text-[11px]">
                    Active login sessions with field-level privacy masking.
                  </div>
                  {data.sessions && data.sessions.length > 0 ? (
                    <div className="space-y-2">
                      {data.sessions.map((s: any) => (
                        <div
                          key={s.id}
                          className="p-3 bg-zinc-900/60 rounded-xl border border-zinc-800 flex items-center justify-between"
                        >
                          <div>
                            <div className="font-semibold text-zinc-200">
                              {s.browserFamily || "Browser"} on {s.osFamily || "OS"}
                            </div>
                            <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                              IP: {s.ipAddress}
                            </div>
                          </div>
                          <div className="text-right text-[10px] text-zinc-500 font-mono">
                            Last seen: {new Date(s.lastSeenAt).toLocaleString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-zinc-500 italic">No active sessions found.</div>
                  )}
                </div>
              )}

              {/* TAB: ACTIVITY LOG */}
              {activeTab === "activity" && (
                <div className="space-y-3 text-xs">
                  <div className="text-zinc-400 text-[11px]">
                    Authoritative chronological audit timeline from AuditLog:
                  </div>
                  {data.timeline && data.timeline.length > 0 ? (
                    <div className="space-y-2 divide-y divide-zinc-800/60">
                      {data.timeline.map((item: any) => (
                        <div key={item.id} className="pt-2 flex items-start justify-between gap-3">
                          <div>
                            <span className="px-1.5 py-0.5 rounded bg-purple-950/60 text-purple-300 font-mono text-[10px] border border-purple-800/40">
                              {item.action}
                            </span>
                            {item.metadata && (
                              <div className="text-zinc-400 text-[11px] mt-1 font-mono break-all">
                                {typeof item.metadata === "string"
                                  ? item.metadata
                                  : JSON.stringify(item.metadata)}
                              </div>
                            )}
                          </div>
                          <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                            {new Date(item.timestamp).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-zinc-500 italic">No recent activity recorded.</div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
