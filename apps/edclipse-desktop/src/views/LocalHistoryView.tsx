import React, { useState, useMemo } from "react";
import {
  Trash2,
  FileAudio,
  Subtitles,
  Download,
} from "lucide-react";
import { HistoryEntry } from "../types";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { SearchInput } from "../components/ui/SearchInput";
import { Modal } from "../components/ui/Modal";
import { EmptyState } from "../components/ui/EmptyState";

interface LocalHistoryViewProps {
  history: HistoryEntry[];
  onClearHistory: () => void;
  onNavigateStudio?: () => void;
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export const LocalHistoryView: React.FC<LocalHistoryViewProps> = ({
  history,
  onClearHistory,
  onNavigateStudio,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [deviceFilter, setDeviceFilter] = useState<"ALL" | "CUDA" | "CPU">("ALL");

  const totalDurationMinutes = useMemo(() => {
    const totalSecs = history.reduce((acc, h) => acc + (h.duration_seconds || 0), 0);
    return (totalSecs / 60).toFixed(1);
  }, [history]);

  const totalCues = useMemo(() => {
    return history.reduce((acc, h) => acc + (h.segment_count || 0), 0);
  }, [history]);

  const cudaCount = useMemo(() => {
    return history.filter((h) => h.device_used.toUpperCase().includes("CUDA")).length;
  }, [history]);

  const filteredHistory = useMemo(() => {
    return history
      .filter((h) => {
        if (deviceFilter === "CUDA") return h.device_used.toUpperCase().includes("CUDA");
        if (deviceFilter === "CPU") return h.device_used.toUpperCase().includes("CPU");
        return true;
      })
      .filter((h) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          h.filename.toLowerCase().includes(q) ||
          h.language_detected.toLowerCase().includes(q) ||
          h.model_used.toLowerCase().includes(q)
        );
      });
  }, [history, deviceFilter, searchQuery]);

  const handleExportCsv = () => {
    if (history.length === 0) return;
    const headers = ["Timestamp", "Filename", "Model", "Device", "Language", "Cues", "ElapsedSeconds", "DurationSeconds"];
    const rows = history.map((h) => [
      csvCell(h.timestamp),
      csvCell(h.filename),
      csvCell(h.model_used),
      csvCell(h.device_used),
      csvCell(h.language_detected),
      csvCell(h.segment_count),
      csvCell(h.elapsed_seconds),
      csvCell(h.duration_seconds || 0),
    ]);
    const csvContent = [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", objectUrl);
    link.setAttribute("download", `edclipse_transcription_history_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Local Transcription History</h1>
            <Badge variant="brand" dot>
              {history.length} Jobs Recorded
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Audit log of on-device neural speech-to-text processing sessions with duration benchmarks. Stored exclusively on local disk.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleExportCsv}
                leftIcon={<Download className="w-3.5 h-3.5" />}
              >
                Export CSV
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setIsConfirmOpen(true)}
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
              >
                Clear History
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Total Jobs</span>
          <p className="text-lg font-bold text-content-primary">{history.length}</p>
          <span className="text-[10px] text-content-muted font-mono">{cudaCount} GPU accelerated</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Audio Processed</span>
          <p className="text-lg font-bold text-brand">{totalDurationMinutes} mins</p>
          <span className="text-[10px] text-content-muted font-mono">Lecture media input</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Cues Generated</span>
          <p className="text-lg font-bold text-emerald-500">{totalCues}</p>
          <span className="text-[10px] text-content-muted font-mono">Synced timestamp segments</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Hardware Utilization</span>
          <p className="text-lg font-bold text-indigo-400">
            {history.length > 0 ? `${Math.round((cudaCount / history.length) * 100)}% CUDA` : "No jobs yet"}
          </p>
          <span className="text-[10px] text-content-muted font-mono">Share of jobs run on GPU</span>
        </Card>
      </div>

      {/* Confirmation Modal */}
      <Modal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        title="Clear Local History?"
        subtitle="This action will delete all recorded local transcription session logs."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIsConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                onClearHistory();
                setIsConfirmOpen(false);
              }}
            >
              Yes, Clear All
            </Button>
          </>
        }
      >
        <p className="text-xs text-content-secondary leading-relaxed">
          Are you sure you want to delete all local transcription records? Exported .vtt and .srt files saved on your file system will not be deleted.
        </p>
      </Modal>

      {/* Search Toolbar & Filter */}
      {history.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-surface-elevated rounded-xl border border-border-subtle">
          <div className="flex-1 max-w-sm">
            <SearchInput
              placeholder="Search history by media filename, model, or language..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery("")}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setDeviceFilter("ALL")}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                deviceFilter === "ALL"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface text-content-secondary hover:text-content-primary"
              }`}
            >
              All Devices
            </button>
            <button
              onClick={() => setDeviceFilter("CUDA")}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                deviceFilter === "CUDA"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface text-content-secondary hover:text-content-primary"
              }`}
            >
              CUDA GPU
            </button>
            <button
              onClick={() => setDeviceFilter("CPU")}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                deviceFilter === "CPU"
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface text-content-secondary hover:text-content-primary"
              }`}
            >
              CPU
            </button>
          </div>
        </div>
      )}

      {/* History Table / Empty State */}
      {history.length === 0 ? (
        <EmptyState
          icon={<Subtitles className="w-6 h-6 text-brand" />}
          title="No Recorded Transcription Sessions"
          description="Transcribed media jobs will automatically be logged here for quick reference and subtitle re-exporting."
          action={
            onNavigateStudio && (
              <Button variant="primary" size="sm" onClick={onNavigateStudio}>
                Open Subtitle Studio
              </Button>
            )
          }
        />
      ) : filteredHistory.length === 0 ? (
        <div className="p-8 text-center text-xs text-content-muted bg-surface rounded-2xl border border-border-base">
          No history entries matched your search query.
        </div>
      ) : (
        <Card noPadding className="overflow-hidden bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-elevated/70 text-content-secondary border-b border-border-base uppercase tracking-wider text-[10px] font-mono">
                <tr>
                  <th className="px-4 py-3">Media File</th>
                  <th className="px-4 py-3">Neural Model</th>
                  <th className="px-4 py-3">Inference Engine</th>
                  <th className="px-4 py-3">Language</th>
                  <th className="px-4 py-3">Cues</th>
                  <th className="px-4 py-3">Elapsed Time</th>
                  <th className="px-4 py-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filteredHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-elevated/40 transition-colors h-11">
                    <td className="px-4 py-2 font-semibold text-content-primary">
                      <div className="flex items-center gap-2 max-w-xs truncate" title={item.filename}>
                        <FileAudio className="w-3.5 h-3.5 text-brand shrink-0" />
                        <span className="truncate">{item.filename}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2 font-mono text-content-secondary">
                      {item.model_used.toUpperCase()}
                    </td>
                    <td className="px-4 py-2">
                      <Badge variant={item.device_used.includes("CUDA") ? "success" : "warning"} size="sm">
                        {item.device_used}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 font-mono font-bold text-content-primary uppercase">
                      {item.language_detected}
                    </td>
                    <td className="px-4 py-2 font-mono text-content-primary tabular-nums">
                      {item.segment_count} cues
                    </td>
                    <td className="px-4 py-2 font-mono text-content-secondary tabular-nums">
                      {item.elapsed_seconds.toFixed(1)}s
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-content-muted text-right whitespace-nowrap">
                      {new Date(item.timestamp).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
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
