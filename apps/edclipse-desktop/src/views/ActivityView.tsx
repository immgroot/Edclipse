import React, { useState } from "react";
import { Activity, ShieldCheck, Clock, Subtitles } from "lucide-react";
import { DesktopSession, HistoryEntry } from "../types";
import { Badge } from "../components/ui/Badge";

interface ActivityViewProps {
  session: DesktopSession | null;
  history: HistoryEntry[];
  onNavigateStudio?: () => void;
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  session,
  history,
  onNavigateStudio: _onNavigateStudio,
}) => {
  const [filter, setFilter] = useState<"ALL" | "SUBTITLES" | "SECURITY">("ALL");

  const isAuthenticated = Boolean(session?.accessToken);

  // Combine local history and auth/security events
  const securityEvents = isAuthenticated
    ? [
        {
          id: "sec_01",
          type: "AUTH",
          title: "Staff Desktop Authorization Established",
          description: `Browser loopback callback exchange completed. Bound to ${session?.device.label}`,
          timestamp: session?.device.lastSeenAt || new Date().toISOString(),
          status: "SUCCESS",
        },
        {
          id: "sec_02",
          type: "DEVICE",
          title: "Workstation Trust Enrolled",
          description: `Enrolled device ID ${session?.device.id} in ACTIVE state.`,
          timestamp: session?.device.registeredAt || new Date().toISOString(),
          status: "SUCCESS",
        },
      ]
    : [
        {
          id: "sec_offline",
          type: "SECURITY",
          title: "Zero-Cloud Local Privacy Guard Active",
          description: "All speech-to-text inference restricted strictly to local CPU/GPU hardware.",
          timestamp: new Date().toISOString(),
          status: "INFO",
        },
      ];

  const subtitleEvents = history.map((h) => ({
    id: h.id,
    type: "SUBTITLE",
    title: `Transcription: ${h.filename}`,
    description: `Generated ${h.segment_count} cues using ${h.model_used} model on ${h.device_used}. (${h.elapsed_seconds.toFixed(1)}s)`,
    timestamp: h.timestamp,
    status: "SUCCESS",
  }));

  const allEvents = [...securityEvents, ...subtitleEvents].filter((e) => {
    if (filter === "SUBTITLES") return e.type === "SUBTITLE";
    if (filter === "SECURITY") return e.type === "AUTH" || e.type === "DEVICE" || e.type === "SECURITY";
    return true;
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <h1 className="text-xl font-bold text-content-primary flex items-center gap-2">
            <Activity className="w-5 h-5 text-brand" />
            <span>Operational Activity Stream</span>
          </h1>
          <p className="text-xs text-content-secondary mt-0.5">
            Real-time feed of local AI inference tasks, workstation telemetry changes, and authenticated security events.
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-surface-elevated border border-border-base">
          <button
            onClick={() => setFilter("ALL")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              filter === "ALL"
                ? "bg-brand text-white shadow-xs"
                : "text-content-secondary hover:text-content-primary"
            }`}
          >
            All Activity
          </button>
          <button
            onClick={() => setFilter("SUBTITLES")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              filter === "SUBTITLES"
                ? "bg-brand text-white shadow-xs"
                : "text-content-secondary hover:text-content-primary"
            }`}
          >
            Subtitles
          </button>
          <button
            onClick={() => setFilter("SECURITY")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              filter === "SECURITY"
                ? "bg-brand text-white shadow-xs"
                : "text-content-secondary hover:text-content-primary"
            }`}
          >
            Security & Auth
          </button>
        </div>
      </div>

      {/* Events Timeline List */}
      <div className="space-y-3">
        {allEvents.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-surface border border-dashed border-border-base">
            <Clock className="w-8 h-8 text-content-muted mx-auto mb-2" />
            <p className="text-xs text-content-secondary">No recorded events in this category yet.</p>
          </div>
        ) : (
          allEvents.map((event) => (
            <div
              key={event.id}
              className="p-4 rounded-xl bg-surface border border-border-base flex items-start justify-between gap-4 hover:border-brand/40 transition-colors"
            >
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-surface-elevated text-brand flex items-center justify-center shrink-0 mt-0.5">
                  {event.type === "SUBTITLE" ? (
                    <Subtitles className="w-4 h-4" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-content-primary">{event.title}</h4>
                    <Badge variant={event.type === "SUBTITLE" ? "brand" : "success"} size="sm">
                      {event.type}
                    </Badge>
                  </div>
                  <p className="text-xs text-content-secondary">{event.description}</p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <span className="font-mono text-[11px] text-content-muted">
                  {new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
