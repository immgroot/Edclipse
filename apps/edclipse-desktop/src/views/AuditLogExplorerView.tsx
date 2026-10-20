import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  FileText,
  Search,
  RefreshCw,
  ExternalLink,
  Shield,
  AlertCircle,
  Eye,
  X,
  User,
  Copy,
  Check,
  Globe,
  Layers,
  Filter,
} from "lucide-react";
import {
  DesktopSession,
  AuditLogItemDTO,
  AuditLogDetailDTO,
  AuditLogSeverity,
  CANONICAL_AUDIT_CATEGORIES,
} from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  fetchDesktopAuditLogs,
  fetchDesktopAuditLogDetail,
  AuditPermissionDeniedError,
  AuditDeviceRevokedError,
  AuditStaffRevokedError,
  AuditSessionExpiredError,
} from "../services/desktopAudit";
import { launchAdminPortal } from "../services/desktopAdminSso";

export interface AuditLogExplorerViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
  onSessionUpdate?: (session: DesktopSession) => void;
  onSessionRevoked?: (code?: string) => void;
}

type DatePreset = "ALL" | "TODAY" | "7D" | "30D";

export const AuditLogExplorerView: React.FC<AuditLogExplorerViewProps> = ({
  session,
  onNavigateHome,
  onOpenAuth,
  onSessionUpdate,
  onSessionRevoked,
}) => {
  const isSuper = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin
  );

  const canViewAudit = Boolean(
    isSuper || session?.capabilities?.["security.audit.view"]
  );

  // Filter & Query States
  const [logs, setLogs] = useState<AuditLogItemDTO[]>([]);
  const [totalLogs, setTotalLogs] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [datePreset, setDatePreset] = useState<DatePreset>("ALL");
  const [actorFilter, setActorFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");

  // Category counts & dynamic actors roster
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [staffActors, setStaffActors] = useState<Array<{ id: string; name: string | null; email: string | null; role: string }>>([]);

  // Loading & Error States
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [isDenied, setIsDenied] = useState<boolean>(false);
  const [deniedCapability, setDeniedCapability] = useState<string>("security.audit.view");
  const [isSsoLaunching, setIsSsoLaunching] = useState<boolean>(false);

  // Inspector Drawer States
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [selectedLogDetail, setSelectedLogDetail] = useState<AuditLogDetailDTO | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);

  // In-flight request management
  const listAbortControllerRef = useRef<AbortController | null>(null);
  const detailAbortControllerRef = useRef<AbortController | null>(null);
  const activeUserIdRef = useRef<string | null>(session?.user?.id || null);

  // Stable callback refs preventing parent re-renders from triggering spurious re-fetches
  const onSessionUpdateRef = useRef(onSessionUpdate);
  const onSessionRevokedRef = useRef(onSessionRevoked);
  useEffect(() => {
    onSessionUpdateRef.current = onSessionUpdate;
    onSessionRevokedRef.current = onSessionRevoked;
  }, [onSessionUpdate, onSessionRevoked]);

  // Reset errors, state, and abort active requests if the user switches accounts
  useEffect(() => {
    if (activeUserIdRef.current !== session?.user?.id) {
      activeUserIdRef.current = session?.user?.id || null;
      if (listAbortControllerRef.current) listAbortControllerRef.current.abort();
      if (detailAbortControllerRef.current) detailAbortControllerRef.current.abort();
      setAuditError(null);
      setIsDenied(false);
      setPage(1);
      setLogs([]);
      setTotalLogs(0);
      setSelectedLogId(null);
      setSelectedLogDetail(null);
      setDetailError(null);
      setCategoryFilter("ALL");
      setSeverityFilter("ALL");
      setDatePreset("ALL");
      setActorFilter("ALL");
      setSearchQuery("");
      setDebouncedSearch("");
      setStaffActors([]);
      setCategoryCounts({});
    }
  }, [session?.user?.id]);

  // Debounce search query by 300ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Clean up abort controllers on unmount
  useEffect(() => {
    return () => {
      if (listAbortControllerRef.current) listAbortControllerRef.current.abort();
      if (detailAbortControllerRef.current) detailAbortControllerRef.current.abort();
    };
  }, []);

  // Compute date range from preset
  const computeDateRange = useCallback((preset: DatePreset) => {
    if (preset === "ALL") return { startDate: undefined, endDate: undefined };
    const now = new Date();
    const end = now.toISOString();

    if (preset === "TODAY") {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return { startDate: start.toISOString(), endDate: end };
    }
    if (preset === "7D") {
      const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      return { startDate: start.toISOString(), endDate: end };
    }
    if (preset === "30D") {
      const start = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      return { startDate: start.toISOString(), endDate: end };
    }
    return { startDate: undefined, endDate: undefined };
  }, []);

  // Fetch Audit Logs Stream
  const loadLogs = useCallback(async () => {
    if (!session || !canViewAudit) {
      setIsLoading(false);
      return;
    }

    if (listAbortControllerRef.current) {
      listAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    listAbortControllerRef.current = controller;

    setIsLoading(true);
    setAuditError(null);

    const { startDate, endDate } = computeDateRange(datePreset);

    try {
      const res = await fetchDesktopAuditLogs(
        session,
        {
          page,
          limit: 30,
          category: categoryFilter !== "ALL" ? categoryFilter : undefined,
          severity: severityFilter !== "ALL" ? (severityFilter as AuditLogSeverity) : undefined,
          actorId: actorFilter !== "ALL" ? actorFilter : undefined,
          startDate,
          endDate,
          search: debouncedSearch || undefined,
        },
        {
          signal: controller.signal,
          onSessionUpdate: (updated) => onSessionUpdateRef.current?.(updated),
        }
      );

      if (res.success && listAbortControllerRef.current === controller) {
        setIsDenied(false);
        setLogs(res.items || []);
        setTotalLogs(res.pagination?.total || 0);
        setTotalPages(res.pagination?.totalPages || 1);
        setCategoryCounts(res.categoryCounts || {});
        if (res.actors && res.actors.length > 0) {
          setStaffActors(res.actors);
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED") {
        return;
      }
      if (listAbortControllerRef.current !== controller) {
        return;
      }
      if (err instanceof AuditDeviceRevokedError || err.code === "DEVICE_REVOKED") {
        onSessionRevokedRef.current?.("DEVICE_REVOKED");
        return;
      }
      if (err instanceof AuditStaffRevokedError || err.code === "STAFF_REVOKED") {
        onSessionRevokedRef.current?.("STAFF_REVOKED");
        return;
      }
      if (err instanceof AuditSessionExpiredError || err.code === "SESSION_EXPIRED") {
        onSessionRevokedRef.current?.("SESSION_EXPIRED");
        return;
      }
      if (err instanceof AuditPermissionDeniedError) {
        setIsDenied(true);
        setDeniedCapability(err.capability);
        return;
      }
      setAuditError(err.message || "Failed to load security audit logs.");
    } finally {
      if (listAbortControllerRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, [
    session,
    canViewAudit,
    page,
    categoryFilter,
    severityFilter,
    datePreset,
    actorFilter,
    debouncedSearch,
    computeDateRange,
  ]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  // Load single event detail when inspector opens
  const handleSelectLog = useCallback(
    async (item: AuditLogItemDTO) => {
      setSelectedLogId(item.id);
      setSelectedLogDetail(null);
      setDetailError(null);
      setCopiedId(false);
      setCopiedJson(false);

      if (!session) return;

      if (detailAbortControllerRef.current) {
        detailAbortControllerRef.current.abort();
      }
      const controller = new AbortController();
      detailAbortControllerRef.current = controller;

      setIsDetailLoading(true);

      try {
        const res = await fetchDesktopAuditLogDetail(session, item.id, {
          signal: controller.signal,
          onSessionUpdate: (updated) => onSessionUpdateRef.current?.(updated),
        });
        if (
          res.success &&
          res.log &&
          detailAbortControllerRef.current === controller &&
          res.log.id === item.id
        ) {
          setSelectedLogDetail(res.log);
        }
      } catch (err: any) {
        if (err.name === "AbortError" || err.message === "REQUEST_ABORTED") {
          return;
        }
        if (detailAbortControllerRef.current === controller) {
          if (err instanceof AuditDeviceRevokedError || err.code === "DEVICE_REVOKED") {
            onSessionRevokedRef.current?.("DEVICE_REVOKED");
            return;
          }
          if (err instanceof AuditStaffRevokedError || err.code === "STAFF_REVOKED") {
            onSessionRevokedRef.current?.("STAFF_REVOKED");
            return;
          }
          if (err instanceof AuditSessionExpiredError || err.code === "SESSION_EXPIRED") {
            onSessionRevokedRef.current?.("SESSION_EXPIRED");
            return;
          }
          setDetailError(err.message || "Failed to retrieve audit log details.");
        }
      } finally {
        if (detailAbortControllerRef.current === controller) {
          setIsDetailLoading(false);
        }
      }
    },
    [session]
  );

  const handleCloseDrawer = () => {
    if (detailAbortControllerRef.current) {
      detailAbortControllerRef.current.abort();
    }
    setSelectedLogId(null);
    setSelectedLogDetail(null);
    setDetailError(null);
  };

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleCopyJson = (data: any) => {
    navigator.clipboard.writeText(JSON.stringify(data, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  // Launch Web Admin SSO Bridge
  const handleOpenWebConsole = async () => {
    if (!session) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    setIsSsoLaunching(true);
    try {
      await launchAdminPortal("audit", session);
    } catch (err: any) {
      alert(`Unable to open web admin portal: ${err.message || "SSO error"}`);
    } finally {
      setIsSsoLaunching(false);
    }
  };

  // Render Severity Badge
  const renderSeverityBadge = (sev: AuditLogSeverity) => {
    if (sev === "CRITICAL") {
      return (
        <Badge variant="danger" size="sm" dot>
          CRITICAL
        </Badge>
      );
    }
    if (sev === "WARN") {
      return (
        <Badge variant="warning" size="sm" dot>
          WARN
        </Badge>
      );
    }
    return (
      <Badge variant="info" size="sm">
        INFO
      </Badge>
    );
  };

  // RBAC Permission Denied Boundary
  if (isDenied || (!canViewAudit && session)) {
    return (
      <PermissionDeniedState
        requiredCapability={deniedCapability}
        moduleName="Platform Security Audit Logs"
        onBack={onNavigateHome}
      />
    );
  }

  // Calculate KPI summaries
  const criticalCount = logs.filter((l) => l.severity === "CRITICAL").length;
  const warnCount = logs.filter((l) => l.severity === "WARN").length;

  return (
    <div className="flex-1 flex flex-col h-full bg-surface-base overflow-hidden">
      {/* Top Header Bar */}
      <header className="px-6 py-4 border-b border-border-base bg-surface-elevated flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-brand/10 text-brand border border-brand/20">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base font-semibold text-content-primary">
                Security Audit Log Explorer
              </h1>
              <Badge variant="brand" size="sm">Phase 2.7 Native</Badge>
              <Badge variant="neutral" size="sm">Read-Only Forensic</Badge>
            </div>
            <p className="text-xs text-content-secondary mt-0.5">
              Authoritative tamper-evident event stream, forensic inspection & field redaction
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={loadLogs}
            disabled={isLoading}
            className="text-content-secondary hover:text-content-primary"
            title="Refresh audit event stream"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleOpenWebConsole}
            disabled={isSsoLaunching}
            className="border-border-base text-content-primary font-medium"
            title="Open Web Admin Console with seamless SSO"
          >
            <ExternalLink className="w-4 h-4 mr-1.5 text-brand" />
            {isSsoLaunching ? "Connecting..." : "Open Web Admin"}
          </Button>
        </div>
      </header>

      {/* Forensic KPI Summary Cards */}
      <div className="px-6 py-3 border-b border-border-subtle bg-surface-elevated/40 grid grid-cols-2 md:grid-cols-4 gap-3 shrink-0">
        <div className="p-3 rounded-xl border border-border-subtle bg-surface-elevated">
          <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider block">
            Authoritative Events
          </span>
          <div className="text-xl font-bold text-content-primary mt-1">
            {totalLogs.toLocaleString()}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-border-subtle bg-surface-elevated">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-rose-500 uppercase tracking-wider block">
              Critical (this page)
            </span>
            {criticalCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            )}
          </div>
          <div className="text-xl font-bold text-rose-400 mt-1">
            {criticalCount}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-border-subtle bg-surface-elevated">
          <span className="text-[11px] font-medium text-amber-500 uppercase tracking-wider block">
            Warnings (this page)
          </span>
          <div className="text-xl font-bold text-amber-400 mt-1">
            {warnCount}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-border-subtle bg-surface-elevated">
          <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider block">
            Active Security Filter
          </span>
          <div className="text-sm font-semibold text-content-secondary mt-1 flex items-center space-x-1.5 truncate">
            <Filter className="w-3.5 h-3.5 text-brand" />
            <span>{categoryFilter === "ALL" ? "All Categories" : categoryFilter}</span>
          </div>
        </div>
      </div>

      {/* Forensic Filter & Search Toolbar */}
      <div className="px-6 py-3 border-b border-border-subtle bg-surface-base space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[260px] max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-content-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by action, actor, target or metadata..."
              className="w-full pl-9 pr-8 py-1.5 text-xs rounded-lg border border-border-base bg-surface-elevated text-content-primary placeholder:text-content-muted focus:outline-none focus:ring-1 focus:ring-brand"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-content-muted hover:text-content-primary"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Severity Filter */}
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] text-content-muted font-medium">Severity:</span>
            {(["ALL", "CRITICAL", "WARN", "INFO"] as const).map((sev) => (
              <button
                key={sev}
                onClick={() => {
                  setSeverityFilter(sev);
                  setPage(1);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  severityFilter === sev
                    ? "bg-brand text-white font-semibold"
                    : "bg-surface-elevated text-content-secondary hover:text-content-primary border border-border-subtle"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          {/* Date Presets */}
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] text-content-muted font-medium">Date:</span>
            {(["ALL", "TODAY", "7D", "30D"] as const).map((preset) => (
              <button
                key={preset}
                onClick={() => {
                  setDatePreset(preset);
                  setPage(1);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                  datePreset === preset
                    ? "bg-surface-elevated border-brand text-brand font-semibold border"
                    : "bg-surface-elevated text-content-secondary hover:text-content-primary border border-border-subtle"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {/* Actor Filter Dropdown */}
          {staffActors.length > 0 && (
            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] text-content-muted font-medium">Actor:</span>
              <select
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1 text-[11px] rounded-md border border-border-subtle bg-surface-elevated text-content-primary focus:outline-none focus:ring-1 focus:ring-brand"
              >
                <option value="ALL">All Staff</option>
                {staffActors.map((sa) => (
                  <option key={sa.id} value={sa.id}>
                    {sa.name || sa.email || sa.id} ({sa.role})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center space-x-1 overflow-x-auto pb-1 scrollbar-none">
          {CANONICAL_AUDIT_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.id] ?? 0;
            const isSelected = categoryFilter === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => {
                  setCategoryFilter(cat.id);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors flex items-center space-x-1.5 ${
                  isSelected
                    ? "bg-brand/15 text-brand border border-brand/40 font-semibold"
                    : "bg-surface-elevated/80 text-content-secondary hover:text-content-primary hover:bg-surface-elevated border border-border-subtle"
                }`}
                title={cat.description}
              >
                <span>{cat.label}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[9px] ${
                      isSelected
                        ? "bg-brand text-white font-bold"
                        : "bg-surface-base text-content-muted"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Event List Stream */}
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {/* Isolated Error State */}
          {auditError && (
            <div className="m-4 p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="text-xs text-rose-200">{auditError}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={loadLogs}
                className="text-rose-300 hover:text-rose-100 hover:bg-rose-500/20 text-xs"
              >
                Retry
              </Button>
            </div>
          )}

          {/* Event Stream Table */}
          <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center p-12 space-y-3">
                <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                <span className="text-xs text-content-muted">Loading security audit events...</span>
              </div>
            ) : logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center">
                <FileText className="w-10 h-10 text-content-muted mb-2 opacity-50" />
                <p className="text-sm font-semibold text-content-primary">No audit events match filters</p>
                <p className="text-xs text-content-secondary mt-1">
                  Try adjusting category, severity, search query, or date range.
                </p>
              </div>
            ) : (
              logs.map((log) => {
                const isSelected = selectedLogId === log.id;
                const dateObj = new Date(log.timestamp);
                const dateFormatted = dateObj.toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                });
                const timeFormatted = dateObj.toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                });

                return (
                  <div
                    key={log.id}
                    onClick={() => handleSelectLog(log)}
                    className={`p-3.5 transition-colors cursor-pointer flex items-center justify-between hover:bg-surface-elevated/70 ${
                      isSelected ? "bg-surface-elevated border-l-2 border-brand" : ""
                    }`}
                  >
                    <div className="flex-1 min-w-0 pr-4">
                      {/* Top Action Code & Severity Row */}
                      <div className="flex items-center space-x-2">
                        {renderSeverityBadge(log.severity)}
                        <span className="text-xs font-mono font-semibold text-content-primary">
                          {log.action}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-surface-base border border-border-subtle text-content-muted">
                          {log.category}
                        </span>
                        <span className="text-[10px] text-content-muted font-mono">
                          {dateFormatted} {timeFormatted}
                        </span>
                      </div>

                      {/* Human Description */}
                      <div className="text-xs text-content-secondary mt-1 line-clamp-1">
                        {log.description}
                      </div>

                      {/* Forensic Metadata Row */}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-content-muted mt-1.5">
                        {/* Actor */}
                        <span className="flex items-center space-x-1">
                          <User className="w-3 h-3 opacity-70" />
                          <span className="font-medium text-content-secondary">
                            {log.actor?.name || log.actor?.email || "System"}
                          </span>
                          {log.actor?.role && (
                            <span className="text-[9px] px-1 rounded bg-surface-base border border-border-subtle">
                              {log.actor.role}
                            </span>
                          )}
                        </span>

                        <span>•</span>

                        {/* Target Resource */}
                        {log.targetResource ? (
                          <span className="flex items-center space-x-1">
                            <Layers className="w-3 h-3 opacity-70" />
                            <span>
                              {log.targetResource.type}:{" "}
                              <strong className="text-content-secondary font-medium">
                                {log.targetResource.label || log.targetResource.id}
                              </strong>
                            </span>
                          </span>
                        ) : log.targetUser ? (
                          <span className="flex items-center space-x-1">
                            <User className="w-3 h-3 opacity-70" />
                            <span>Target: {log.targetUser.name || log.targetUser.email}</span>
                          </span>
                        ) : (
                          <span>Target: Platform Global</span>
                        )}

                        <span>•</span>

                        {/* IP Address */}
                        <span className="flex items-center space-x-1 font-mono text-[10px]">
                          <Globe className="w-3 h-3 opacity-70" />
                          <span>{log.ipAddress}</span>
                        </span>
                      </div>
                    </div>

                    {/* Right Action Inspect Icon */}
                    <div className="shrink-0 flex items-center space-x-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectLog(log);
                        }}
                        className="text-content-muted hover:text-content-primary p-1.5"
                        title="Inspect forensic details"
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Bounded Pagination Footer */}
          <div className="px-6 py-2.5 border-t border-border-base bg-surface-elevated flex items-center justify-between text-xs text-content-secondary shrink-0">
            <span>
              Showing page {page} of {totalPages} ({totalLogs} events)
            </span>
            <div className="flex items-center space-x-2">
              <Button
                variant="ghost"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>

        {/* Slide-Out Inspector Drawer */}
        {selectedLogId && (
          <aside className="w-96 md:w-[480px] border-l border-border-base bg-surface-elevated flex flex-col h-full shadow-2xl z-20 shrink-0">
            {/* Drawer Header */}
            <div className="p-4 border-b border-border-subtle flex items-center justify-between shrink-0">
              <div className="flex items-center space-x-2">
                <Shield className="w-4 h-4 text-brand" />
                <h2 className="text-sm font-semibold text-content-primary">
                  Forensic Event Inspector
                </h2>
              </div>
              <button
                onClick={handleCloseDrawer}
                className="p-1 rounded-lg text-content-muted hover:text-content-primary hover:bg-surface-base transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {isDetailLoading ? (
                <div className="flex flex-col items-center justify-center p-12 space-y-3">
                  <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                  <span className="text-xs text-content-muted">Retrieving event details...</span>
                </div>
              ) : detailError ? (
                <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300">
                  {detailError}
                </div>
              ) : selectedLogDetail ? (
                <>
                  {/* Event Summary Card */}
                  <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-base space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider">
                        Event Identifier
                      </span>
                      <button
                        onClick={() => handleCopyId(selectedLogDetail.id)}
                        className="text-[10px] text-brand hover:underline flex items-center space-x-1"
                        title="Copy Event ID"
                      >
                        {copiedId ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy ID</span>
                          </>
                        )}
                      </button>
                    </div>
                    <div className="font-mono text-xs text-content-primary font-bold break-all">
                      {selectedLogDetail.id}
                    </div>

                    <div className="pt-2 border-t border-border-subtle/50 flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-content-primary">
                        {selectedLogDetail.action}
                      </span>
                      {renderSeverityBadge(selectedLogDetail.severity)}
                    </div>
                    <p className="text-xs text-content-secondary">
                      {selectedLogDetail.description}
                    </p>
                  </div>

                  {/* Actor & Target Context */}
                  <div className="grid grid-cols-2 gap-3">
                    {/* Actor */}
                    <div className="p-3 rounded-xl border border-border-subtle bg-surface-base">
                      <span className="text-[10px] font-medium text-content-tertiary uppercase tracking-wider block">
                        Actor
                      </span>
                      <div className="text-xs font-bold text-content-primary mt-1 truncate">
                        {selectedLogDetail.actor?.name || "System"}
                      </div>
                      <div className="text-[10px] text-content-muted truncate mt-0.5">
                        {selectedLogDetail.actor?.email || "internal@edclipse.org"}
                      </div>
                      {selectedLogDetail.actor?.role && (
                        <div className="mt-1.5">
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-surface-elevated border border-border-subtle font-mono text-content-secondary">
                            {selectedLogDetail.actor.role}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Target */}
                    <div className="p-3 rounded-xl border border-border-subtle bg-surface-base">
                      <span className="text-[10px] font-medium text-content-tertiary uppercase tracking-wider block">
                        Target Resource
                      </span>
                      {selectedLogDetail.targetResource ? (
                        <>
                          <div className="text-xs font-bold text-content-primary mt-1 truncate">
                            {selectedLogDetail.targetResource.label || selectedLogDetail.targetResource.id}
                          </div>
                          <div className="text-[10px] text-content-muted truncate mt-0.5">
                            Type: {selectedLogDetail.targetResource.type}
                          </div>
                        </>
                      ) : selectedLogDetail.targetUser ? (
                        <>
                          <div className="text-xs font-bold text-content-primary mt-1 truncate">
                            {selectedLogDetail.targetUser.name || "User"}
                          </div>
                          <div className="text-[10px] text-content-muted truncate mt-0.5">
                            {selectedLogDetail.targetUser.email || "No email"}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs text-content-muted mt-1">Platform Global</div>
                      )}
                    </div>
                  </div>

                  {/* Forensic Network & Device Telemetry */}
                  <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-base space-y-2">
                    <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider block">
                      Network & Device Telemetry
                    </span>

                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-content-muted">Client IP Address:</span>
                        <span className="font-mono text-content-primary font-medium">
                          {selectedLogDetail.ipAddress}
                        </span>
                      </div>

                      {selectedLogDetail.device && (
                        <div className="flex items-center justify-between">
                          <span className="text-content-muted">Registered Device:</span>
                          <span className="text-content-primary truncate">
                            {selectedLogDetail.device.name} ({selectedLogDetail.device.platform})
                          </span>
                        </div>
                      )}

                      {selectedLogDetail.userAgent && (
                        <div className="pt-1.5 border-t border-border-subtle/50">
                          <span className="text-content-muted block text-[10px]">User Agent:</span>
                          <span className="font-mono text-[10px] text-content-secondary break-all">
                            {selectedLogDetail.userAgent}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Structured State Diff (Before vs After) */}
                  {(selectedLogDetail.previousState || selectedLogDetail.newState) && (
                    <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-base space-y-2">
                      <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider block">
                        State Transition Diff
                      </span>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {/* Before */}
                        <div className="p-2.5 rounded-lg border border-border-subtle bg-surface-elevated/70">
                          <span className="text-[10px] font-bold text-rose-400 block mb-1">
                            PREVIOUS STATE
                          </span>
                          <pre className="text-[10px] font-mono text-content-secondary overflow-x-auto p-1.5 rounded bg-surface-base border border-border-subtle">
                            {JSON.stringify(selectedLogDetail.previousState || {}, null, 2)}
                          </pre>
                        </div>

                        {/* After */}
                        <div className="p-2.5 rounded-lg border border-border-subtle bg-surface-elevated/70">
                          <span className="text-[10px] font-bold text-emerald-400 block mb-1">
                            NEW STATE
                          </span>
                          <pre className="text-[10px] font-mono text-content-secondary overflow-x-auto p-1.5 rounded bg-surface-base border border-border-subtle">
                            {JSON.stringify(selectedLogDetail.newState || {}, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Redacted Raw Metadata JSON Inspector */}
                  <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-base space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider">
                        Sanitized Event Metadata
                      </span>
                      <button
                        onClick={() => handleCopyJson(selectedLogDetail.rawMetadata || {})}
                        className="text-[10px] text-brand hover:underline flex items-center space-x-1"
                        title="Copy Metadata JSON"
                      >
                        {copiedJson ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
                            <span className="text-emerald-400">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy JSON</span>
                          </>
                        )}
                      </button>
                    </div>

                    <pre className="text-[11px] font-mono text-content-secondary p-3 rounded-lg bg-surface-elevated border border-border-subtle overflow-x-auto max-h-60">
                      {JSON.stringify(selectedLogDetail.rawMetadata || {}, null, 2)}
                    </pre>
                  </div>
                </>
              ) : null}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
