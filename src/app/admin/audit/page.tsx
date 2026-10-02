"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  History,
  Search,
  Filter,
  User,
  Shield,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ExternalLink,
  Calendar,
  AlertCircle,
} from "lucide-react";

interface AuditItem {
  id: string;
  rawAction: string;
  humanAction: string;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string | null;
    role: string;
  } | null;
  targetUser: {
    id: string;
    name: string;
    email: string;
    role: string;
    pricingRegion: string;
  } | null;
  metadata: any;
}

export default function AdminAuditPage() {
  const [items, setItems] = useState<AuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedAction, setSelectedAction] = useState("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const fetchAuditLogs = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "20",
      });
      if (selectedAction !== "ALL") params.set("action", selectedAction);
      if (search.trim()) params.set("search", search.trim());

      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load audit logs");
      const data = await res.json();
      setItems(data.items || []);
      setTotalPages(data.pagination?.totalPages || 1);
      setTotalCount(data.pagination?.total || 0);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [page, selectedAction, search]);

  useEffect(() => {
    fetchAuditLogs();
  }, [fetchAuditLogs]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getActionBadgeColor = (action: string) => {
    if (action.includes("APPROVED") || action.includes("REACTIVATED") || action.includes("VERIFIED")) {
      return "bg-emerald-950/50 text-emerald-300 border-emerald-800/40";
    }
    if (action.includes("SUSPENDED") || action.includes("REJECTED") || action.includes("VOIDED")) {
      return "bg-rose-950/50 text-rose-300 border-rose-800/40";
    }
    if (action.includes("REGION") || action.includes("OWNER") || action.includes("SECURITY")) {
      return "bg-amber-950/50 text-amber-300 border-amber-800/40";
    }
    if (action.includes("PERMISSION")) {
      return "bg-violet-950/50 text-violet-300 border-violet-800/40";
    }
    return "bg-zinc-800 text-zinc-300 border-zinc-700";
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-violet-600/10 border border-violet-500/20 text-violet-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-zinc-100 tracking-tight">
                Audit Log & Compliance
              </h1>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                Authoritative chronological record of administrative actions, permissions, region changes, and commerce operations.
              </p>
            </div>
          </div>
        </div>
        <div className="text-xs font-mono text-zinc-500">
          Total Recorded Events: <span className="text-zinc-200 font-semibold">{totalCount}</span>
        </div>
      </div>

      {/* Filter Controls Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-zinc-900/60 p-3 rounded-2xl border border-zinc-800/80">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by action, student, actor, or detail..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
          />
        </div>

        {/* Action Type Filter */}
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-zinc-500" />
          <select
            value={selectedAction}
            onChange={(e) => {
              setSelectedAction(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-300 focus:outline-none focus:border-violet-500 transition-colors cursor-pointer"
          >
            <option value="ALL">All Actions</option>
            <option value="REGION_CHANGED">Region Changes</option>
            <option value="USER_APPROVED">User Approvals</option>
            <option value="USER_SUSPENDED">User Suspensions</option>
            <option value="PERMISSION_CHANGED">Permission Overrides</option>
            <option value="ROLE_PERMISSION_CHANGED">Role Permission Updates</option>
            <option value="PAYMENT_VERIFIED">Payment Verifications</option>
            <option value="WALLET_ADJUSTED">Wallet Adjustments</option>
            <option value="OWNER_CLAIMED">Owner Claims</option>
          </select>
        </div>
      </div>

      {/* Main Table / List */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-zinc-500">
          <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
          <span className="text-xs">Loading audit events...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center bg-zinc-900/30 border border-zinc-800/80 rounded-2xl p-8">
          <AlertCircle className="w-10 h-10 text-zinc-600 mx-auto mb-2.5" />
          <h3 className="text-sm font-semibold text-zinc-300">No audit events match your filter</h3>
          <p className="text-xs text-zinc-500 mt-1">Try resetting the action filter or clearing your search term.</p>
        </div>
      ) : (
        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl overflow-hidden shadow-lg divide-y divide-zinc-800/60">
          {items.map((item) => {
            const isExpanded = expandedIds.has(item.id);
            const dateObj = new Date(item.createdAt);
            const formattedDate = dateObj.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            });
            const formattedTime = dateObj.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div key={item.id} className="p-4 transition-colors hover:bg-zinc-900/60">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  {/* Action & Date */}
                  <div className="flex items-start md:items-center gap-3">
                    <span
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border shrink-0 ${getActionBadgeColor(
                        item.rawAction
                      )}`}
                    >
                      {item.humanAction}
                    </span>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <Calendar className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span>{formattedDate}</span>
                      <span className="text-zinc-600">•</span>
                      <span>{formattedTime}</span>
                    </div>
                  </div>

                  {/* Actor and Target */}
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    {/* Actor */}
                    <div className="flex items-center gap-1.5 text-zinc-300">
                      <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-zinc-500">By:</span>
                      <span className="font-medium text-zinc-200">
                        {item.actor ? item.actor.name || item.actor.email : "System"}
                      </span>
                    </div>

                    {/* Target Student */}
                    {item.targetUser && (
                      <div className="flex items-center gap-1.5 text-zinc-300">
                        <User className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-zinc-500">Target:</span>
                        <Link
                          href={`/admin/users/${item.targetUser.id}`}
                          className="font-medium text-violet-400 hover:text-violet-300 hover:underline flex items-center gap-0.5"
                        >
                          <span>{item.targetUser.name || item.targetUser.email}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </Link>
                      </div>
                    )}

                    {/* Details toggle */}
                    {item.metadata && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        className="px-2.5 py-1 text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer ml-auto md:ml-0"
                      >
                        <span>{isExpanded ? "Hide Details" : "View Details"}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded Details Panel */}
                {isExpanded && item.metadata && (
                  <div className="mt-3.5 p-3.5 bg-zinc-950/80 border border-zinc-800/80 rounded-xl space-y-2 text-xs">
                    {/* Render structured metadata fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-zinc-300">
                      {Object.entries(item.metadata).map(([key, val]) => {
                        if (val === null || val === undefined) return null;
                        const isTicketRef = key === "ticketRef" && typeof val === "string" && val.startsWith("#");

                        return (
                          <div key={key} className="bg-zinc-900/60 p-2 rounded-lg border border-zinc-800/50">
                            <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                              {key.replace(/([A-Z])/g, " $1")}
                            </span>
                            {isTicketRef ? (
                              <Link
                                href={`/admin/support?search=${encodeURIComponent(val)}`}
                                className="font-mono font-bold text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1 mt-0.5"
                              >
                                <span>{val}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </Link>
                            ) : typeof val === "object" ? (
                              <pre className="font-mono text-[10px] text-zinc-400 overflow-x-auto mt-0.5">
                                {JSON.stringify(val, null, 2)}
                              </pre>
                            ) : (
                              <span className="font-medium text-zinc-200 mt-0.5 block break-all">
                                {String(val)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-zinc-400">
            Page <span className="font-semibold text-zinc-200">{page}</span> of{" "}
            <span className="font-semibold text-zinc-200">{totalPages}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
