import React, { useState } from "react";
import { Trash2, FileAudio, Subtitles } from "lucide-react";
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

export const LocalHistoryView: React.FC<LocalHistoryViewProps> = ({
  history,
  onClearHistory,
  onNavigateStudio,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  const filteredHistory = history.filter((h) =>
    searchQuery.trim() === ""
      ? true
      : h.filename.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.language_detected.toLowerCase().includes(searchQuery.toLowerCase()) ||
        h.model_used.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Local Transcription History</h1>
            <Badge variant="brand">
              {history.length} Jobs
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Audit log of on-device speech-to-text processing sessions. Stored exclusively on local disk.
          </p>
        </div>

        {history.length > 0 && (
          <Button
            variant="danger"
            size="sm"
            onClick={() => setIsConfirmOpen(true)}
            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
          >
            Clear History
          </Button>
        )}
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

      {/* Search Toolbar */}
      {history.length > 0 && (
        <div className="max-w-md">
          <SearchInput
            placeholder="Search history by media filename, model, or language..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery("")}
          />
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
        <Card noPadding className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-elevated/60 text-content-secondary border-b border-border-subtle uppercase tracking-wider text-[10px] font-mono">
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
                  <tr key={item.id} className="hover:bg-surface-elevated/40 transition-colors">
                    <td className="px-4 py-3 font-semibold text-content-primary">
                      <div className="flex items-center gap-2 max-w-xs truncate" title={item.filename}>
                        <FileAudio className="w-3.5 h-3.5 text-brand shrink-0" />
                        <span className="truncate">{item.filename}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-content-secondary">
                      {item.model_used.toUpperCase()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={item.device_used.includes("CUDA") ? "success" : "warning"} size="sm">
                        {item.device_used}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-content-primary uppercase">
                      {item.language_detected}
                    </td>
                    <td className="px-4 py-3 font-mono text-content-primary tabular-nums">
                      {item.segment_count} cues
                    </td>
                    <td className="px-4 py-3 font-mono text-content-secondary tabular-nums">
                      {item.elapsed_seconds.toFixed(1)}s
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-content-muted text-right">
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
