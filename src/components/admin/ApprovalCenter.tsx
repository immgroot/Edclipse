"use client";

import React, { useState, useEffect } from "react";
import {
  KeyRound,
  ShieldCheck,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Layers,
  User,
  Plus,
  X,
  Sliders,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

interface ApprovalCenterProps {
  currentUserId: string | null;
  isSuperAdmin: boolean;
  accessRequests: any[];
  staff: any[];
  branches: any[];
  onRefresh: () => void;
}

export function ApprovalCenter({
  currentUserId,
  isSuperAdmin,
  accessRequests,
  staff,
  branches,
  onRefresh,
}: ApprovalCenterProps) {
  const [subTab, setSubTab] = useState<"requests" | "sensitive" | "delegations">("requests");
  const [sensitiveApprovals, setSensitiveApprovals] = useState<any[]>([]);
  const [delegations, setDelegations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // New Delegation Modal State
  const [newDelegationOpen, setNewDelegationOpen] = useState(false);
  const [targetDelegateeId, setTargetDelegateeId] = useState("");
  const [delegationDurationHours, setDelegationDurationHours] = useState(24);
  const [delegationReason, setDelegationReason] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);

  const fetchSensitiveAndDelegations = async () => {
    setLoading(true);
    try {
      const [sensRes, delRes] = await Promise.all([
        fetch("/api/admin/staff/sensitive-approvals"),
        fetch("/api/admin/staff/delegations"),
      ]);
      const sensData = await sensRes.json();
      const delData = await delRes.json();
      if (sensData.success) {
        setSensitiveApprovals([...(sensData.pendingApprovals || []), ...(sensData.history || [])]);
      }
      if (delData.success) {
        setDelegations([...(delData.activeDelegations || []), ...(delData.history || [])]);
      }
    } catch (err: any) {
      console.error("Failed to load approval center auxiliary data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSensitiveAndDelegations();
  }, []);

  const handleReviewRequest = async (requestId: string, action: "APPROVE" | "REJECT") => {
    setActionLoading(requestId);
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/admin/staff/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          action,
          reviewNote: `Decision ${action} recorded by supervisor in Approval Center.`,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to review request");
      setFeedbackMsg({
        type: "success",
        text: `Permission request successfully marked ${action}.`,
      });
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    setActionLoading(requestId);
    setFeedbackMsg(null);
    try {
      const res = await fetch(`/api/admin/staff/requests?requestId=${encodeURIComponent(requestId)}`, {
        method: "DELETE",
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to cancel request");
      setFeedbackMsg({ type: "success", text: "Your pending access request was cancelled." });
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleReviewSensitive = async (approvalId: string, action: "APPROVE" | "REJECT") => {
    setActionLoading(approvalId);
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/admin/staff/sensitive-approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalId,
          action,
          notes: `Decision ${action} recorded by independent supervisory reviewer.`,
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to process sensitive approval");
      setFeedbackMsg({
        type: "success",
        text: `Sensitive action ${action === "APPROVE" ? "approved and executed atomically" : "rejected"}.`,
      });
      fetchSensitiveAndDelegations();
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleRevokeDelegation = async (delegationId: string) => {
    setActionLoading(delegationId);
    setFeedbackMsg(null);
    try {
      const res = await fetch(`/api/admin/staff/delegations?delegationId=${encodeURIComponent(delegationId)}`, {
        method: "DELETE",
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to revoke delegation");
      setFeedbackMsg({ type: "success", text: "Peer delegation revoked early." });
      fetchSensitiveAndDelegations();
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message });
    } finally {
      setActionLoading(null);
    }
  };

  const handleCreateDelegation = async () => {
    if (!targetDelegateeId || !delegationReason.trim() || selectedPermissions.length === 0) {
      setFeedbackMsg({ type: "error", text: "All delegation fields and at least one permission are required." });
      return;
    }
    setActionLoading("creating-delegation");
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/admin/staff/delegations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          delegateeId: targetDelegateeId,
          permissions: selectedPermissions,
          durationMinutes: delegationDurationHours * 60,
          reason: delegationReason.trim(),
        }),
      });
      const resJson = await res.json();
      if (!res.ok) throw new Error(resJson.error || "Failed to create delegation");
      setFeedbackMsg({ type: "success", text: "Peer delegation established successfully." });
      setNewDelegationOpen(false);
      setTargetDelegateeId("");
      setDelegationReason("");
      setSelectedPermissions([]);
      fetchSensitiveAndDelegations();
      onRefresh();
    } catch (err: any) {
      setFeedbackMsg({ type: "error", text: err.message });
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 4-Eyes Banner */}
      <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-purple-300 text-xs flex items-start space-x-3">
        <KeyRound className="w-4 h-4 text-purple-400 mt-0.5 flex-shrink-0" />
        <div>
          <span className="font-bold">Authoritative 4-Eyes Supervisory Approval Engine:</span> Staff members cannot
          approve their own temporary escalations or sensitive actions (balance adjustments, refunds, emergency triggers).
          All actions require independent review from a qualified peer or supervisor.
        </div>
      </div>

      {/* Feedback Alert */}
      {feedbackMsg && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            feedbackMsg.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
              : "bg-red-500/10 border-red-500/20 text-red-400"
          }`}
        >
          <div className="flex items-center space-x-2">
            {feedbackMsg.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            )}
            <span>{feedbackMsg.text}</span>
          </div>
          <button onClick={() => setFeedbackMsg(null)} className="text-stone-400 dark:text-stone-500 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-Tab Navigation */}
      <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-2">
        <div className="flex items-center space-x-2 text-xs font-medium">
          {[
            {
              id: "requests",
              label: "Permission Escalations",
              icon: KeyRound,
              count: accessRequests.filter((r) => r.status === "PENDING").length,
            },
            {
              id: "sensitive",
              label: "Sensitive Actions (4-Eyes)",
              icon: ShieldCheck,
              count: sensitiveApprovals.filter((s) => s.status === "PENDING").length,
            },
            {
              id: "delegations",
              label: "Peer Delegations",
              icon: Layers,
              count: delegations.filter((d) => !d.revokedAt && new Date(d.expiresAt) > new Date()).length,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = subTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSubTab(tab.id as any)}
                className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg transition ${
                  isActive
                    ? "bg-purple-600/20 text-purple-300 border border-purple-500/30 font-semibold"
                    : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#181824] border border-transparent"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? "text-purple-400" : "text-stone-400 dark:text-stone-500"}`} />
                <span>{tab.label}</span>
                {typeof tab.count === "number" && tab.count > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-purple-500/30 text-purple-200 text-[10px] font-mono">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {subTab === "delegations" && (
          <button
            onClick={() => setNewDelegationOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Delegation</span>
          </button>
        )}
      </div>

      {/* SUB-TAB 1: PERMISSION ESCALATIONS */}
      {subTab === "requests" && (
        <div className="rounded-2xl border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
              <thead className="dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 border-b dark:border-[#272732] border-stone-200 uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4">Requester</th>
                  <th className="py-3 px-4">Permission</th>
                  <th className="py-3 px-4">Justification</th>
                  <th className="py-3 px-4">Duration</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                {accessRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-400 dark:text-stone-500">
                      No access escalation requests found.
                    </td>
                  </tr>
                ) : (
                  accessRequests.map((req) => {
                    const isOwn = req.userId === currentUserId;
                    const isPending = req.status === "PENDING";
                    const isExpired =
                      req.status === "EXPIRED" ||
                      (isPending &&
                        Date.now() - new Date(req.createdAt).getTime() > 7 * 24 * 60 * 60 * 1000);

                    return (
                      <tr key={req.id} className="hover:bg-stone-50 dark:hover:bg-[#181824] transition">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-stone-900 dark:text-white">{req.user.name || req.user.email}</div>
                          <div className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">{req.user.role}</div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-purple-300">{req.permission}</td>
                        <td className="py-3.5 px-4 text-stone-500 dark:text-stone-400 max-w-xs truncate">{req.reason}</td>
                        <td className="py-3.5 px-4 font-mono text-stone-500 dark:text-stone-400">{req.durationMinutes}m</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                              isExpired
                                ? "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 border dark:border-[#272732] border-stone-300"
                                : req.status === "PENDING"
                                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                : req.status === "APPROVED"
                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                : "bg-red-500/10 text-red-400 border border-red-500/20"
                            }`}
                          >
                            {isExpired ? "EXPIRED" : req.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isPending && !isExpired && (
                            <div className="flex items-center justify-end space-x-1.5">
                              {isOwn ? (
                                <button
                                  onClick={() => handleCancelRequest(req.id)}
                                  disabled={actionLoading === req.id}
                                  className="px-2.5 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-500 dark:text-stone-400 hover:text-white text-xs transition"
                                >
                                  Cancel Request
                                </button>
                              ) : (
                                <>
                                  <button
                                    onClick={() => handleReviewRequest(req.id, "APPROVE")}
                                    disabled={actionLoading === req.id}
                                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    onClick={() => handleReviewRequest(req.id, "REJECT")}
                                    disabled={actionLoading === req.id}
                                    className="px-3 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white text-xs font-medium transition"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: SENSITIVE ACTIONS (4-EYES) */}
      {subTab === "sensitive" && (
        <div className="rounded-2xl border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
              <thead className="dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 border-b dark:border-[#272732] border-stone-200 uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4">Action Type</th>
                  <th className="py-3 px-4">Requester</th>
                  <th className="py-3 px-4">Target Resource</th>
                  <th className="py-3 px-4">Justification & Details</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                {sensitiveApprovals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-400 dark:text-stone-500">
                      No staged sensitive actions awaiting 4-eyes approval.
                    </td>
                  </tr>
                ) : (
                  sensitiveApprovals.map((item) => {
                    const isOwn = item.requesterId === currentUserId;
                    const isPending = item.status === "PENDING";
                    let payloadSummary = "";
                    try {
                      const p = JSON.parse(item.stagedPayload);
                      payloadSummary = Object.entries(p)
                        .map(([k, v]) => `${k}: ${v}`)
                        .slice(0, 3)
                        .join(", ");
                    } catch {
                      payloadSummary = item.stagedPayload;
                    }

                    return (
                      <tr key={item.id} className="hover:bg-stone-50 dark:hover:bg-[#181824] transition">
                        <td className="py-3.5 px-4 font-mono font-semibold text-purple-300">
                          {item.actionType}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-stone-900 dark:text-white">
                            {item.requester?.name || item.requester?.email || item.requesterId}
                          </div>
                          <div className="text-stone-400 dark:text-stone-500 text-[10px] font-mono">
                            {new Date(item.createdAt).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-stone-500 dark:text-stone-400">
                          {item.targetResourceType}: {item.targetResourceId.slice(0, 8)}...
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="text-stone-700 dark:text-stone-300">{item.reason}</div>
                          <div className="text-stone-400 dark:text-stone-500 text-[10px] font-mono truncate mt-0.5">
                            {payloadSummary}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                              item.status === "PENDING"
                                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                : item.status === "APPROVED"
                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                : "bg-red-500/10 text-red-400 border border-red-500/20"
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isPending && (
                            <div className="flex items-center justify-end space-x-1.5">
                              <button
                                onClick={() => handleReviewSensitive(item.id, "APPROVE")}
                                disabled={isOwn || actionLoading === item.id}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition"
                                title={isOwn ? "4-Eyes Rule: Requester cannot approve their own action" : "Approve & Execute"}
                              >
                                Approve (4-Eyes)
                              </button>
                              <button
                                onClick={() => handleReviewSensitive(item.id, "REJECT")}
                                disabled={isOwn || actionLoading === item.id}
                                className="px-3 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-stone-700 dark:text-stone-300 hover:text-white text-xs font-medium transition"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: PEER DELEGATIONS */}
      {subTab === "delegations" && (
        <div className="rounded-2xl border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
              <thead className="dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 border-b dark:border-[#272732] border-stone-200 uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4">Delegator</th>
                  <th className="py-3 px-4">Delegatee</th>
                  <th className="py-3 px-4">Permissions</th>
                  <th className="py-3 px-4">Expiration</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                {delegations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-400 dark:text-stone-500">
                      No active peer delegations established.
                    </td>
                  </tr>
                ) : (
                  delegations.map((d) => {
                    const isRevoked = Boolean(d.revokedAt);
                    const isExpired = new Date(d.expiresAt) <= new Date();
                    const isActive = !isRevoked && !isExpired;
                    const canRevoke =
                      isActive && (d.delegatorId === currentUserId || isSuperAdmin);

                    return (
                      <tr key={d.id} className="hover:bg-stone-50 dark:hover:bg-[#181824] transition">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-stone-900 dark:text-white">{d.delegator?.name || d.delegator?.email}</div>
                          <div className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">{d.delegator?.role}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-stone-900 dark:text-white">{d.delegatee?.name || d.delegatee?.email}</div>
                          <div className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">{d.delegatee?.role}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1 max-w-xs">
                            {d.permissions.map((p: string) => (
                              <span
                                key={p}
                                className="px-1.5 py-0.2 rounded bg-purple-950/60 text-purple-300 font-mono text-[10px] border border-purple-800/40"
                              >
                                {p}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-stone-500 dark:text-stone-400">
                          <div>{new Date(d.expiresAt).toLocaleDateString()}</div>
                          <div className="text-[10px] text-stone-400 dark:text-stone-500">{new Date(d.expiresAt).toLocaleTimeString()}</div>
                        </td>
                        <td className="py-3.5 px-4 text-stone-500 dark:text-stone-400 max-w-xs truncate">{d.reason}</td>
                        <td className="py-3.5 px-4 text-right">
                          {isActive ? (
                            canRevoke ? (
                              <button
                                onClick={() => handleRevokeDelegation(d.id)}
                                disabled={actionLoading === d.id}
                                className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-semibold transition"
                              >
                                Revoke Early
                              </button>
                            ) : (
                              <span className="text-emerald-400 text-[10px] font-mono">ACTIVE</span>
                            )
                          ) : (
                            <span className="text-stone-400 dark:text-stone-500 text-[10px] font-mono">
                              {isRevoked ? "REVOKED" : "EXPIRED"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE DELEGATION MODAL */}
      {newDelegationOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
              <div className="flex items-center space-x-2">
                <Layers className="w-5 h-5 text-purple-400" />
                <h3 className="font-bold text-white text-base">Delegate Operational Authority</h3>
              </div>
              <button
                onClick={() => setNewDelegationOpen(false)}
                className="text-stone-500 dark:text-stone-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Target Delegatee (Colleague)</label>
                <select
                  value={targetDelegateeId}
                  onChange={(e) => setTargetDelegateeId(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                >
                  <option value="">Select a colleague to delegate authority to...</option>
                  {staff
                    .filter((s) => s.id !== currentUserId && s.role !== "SUPER_ADMIN")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name || s.email} ({s.role}) - {s.staffBranch?.name || "No branch"}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Duration (Hours, max 168h / 7 days)</label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={delegationDurationHours}
                  onChange={(e) => setDelegationDurationHours(parseInt(e.target.value) || 24)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 font-mono text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Business Justification</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Coverage during scheduled annual leave from Oct 4-8"
                  value={delegationReason}
                  onChange={(e) => setDelegationReason(e.target.value)}
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 text-xs focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
                  Permissions to Delegate (Comma-separated or selected)
                </label>
                <input
                  type="text"
                  placeholder="support.view, support.reply, support.assign"
                  value={selectedPermissions.join(", ")}
                  onChange={(e) =>
                    setSelectedPermissions(
                      e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean)
                    )
                  }
                  className="w-full px-3 py-2 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-800 dark:text-stone-200 font-mono text-xs focus:outline-none focus:border-purple-500"
                />
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                  Delegation is strictly bounded by delegator permissions and target branch ceiling.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setNewDelegationOpen(false)}
                className="px-4 py-2 rounded-xl text-stone-500 dark:text-stone-400 hover:text-white text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateDelegation}
                disabled={actionLoading === "creating-delegation"}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition disabled:opacity-50"
              >
                {actionLoading === "creating-delegation" ? "Creating..." : "Establish Delegation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
