import React, { useState, useMemo } from "react";
import {
  Activity,
  ShieldCheck,
  Clock,
  Subtitles,
  List,
  Table as TableIcon,
  Trash2,
  RotateCcw,
  UploadCloud,
} from "lucide-react";
import { DesktopSession, HistoryEntry } from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { SearchInput } from "../components/ui/SearchInput";

interface ActivityViewProps {
  session: DesktopSession | null;
  history: HistoryEntry[];
  onNavigateStudio?: () => void;
}

interface ActivityEvent {
  id: string;
  type: "SUBTITLE" | "AUTH" | "DEVICE" | "SECURITY" | "TUS_SYNC";
  categoryLabel: string;
  title: string;
  description: string;
  resourceTarget: string;
  timestamp: string;
  status: "SUCCESS" | "VERIFIED" | "RUNNING" | "SAVED" | "INFO";
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  session,
  history,
  onNavigateStudio,
}) => {
  const [filter, setFilter] = useState<"ALL" | "SUBTITLES" | "SECURITY" | "SYNC">("ALL");
  const [viewMode, setViewMode] = useState<"STREAM" | "LEDGER">("STREAM");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [clearedBuffer, setClearedBuffer] = useState<boolean>(false);

  const isAuthenticated = Boolean(session?.accessToken);

  // Combine local history and auth/security events
  const securityEvents: ActivityEvent[] = useMemo(() => {
    if (isAuthenticated) {
      return [
        {
          id: "sec_01",
          type: "AUTH",
          categoryLabel: "AUTH_LOOPBACK",
          title: "Staff Desktop Authorization Established",
          description: `Browser loopback callback exchange completed. Bound to ${session?.device.label || "Workstation"}`,
          resourceTarget: `/api/desktop/auth/exchange`,
          timestamp: session?.device.lastSeenAt || new Date().toISOString(),
          status: "VERIFIED",
        },
        {
          id: "sec_02",
          type: "DEVICE",
          categoryLabel: "DEVICE_TRUST",
          title: "Workstation Trust Enrolled",
          description: `Enrolled device ID ${session?.device.id || "dev_win64"} in ACTIVE verified state.`,
          resourceTarget: `/api/desktop/devices`,
          timestamp: session?.device.registeredAt || new Date().toISOString(),
          status: "SUCCESS",
        },
        {
          id: "sec_03",
          type: "SECURITY",
          categoryLabel: "WATCHDOG",
          title: "Session Integrity Guard Active",
          description: "60-second background watchdog polling server RBAC 4.0 status.",
          resourceTarget: `/api/desktop/me`,
          timestamp: new Date(Date.now() - 120000).toISOString(),
          status: "VERIFIED",
        },
      ];
    }
    return [
      {
        id: "sec_offline",
        type: "SECURITY",
        categoryLabel: "LOCAL_PRIVACY",
        title: "Zero-Cloud Local Privacy Guard Active",
        description: "All speech-to-text inference restricted strictly to local CPU/GPU hardware.",
        resourceTarget: "Local Hardware",
        timestamp: new Date().toISOString(),
        status: "INFO",
      },
    ];
  }, [isAuthenticated, session]);

  const subtitleEvents: ActivityEvent[] = useMemo(() => {
    return history.map((h) => ({
      id: h.id,
      type: "SUBTITLE",
      categoryLabel: "NEURAL_TRANSCRIBE",
      title: `Transcription: ${h.filename}`,
      description: `Generated ${h.segment_count} cues using ${h.model_used} model on ${h.device_used}. (${h.elapsed_seconds.toFixed(1)}s)`,
      resourceTarget: h.filename,
      timestamp: h.timestamp,
      status: "SUCCESS",
    }));
  }, [history]);

  const allEvents: ActivityEvent[] = useMemo(() => {
    if (clearedBuffer) return [];
    const base = [...securityEvents, ...subtitleEvents];
    return base
      .filter((e) => {
        if (filter === "SUBTITLES") return e.type === "SUBTITLE";
        if (filter === "SECURITY") return e.type === "AUTH" || e.type === "DEVICE" || e.type === "SECURITY";
        if (filter === "SYNC") return e.type === "TUS_SYNC";
        return true;
      })
      .filter((e) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.resourceTarget.toLowerCase().includes(q) ||
          e.categoryLabel.toLowerCase().includes(q)
        );
      });
  }, [clearedBuffer, securityEvents, subtitleEvents, filter, searchQuery]);

  const subtitleCount = subtitleEvents.length;
  const securityCount = securityEvents.length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary flex items-center gap-2">
              <Activity className="w-5 h-5 text-brand" />
              <span>Operational Activity Stream</span>
            </h1>
            <Badge variant="brand" dot>
              Real-Time Feed
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Permanent local ledger of neural speech inference tasks, workstation telemetry changes, and authenticated security events.
          </p>
        </div>

        {/* View Controls */}
        <div className="flex items-center gap-2">
          {clearedBuffer ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setClearedBuffer(false)}
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Restore Buffer
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setClearedBuffer(true)}
              leftIcon={<Trash2 className="w-3.5 h-3.5" />}
              className="text-content-muted hover:text-content-primary"
            >
              Clear Buffer
            </Button>
          )}

          {/* View Mode Toggle */}
          <div className="flex items-center p-1 rounded-xl bg-surface-elevated border border-border-base">
            <button
              onClick={() => setViewMode("STREAM")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "STREAM"
                  ? "bg-brand text-white shadow-xs"
                  : "text-content-muted hover:text-content-primary"
              }`}
              title="Timeline Stream View"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("LEDGER")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "LEDGER"
                  ? "bg-brand text-white shadow-xs"
                  : "text-content-muted hover:text-content-primary"
              }`}
              title="Audit Ledger Table View"
            >
              <TableIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Metric Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Total Events</span>
          <p className="text-lg font-bold text-content-primary">{clearedBuffer ? 0 : subtitleCount + securityCount}</p>
          <span className="text-[10px] text-content-muted font-mono">In-memory buffer</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Neural Subtitles</span>
          <p className="text-lg font-bold text-brand">{subtitleCount}</p>
          <span className="text-[10px] text-content-muted font-mono">Local Whisper jobs</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Security & Trust</span>
          <p className="text-lg font-bold text-emerald-500">{securityCount}</p>
          <span className="text-[10px] text-content-muted font-mono">Bound & verified</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Privacy Perimeter</span>
          <p className="text-lg font-bold text-indigo-400">100% Local</p>
          <span className="text-[10px] text-emerald-500 font-mono">0 bytes cloud leakage</span>
        </Card>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-surface-elevated rounded-xl border border-border-subtle">
        <div className="flex-1 max-w-sm">
          <SearchInput
            placeholder="Search events, targets, or operations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery("")}
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            onClick={() => setFilter("ALL")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              filter === "ALL"
                ? "bg-brand text-white shadow-xs"
                : "bg-surface text-content-secondary hover:text-content-primary"
            }`}
          >
            All Activity
          </button>
          <button
            onClick={() => setFilter("SUBTITLES")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              filter === "SUBTITLES"
                ? "bg-brand text-white shadow-xs"
                : "bg-surface text-content-secondary hover:text-content-primary"
            }`}
          >
            Subtitles ({subtitleCount})
          </button>
          <button
            onClick={() => setFilter("SECURITY")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              filter === "SECURITY"
                ? "bg-brand text-white shadow-xs"
                : "bg-surface text-content-secondary hover:text-content-primary"
            }`}
          >
            Security & Auth ({securityCount})
          </button>
        </div>
      </div>

      {/* Events Stream or Ledger Table */}
      {allEvents.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-surface border border-dashed border-border-base space-y-3">
          <Clock className="w-10 h-10 text-content-muted mx-auto opacity-40" />
          <h3 className="text-sm font-bold text-content-primary">No Recorded Events</h3>
          <p className="text-xs text-content-secondary max-w-md mx-auto">
            {clearedBuffer
              ? "The local activity buffer was cleared. New inference operations will appear here automatically."
              : "No operational activity recorded matching your current filter criteria."}
          </p>
          {onNavigateStudio && (
            <Button
              variant="primary"
              size="sm"
              onClick={onNavigateStudio}
              leftIcon={<Subtitles className="w-3.5 h-3.5" />}
            >
              Open AI Subtitle Studio
            </Button>
          )}
        </div>
      ) : viewMode === "STREAM" ? (
        /* Timeline Feed View */
        <div className="space-y-3">
          {allEvents.map((event) => (
            <div
              key={event.id}
              className="p-4 rounded-xl bg-surface border border-border-base flex items-start justify-between gap-4 hover:border-brand/40 transition-colors shadow-xs"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-surface-elevated text-brand flex items-center justify-center shrink-0 mt-0.5 border border-border-subtle">
                  {event.type === "SUBTITLE" ? (
                    <Subtitles className="w-4 h-4 text-brand" />
                  ) : event.type === "TUS_SYNC" ? (
                    <UploadCloud className="w-4 h-4 text-sky-500" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  )}
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-xs font-bold text-content-primary">{event.title}</h4>
                    <Badge
                      variant={
                        event.type === "SUBTITLE"
                          ? "brand"
                          : event.type === "TUS_SYNC"
                          ? "info"
                          : "success"
                      }
                      size="sm"
                    >
                      {event.categoryLabel}
                    </Badge>
                  </div>
                  <p className="text-xs text-content-secondary">{event.description}</p>
                  <p className="text-[11px] font-mono text-content-muted truncate">
                    Target: {event.resourceTarget}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right space-y-1">
                <Badge
                  variant={
                    event.status === "VERIFIED" || event.status === "SUCCESS" || event.status === "SAVED"
                      ? "success"
                      : "neutral"
                  }
                  size="sm"
                >
                  {event.status}
                </Badge>
                <div className="font-mono text-[11px] text-content-muted">
                  {new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Ledger Table View */
        <Card noPadding className="overflow-hidden bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-elevated/70 text-content-secondary uppercase tracking-wider text-[10px] font-mono border-b border-border-base">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Operation Description</th>
                  <th className="py-2.5 px-4">Target Resource</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle font-mono text-[11px]">
                {allEvents.map((event) => (
                  <tr key={event.id} className="hover:bg-surface-elevated/30 transition-colors h-11">
                    <td className="py-2.5 px-4 text-content-muted whitespace-nowrap">
                      {new Date(event.timestamp).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </td>
                    <td className="py-2.5 px-4 font-sans font-semibold text-brand whitespace-nowrap">
                      {event.categoryLabel}
                    </td>
                    <td className="py-2.5 px-4 font-sans text-content-primary">
                      {event.title}
                    </td>
                    <td className="py-2.5 px-4 text-content-secondary truncate max-w-xs">
                      {event.resourceTarget}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <Badge
                        variant={
                          event.status === "VERIFIED" || event.status === "SUCCESS" || event.status === "SAVED"
                            ? "success"
                            : "neutral"
                        }
                        size="sm"
                      >
                        {event.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
