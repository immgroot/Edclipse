import React, { useState, useEffect } from "react";
import {
  ListOrdered,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Subtitles,
  Download,
  Layers,
} from "lucide-react";
import { SubtitleBatchJob, SubtitleQueueSummary, DesktopSession } from "../types";
import { subtitleQueue } from "../services/subtitleQueue";
import { exportSubtitles, openPathInExplorer, formatDuration } from "../services/tauri";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { SearchInput } from "../components/ui/SearchInput";

interface SubtitleQueueViewProps {
  session?: DesktopSession | null;
  onNavigateStudio?: (videoCtx?: any) => void;
  onNavigateCourses?: () => void;
}

export const SubtitleQueueView: React.FC<SubtitleQueueViewProps> = ({
  session: _session,
  onNavigateStudio,
  onNavigateCourses,
}) => {
  const [jobs, setJobs] = useState<SubtitleBatchJob[]>([]);
  const [summary, setSummary] = useState<SubtitleQueueSummary>(subtitleQueue.getSummary());
  const [searchFilter, setSearchFilter] = useState<string>("");
  const [stageFilter, setStageFilter] = useState<string>("ALL");
  const [exportedJobPath, setExportedJobPath] = useState<{ id: string; path: string } | null>(null);

  useEffect(() => {
    const unsubscribe = subtitleQueue.subscribe((updatedJobs, updatedSummary) => {
      setJobs(updatedJobs);
      setSummary(updatedSummary);
    });
    return () => unsubscribe();
  }, []);

  const handlePauseResume = () => {
    if (summary.isPaused) {
      subtitleQueue.resume();
    } else {
      subtitleQueue.pause();
    }
  };

  const handleRetryFailed = () => {
    const failedJobs = jobs.filter((j) => j.stage === "FAILED");
    failedJobs.forEach((j) => subtitleQueue.retryJob(j.id));
  };

  const handleClearCompleted = () => {
    subtitleQueue.clearCompleted();
  };

  const handleClearAll = () => {
    if (window.confirm("Are you sure you want to clear the entire transcription queue?")) {
      subtitleQueue.clearAll();
    }
  };

  const handleExportJobVtt = async (job: SubtitleBatchJob) => {
    if (!job.vttContent) return;
    try {
      const filename = `${job.lectureTitle.replace(/[^a-zA-Z0-9_\-\. ]/g, "_")}.vtt`;
      const saved = await exportSubtitles(filename, job.vttContent, "vtt");
      setExportedJobPath({ id: job.id, path: saved });
    } catch {}
  };

  const handleOpenInStudio = (job: SubtitleBatchJob) => {
    if (onNavigateStudio) {
      onNavigateStudio({
        title: job.lectureTitle,
        lectureId: job.lectureId,
        lectureTitle: job.lectureTitle,
        courseTitle: job.courseTitle,
        bunnyVideoId: job.bunnyVideoId,
        vttContent: job.vttContent,
        srtContent: job.srtContent,
        cues: job.cues,
      });
    }
  };

  const filteredJobs = jobs.filter((j) => {
    const matchesSearch =
      searchFilter.trim() === "" ||
      j.lectureTitle.toLowerCase().includes(searchFilter.toLowerCase()) ||
      j.courseTitle.toLowerCase().includes(searchFilter.toLowerCase()) ||
      j.sectionTitle.toLowerCase().includes(searchFilter.toLowerCase());

    const matchesStage =
      stageFilter === "ALL" ||
      (stageFilter === "ACTIVE" && (j.stage === "QUEUED" || j.stage === "TRANSCRIBING" || j.stage === "PREPARING")) ||
      (stageFilter === "COMPLETED" && j.stage === "COMPLETED") ||
      (stageFilter === "FAILED" && j.stage === "FAILED");

    return matchesSearch && matchesStage;
  });

  const formatEta = (seconds: number) => {
    if (seconds <= 0) return "0s";
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 60) {
      const hrs = Math.floor(mins / 60);
      const remMins = mins % 60;
      return `${hrs}h ${remMins}m`;
    }
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary flex items-center gap-2">
              <ListOrdered className="w-5 h-5 text-brand" />
              <span>Bulk AI Subtitle Queue</span>
            </h1>
            <Badge variant={summary.isPaused ? "warning" : "success"} dot>
              {summary.isPaused ? "Paused" : "Sequential Local Worker"}
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Persistent local queue across desktop restarts. Transcribes course lecture videos sequentially to guarantee 0% VRAM overflow.
          </p>
        </div>

        {/* Global Queue Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant={summary.isPaused ? "primary" : "secondary"}
            size="sm"
            onClick={handlePauseResume}
            leftIcon={summary.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          >
            {summary.isPaused ? "Resume Queue" : "Pause Queue"}
          </Button>

          {summary.failedCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleRetryFailed}
              leftIcon={<RotateCcw className="w-3.5 h-3.5 text-amber-500" />}
            >
              Retry Failed ({summary.failedCount})
            </Button>
          )}

          {summary.completedCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearCompleted}
            >
              Clear Completed
            </Button>
          )}

          {jobs.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearAll}
              className="text-rose-500 hover:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Total Jobs</span>
          <p className="text-lg font-bold text-content-primary">{summary.totalJobs}</p>
          <span className="text-[10px] text-content-muted font-mono">{summary.queuedCount} waiting in queue</span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">In Progress</span>
          <p className="text-lg font-bold text-brand">
            {summary.activeJobId ? "1 Active" : "Idle"}
          </p>
          <span className="text-[10px] text-content-muted font-mono">
            {summary.isPaused ? "Queue is paused" : summary.activeJobId ? "Transcribing..." : "Ready"}
          </span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Completed</span>
          <p className="text-lg font-bold text-emerald-500">{summary.completedCount}</p>
          <span className="text-[10px] text-content-muted font-mono">
            {summary.failedCount > 0 ? `${summary.failedCount} failed` : "All clean"}
          </span>
        </Card>

        <Card variant="subtle" className="p-3.5 space-y-1">
          <span className="text-[10px] uppercase font-mono font-bold text-content-muted">Estimated Remaining</span>
          <p className="text-lg font-bold text-amber-500">{formatEta(summary.estimatedRemainingSeconds)}</p>
          <span className="text-[10px] text-content-muted font-mono">
            {formatDuration(summary.elapsedSecondsTotal)} elapsed total
          </span>
        </Card>
      </div>

      {/* Active Transcribing Job Highlight */}
      {summary.activeJobId && (() => {
        const activeJob = jobs.find((j) => j.id === summary.activeJobId);
        if (!activeJob) return null;
        return (
          <Card className="p-4 space-y-3 border-brand/50 shadow-md shadow-brand/5 bg-brand/5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-brand animate-ping" />
                <span className="text-xs font-bold uppercase font-mono text-brand">
                  Active Worker: {activeJob.stage}
                </span>
                <span className="text-xs text-content-primary font-semibold truncate max-w-md">
                  {activeJob.lectureTitle}
                </span>
              </div>
              <span className="text-xs font-mono text-content-secondary tabular-nums">
                {activeJob.progressPct}% • {activeJob.elapsedSeconds || 0}s
              </span>
            </div>

            <div className="w-full bg-surface rounded-full h-2 overflow-hidden border border-border-base">
              <div
                className="bg-gradient-to-r from-brand to-amber-500 h-full rounded-full transition-all duration-300"
                style={{ width: `${activeJob.progressPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-content-muted font-mono">
              <span className="truncate">{activeJob.message || "Processing..."}</span>
              {activeJob.latestSnippet && (
                <span className="italic text-content-primary truncate max-w-sm">
                  "{activeJob.latestSnippet}"
                </span>
              )}
            </div>
          </Card>
        );
      })()}

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-surface-elevated rounded-xl border border-border-subtle">
        <div className="flex-1 max-w-sm">
          <SearchInput
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            onClear={() => setSearchFilter("")}
            placeholder="Search lectures or sections..."
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {["ALL", "ACTIVE", "COMPLETED", "FAILED"].map((stage) => (
            <button
              key={stage}
              onClick={() => setStageFilter(stage)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                stageFilter === stage
                  ? "bg-brand text-white shadow-xs"
                  : "bg-surface text-content-secondary hover:text-content-primary"
              }`}
            >
              {stage}
            </button>
          ))}
        </div>
      </div>

      {/* Jobs List */}
      {filteredJobs.length === 0 ? (
        <Card className="p-12 text-center space-y-3">
          <ListOrdered className="w-10 h-10 text-content-muted mx-auto opacity-40" />
          <h3 className="text-sm font-bold text-content-primary">
            {jobs.length === 0 ? "Subtitle Queue is Empty" : "No jobs match your filter"}
          </h3>
          <p className="text-xs text-content-secondary max-w-sm mx-auto">
            {jobs.length === 0
              ? "Encountered lectures from the Curriculum Manager or AI Subtitle Studio can be enqueued here for batch transcription."
              : "Try adjusting your search query or stage filter."}
          </p>
          {onNavigateCourses && jobs.length === 0 && (
            <Button variant="secondary" size="sm" onClick={onNavigateCourses} leftIcon={<Layers className="w-3.5 h-3.5" />}>
              Open Curriculum Manager
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredJobs.map((job, index) => {
            const isActive = job.id === summary.activeJobId;
            return (
              <Card
                key={job.id}
                className={`p-3.5 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-surface ${
                  isActive ? "border-brand/60 bg-brand/5 shadow-xs" : "border-border-base hover:border-brand/40"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-6 h-6 rounded-lg bg-surface-elevated font-mono font-bold text-[10px] flex items-center justify-center shrink-0 border border-border-subtle text-content-muted">
                    {index + 1}
                  </span>

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-content-primary truncate" title={job.lectureTitle}>
                        {job.lectureTitle}
                      </p>
                      <Badge
                        variant={
                          job.stage === "COMPLETED"
                            ? "success"
                            : job.stage === "FAILED"
                            ? "danger"
                            : job.stage === "TRANSCRIBING" || job.stage === "PREPARING"
                            ? "brand"
                            : "neutral"
                        }
                        size="sm"
                      >
                        {job.stage}
                      </Badge>
                    </div>

                    <p className="text-[11px] text-content-secondary truncate">
                      {job.courseTitle} &bull; {job.sectionTitle} &bull; {formatDuration(job.videoDuration || 0)}
                    </p>

                    {job.message && (
                      <p className="text-[10px] font-mono text-content-muted truncate">
                        {job.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {job.stage === "COMPLETED" && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleOpenInStudio(job)}
                        leftIcon={<Subtitles className="w-3 h-3 text-brand" />}
                      >
                        Review
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleExportJobVtt(job)}
                        title="Export WebVTT"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  )}

                  {job.stage === "FAILED" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => subtitleQueue.retryJob(job.id)}
                      leftIcon={<RotateCcw className="w-3 h-3 text-amber-500" />}
                    >
                      Retry
                    </Button>
                  )}

                  {(job.stage === "QUEUED" || job.stage === "PAUSED") && (
                    <button
                      onClick={() => subtitleQueue.removeJob(job.id)}
                      className="p-1.5 rounded-lg text-content-muted hover:text-rose-500 transition-colors"
                      title="Remove from queue"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Export notification */}
      {exportedJobPath && (
        <div className="p-3.5 rounded-xl bg-surface-elevated border border-emerald-500/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-content-secondary shrink-0">Saved WebVTT:</span>
            <span className="font-mono text-content-primary font-semibold truncate select-all">
              {exportedJobPath.path}
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => openPathInExplorer(exportedJobPath.path)}
          >
            Open Folder
          </Button>
        </div>
      )}
    </div>
  );
};
