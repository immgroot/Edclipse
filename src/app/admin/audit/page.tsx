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
  Users,
  CreditCard,
  Award,
  HelpCircle,
  BookOpen,
  Lock,
  Server,
  RefreshCw,
  X,
  Clock,
  Layers,
  ArrowRight,
} from "lucide-react";
import {
  AuditCategory,
  AUDIT_CATEGORIES,
  FormattedAuditEvent,
} from "@/lib/audit/formatter";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface ActorOption {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
}

const CATEGORY_ICONS: Record<AuditCategory, React.ElementType> = {
  ALL: History,
  STAFF: Shield,
  USERS: Users,
  BILLING: CreditCard,
  MEMBERSHIP: Award,
  SUPPORT: HelpCircle,
  COURSES: BookOpen,
  SECURITY: Lock,
  SYSTEM: Server,
};

export default function AdminAuditPage() {
  const { hasCapability } = useAdminPermissions();
  const canExport = hasCapability("security.audit.export");

  const [items, setItems] = useState<FormattedAuditEvent[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [actors, setActors] = useState<ActorOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [activeCategory, setActiveCategory] = useState<AuditCategory>("ALL");
  const [search, setSearch] = useState("");
  const [selectedActorId, setSelectedActorId] = useState("");
  const [selectedAction, setSelectedAction] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [datePreset, setDatePreset] = useState<"ALL" | "TODAY" | "7D" | "30D" | "CUSTOM">("ALL");

  // Pagination & expansion
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  // Date preset handler
  const handleDatePreset = (preset: "ALL" | "TODAY" | "7D" | "30D") => {
    setDatePreset(preset);
    setPage(1);
    const now = new Date();
    if (preset === "ALL") {
      setStartDate("");
      setEndDate("");
    } else if (preset === "TODAY") {
      const todayStr = now.toISOString().split("T")[0];
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === "7D") {
      const past = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      setStartDate(past.toISOString().split("T")[0]);
      setEndDate(now.toISOString().split("T")[0]);
    } else if (preset === "30D") {
      const past = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      setStartDate(past.toISOString().split("T")[0]);
      setEndDate(now.toISOString().split("T")[0]);
    }
  };

  const fetchAuditLogs = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "20",
        category: activeCategory,
      });

      if (search.trim()) params.set("search", search.trim());
      if (selectedActorId) params.set("actorId", selectedActorId);
      if (selectedAction !== "ALL") params.set("action", selectedAction);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load audit logs");
      const data = await res.json();

      setItems(data.items || []);
      setTotalPages(data.pagination?.totalPages || 1);
      setTotalCount(data.pagination?.total || 0);
      if (data.categoryCounts) setCategoryCounts(data.categoryCounts);
      if (data.actors) setActors(data.actors);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [page, activeCategory, search, selectedActorId, selectedAction, startDate, endDate]);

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

  const clearAllFilters = () => {
    setSearch("");
    setSelectedActorId("");
    setSelectedAction("ALL");
    setStartDate("");
    setEndDate("");
    setDatePreset("ALL");
    setPage(1);
  };

  const hasActiveFilters =
    search.trim() !== "" ||
    selectedActorId !== "" ||
    selectedAction !== "ALL" ||
    startDate !== "" ||
    endDate !== "";

  const getToneBadgeClass = (tone: string) => {
    switch (tone) {
      case "emerald":
        return "bg-emerald-950/60 text-emerald-300 border-emerald-800/50";
      case "rose":
        return "bg-rose-950/60 text-rose-300 border-rose-800/50";
      case "amber":
        return "bg-amber-950/60 text-amber-300 border-amber-800/50";
      case "violet":
        return "bg-violet-950/60 text-violet-300 border-violet-800/50";
      case "blue":
        return "bg-blue-950/60 text-blue-300 border-blue-800/50";
      case "cyan":
        return "bg-cyan-950/60 text-cyan-300 border-cyan-800/50";
      default:
        return "bg-zinc-800/80 text-zinc-300 border-zinc-700/60";
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-violet-600/10 border border-violet-500/20 text-violet-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-zinc-100 tracking-tight">
                  Central Audit & Activity Center
                </h1>
                <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold uppercase bg-violet-950/60 text-violet-300 border border-violet-800/40">
                  Staff 3.3
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">
                Authoritative compliance stream categorized across Staff, Billing, Memberships, Support, and Security.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (!canExport) return;
              window.open(`/api/admin/audit?format=csv&category=${activeCategory}`, "_blank");
            }}
            disabled={!canExport}
            title={canExport ? "Export Audit Log CSV" : "Export capability restricted"}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              canExport
                ? "bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-white cursor-pointer"
                : "bg-zinc-900/40 border-zinc-800/50 text-zinc-600 cursor-not-allowed"
            }`}
          >
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => fetchAuditLogs()}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 transition-colors flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
          <div className="text-xs font-mono px-3 py-1.5 bg-zinc-900/80 rounded-xl border border-zinc-800 text-zinc-400">
            Total Events: <span className="text-zinc-100 font-semibold">{totalCount}</span>
          </div>
        </div>
      </div>

      {/* 9 Category Tabs */}
      <div className="bg-zinc-900/60 p-1.5 rounded-2xl border border-zinc-800/80">
        <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0 scrollbar-thin">
          {AUDIT_CATEGORIES.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id] || History;
            const count = categoryCounts[cat.id] ?? (cat.id === "ALL" ? totalCount : 0);
            const isActive = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id);
                  setSelectedAction("ALL");
                  setPage(1);
                }}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                  isActive
                    ? "bg-violet-600 text-white shadow-lg shadow-violet-600/20"
                    : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isActive ? "bg-violet-800 text-violet-100" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Overview Cards (Only shown when activeCategory === 'ALL' and no filters) */}
      {activeCategory === "ALL" && !hasActiveFilters && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {AUDIT_CATEGORIES.filter((c) => c.id !== "ALL").map((cat) => {
            const Icon = CATEGORY_ICONS[cat.id] || History;
            const count = categoryCounts[cat.id] || 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id);
                  setPage(1);
                }}
                className="p-3.5 rounded-2xl bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 text-left transition-all group"
              >
                <div className="flex items-center justify-between">
                  <div className="p-2 rounded-xl bg-zinc-800/60 text-zinc-300 group-hover:text-violet-400 group-hover:bg-violet-500/10 transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="font-mono text-lg font-bold text-zinc-100">{count}</span>
                </div>
                <div className="mt-2 text-xs font-semibold text-zinc-200 group-hover:text-white flex items-center justify-between">
                  <span>{cat.label}</span>
                  <ArrowRight className="w-3 h-3 text-zinc-600 group-hover:text-violet-400 group-hover:translate-x-0.5 transition-all" />
                </div>
                <p className="text-[11px] text-zinc-500 line-clamp-1 mt-0.5">{cat.description}</p>
              </button>
            );
          })}
        </div>
      )}

      {/* Filter Controls Bar */}
      <div className="bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800/80 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search narrative, student, ID..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
          </div>

          {/* Actor Filter */}
          <div className="relative">
            <select
              value={selectedActorId}
              onChange={(e) => {
                setSelectedActorId(e.target.value);
                setPage(1);
              }}
              className="w-full text-xs bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-300 focus:outline-none focus:border-violet-500 transition-colors cursor-pointer"
            >
              <option value="">All Staff & Actors</option>
              {actors.map((actor) => (
                <option key={actor.id} value={actor.id}>
                  {actor.name || actor.email || actor.id} ({actor.role})
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Preset */}
          <div className="flex items-center gap-1 bg-zinc-950 p-1 border border-zinc-800 rounded-xl text-xs">
            <button
              type="button"
              onClick={() => handleDatePreset("ALL")}
              className={`flex-1 py-1 rounded-lg font-medium transition-colors ${
                datePreset === "ALL" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              All Time
            </button>
            <button
              type="button"
              onClick={() => handleDatePreset("TODAY")}
              className={`flex-1 py-1 rounded-lg font-medium transition-colors ${
                datePreset === "TODAY" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleDatePreset("7D")}
              className={`flex-1 py-1 rounded-lg font-medium transition-colors ${
                datePreset === "7D" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              7 Days
            </button>
            <button
              type="button"
              onClick={() => handleDatePreset("30D")}
              className={`flex-1 py-1 rounded-lg font-medium transition-colors ${
                datePreset === "30D" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              30 Days
            </button>
          </div>

          {/* Custom Date Pickers */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDatePreset("CUSTOM");
                setPage(1);
              }}
              className="w-1/2 text-[11px] bg-zinc-950 border border-zinc-800 rounded-xl px-2 py-1.5 text-zinc-300 focus:outline-none focus:border-violet-500"
            />
            <span className="text-zinc-600 text-xs">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDatePreset("CUSTOM");
                setPage(1);
              }}
              className="w-1/2 text-[11px] bg-zinc-950 border border-zinc-800 rounded-xl px-2 py-1.5 text-zinc-300 focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        {/* Clear Filters bar if active */}
        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-1 border-t border-zinc-800/50 text-xs text-zinc-400">
            <span>Filtered results</span>
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-violet-400 hover:text-violet-300 flex items-center gap-1 font-medium hover:underline"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset all filters</span>
            </button>
          </div>
        )}
      </div>

      {/* Main List */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-zinc-500">
          <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          <span className="text-xs">Querying audit events...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="py-20 text-center bg-zinc-900/30 border border-zinc-800/80 rounded-2xl p-8">
          <AlertCircle className="w-10 h-10 text-zinc-600 mx-auto mb-2.5" />
          <h3 className="text-sm font-semibold text-zinc-300">No events found</h3>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
            {hasActiveFilters
              ? "No events match your current filter criteria. Try clearing search or date parameters."
              : `No activity recorded yet for ${
                  AUDIT_CATEGORIES.find((c) => c.id === activeCategory)?.label || "this category"
                }.`}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-3 px-3 py-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-2xl overflow-hidden shadow-lg divide-y divide-zinc-800/60">
          {items.map((item) => {
            const isExpanded = expandedIds.has(item.id);
            const badgeClass = getToneBadgeClass(item.badgeTone);

            return (
              <div key={item.id} className="p-4 transition-colors hover:bg-zinc-900/60">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  {/* Left: Category Badge, Title, Narrative */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-lg border uppercase tracking-wider ${badgeClass}`}>
                        {item.category}
                      </span>
                      <h4 className="text-xs sm:text-sm font-semibold text-zinc-100">{item.title}</h4>
                      {item.amountFormatted && (
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-emerald-950/60 border border-emerald-800/40 text-emerald-300">
                          {item.amountFormatted}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">{item.description}</p>

                    {item.reason && (
                      <div className="text-[11px] text-zinc-400 bg-zinc-950/50 px-2.5 py-1 rounded-lg border border-zinc-800/60 inline-flex items-center gap-1.5">
                        <span className="text-zinc-500 font-medium">Reason:</span>
                        <span className="text-zinc-300 italic">{item.reason}</span>
                      </div>
                    )}
                  </div>

                  {/* Right: Meta, Actor, Target, Date, Expand */}
                  <div className="flex flex-wrap items-center gap-3 lg:gap-4 text-xs shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-zinc-800/50">
                    {/* Timestamp */}
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                      <Clock className="w-3.5 h-3.5 text-zinc-500" />
                      <span>{item.formattedDate}</span>
                    </div>

                    {/* Actor */}
                    <div className="flex items-center gap-1.5 text-zinc-300 bg-zinc-950/60 px-2.5 py-1 rounded-xl border border-zinc-800/60">
                      <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-zinc-500 text-[10px] uppercase font-mono">Actor:</span>
                      <span className="font-medium text-zinc-200">{item.actorLabel}</span>
                      {item.actorRole && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 font-mono">
                          {item.actorRole}
                        </span>
                      )}
                    </div>

                    {/* Target User */}
                    {item.targetUserLabel && (
                      <div className="flex items-center gap-1.5 text-zinc-300 bg-zinc-950/60 px-2.5 py-1 rounded-xl border border-zinc-800/60">
                        <User className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-zinc-500 text-[10px] uppercase font-mono">Target:</span>
                        {item.technicalDetails.userId ? (
                          <Link
                            href={`/admin/users/${item.technicalDetails.userId}`}
                            className="font-medium text-violet-400 hover:text-violet-300 hover:underline flex items-center gap-0.5"
                          >
                            <span>{item.targetUserLabel}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </Link>
                        ) : (
                          <span className="font-medium text-zinc-200">{item.targetUserLabel}</span>
                        )}
                      </div>
                    )}

                    {/* Expand Details */}
                    <button
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isExpanded ? "Hide" : "Details"}</span>
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>
                </div>

                {/* Collapsible Technical Details */}
                {isExpanded && (
                  <div className="mt-3.5 p-3.5 bg-zinc-950/80 border border-zinc-800/80 rounded-xl space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-zinc-800/60 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-zinc-500">EVENT ID:</span>
                        <span className="text-[11px] font-mono font-medium text-zinc-300">{item.id}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-zinc-500">RAW ACTION:</span>
                        <span className="text-[11px] font-mono font-bold text-amber-300">{item.rawAction}</span>
                      </div>
                    </div>

                    {/* Structured Key-Value Payload */}
                    {item.technicalDetails.parsedMetadata && (
                      <div>
                        <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block mb-1.5">
                          Metadata Payload
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-zinc-300">
                          {Object.entries(item.technicalDetails.parsedMetadata).map(([k, v]) => {
                            if (v === null || v === undefined) return null;
                            const isTicketRef = k === "ticketRef" && typeof v === "string" && v.startsWith("#");

                            return (
                              <div key={k} className="bg-zinc-900/60 p-2 rounded-lg border border-zinc-800/50">
                                <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                                  {k.replace(/([A-Z])/g, " $1")}
                                </span>
                                {isTicketRef ? (
                                  <Link
                                    href={`/admin/support?search=${encodeURIComponent(v)}`}
                                    className="font-mono font-bold text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1 mt-0.5"
                                  >
                                    <span>{v}</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </Link>
                                ) : typeof v === "object" ? (
                                  <pre className="font-mono text-[10px] text-zinc-400 overflow-x-auto mt-0.5">
                                    {JSON.stringify(v, null, 2)}
                                  </pre>
                                ) : (
                                  <span className="font-medium text-zinc-200 mt-0.5 block break-all">
                                    {String(v)}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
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
