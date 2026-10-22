import React from "react";
import {
  Subtitles,
  Cpu,
  Clock,
  Zap,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  HardDrive,
  FileText,
  Activity,
} from "lucide-react";
import {
  ActiveView,
  HardwareInfo,
  WhisperModelItem,
  HistoryEntry,
  DesktopSession,
  DesktopAuthState,
} from "../types";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";

interface OverviewViewProps {
  onNavigate: (view: ActiveView) => void;
  hardware: HardwareInfo | null;
  models: WhisperModelItem[];
  history: HistoryEntry[];
  session: DesktopSession | null;
  authState: DesktopAuthState;
  onOpenAuth: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  onNavigate,
  hardware,
  models,
  history,
  session,
  authState,
  onOpenAuth,
}) => {
  const isGpu = hardware?.gpu_detected && hardware?.gpu_verified;
  const isAuthenticated = authState === "AUTHENTICATED" && session !== null;
  const installedModelsCount = models.filter((m) => m.is_installed).length;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Hero / Greeting Workspace Header */}
      {isAuthenticated ? (
        <div className="p-6 rounded-2xl bg-gradient-to-r from-brand/15 via-surface to-surface border border-brand/30 shadow-sm relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2">
                <Badge variant="brand" dot>
                  STAFF WORKSPACE
                </Badge>
                <Badge variant="success">
                  {session?.user.role}
                </Badge>
                {session?.user.branchCode && (
                  <Badge variant="neutral">
                    {session?.user.branchCode}
                  </Badge>
                )}
              </div>
              <h1 className="text-xl font-bold text-content-primary tracking-tight">
                Welcome back, {session?.user.name}
              </h1>
              <p className="text-xs text-content-secondary leading-relaxed">
                Workstation is synchronized with the Edclipse LMS platform. Your local hardware accelerates neural speech-to-text with zero cloud latency and full RBAC 4.0 authority.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigate("studio")}
                leftIcon={<Subtitles className="w-3.5 h-3.5" />}
              >
                AI Subtitle Studio
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={onOpenAuth}
                leftIcon={<ShieldCheck className="w-3.5 h-3.5" />}
              >
                Security & Device
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-gradient-to-r from-surface-elevated via-surface to-surface border border-border-base shadow-sm relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2">
                <Badge variant="brand" dot>
                  LOCAL AI STUDIO • PHASE D1
                </Badge>
                <Badge variant="neutral">
                  OFFLINE PRIVATE
                </Badge>
              </div>
              <h1 className="text-xl font-bold text-content-primary tracking-tight">
                Edclipse Desktop Control Center
              </h1>
              <p className="text-xs text-content-secondary leading-relaxed">
                Harness your workstation hardware to generate accurate multilingual closed captions with zero cloud fees. Everything processes privately on your local CPU or NVIDIA GPU.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigate("studio")}
                leftIcon={<Subtitles className="w-3.5 h-3.5" />}
              >
                Launch Subtitle Studio
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={onOpenAuth}
                leftIcon={<ShieldCheck className="w-3.5 h-3.5" />}
              >
                Staff Sign In
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Primary 3 Metric & Telemetry Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Hardware Status */}
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              <span>Inference Engine</span>
            </span>
            <Badge variant={isGpu ? "success" : "warning"}>
              {isGpu ? "CUDA ACCEL" : "CPU ENGINE"}
            </Badge>
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-content-primary truncate">
              {isGpu ? hardware?.gpu_name : hardware?.cpu_model || "Probing Workstation..."}
            </h3>
            <p className="text-[11px] text-content-muted font-mono">
              {!hardware
                ? "Probing runtime capabilities..."
                : isGpu
                ? `${hardware.gpu_vram_total_mb ? `${Math.round(hardware.gpu_vram_total_mb / 1024)} GB VRAM` : "Verified VRAM"} • float16`
                : `${hardware.cpu_logical_cores ? `${hardware.cpu_logical_cores} Logical Threads` : "CPU Execution"} • int8 fallback`}
            </p>
          </div>
          {isGpu ? (
            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-emerald-500 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Hardware Acceleration Active</span>
            </div>
          ) : hardware ? (
            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-amber-500 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>CPU Execution Fallback</span>
            </div>
          ) : (
            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-content-muted font-medium">
              <Activity className="w-3.5 h-3.5 animate-spin" />
              <span>Probing System Hardware...</span>
            </div>
          )}
        </Card>

        {/* Model Cache */}
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-brand" />
              <span>Whisper Models</span>
            </span>
            <Badge variant="brand">
              {installedModelsCount} / {models.length} Cached
            </Badge>
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-content-primary truncate">
              Faster-Whisper (CTranslate2)
            </h3>
            <p className="text-[11px] text-content-muted font-mono">
              Tiny, Base, Small, Medium, Large-v3
            </p>
          </div>
          <div className="pt-1">
            <button
              onClick={() => onNavigate("models")}
              className="text-[11px] font-semibold text-brand hover:underline flex items-center gap-1"
            >
              <span>Manage neural models</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </Card>

        {/* Security & Device Status */}
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Device Trust</span>
            </span>
            <Badge variant={isAuthenticated ? "success" : "neutral"} dot={isAuthenticated}>
              {isAuthenticated ? "ENROLLED" : "STANDALONE"}
            </Badge>
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-content-primary truncate">
              {isAuthenticated ? session?.device.label : "Local Workstation (Offline)"}
            </h3>
            <p className="text-[11px] text-content-muted font-mono truncate">
              {isAuthenticated ? `ID: ${session?.device.id}` : "Zero cloud credentials stored"}
            </p>
          </div>
          <div className="pt-1">
            <button
              onClick={onOpenAuth}
              className="text-[11px] font-semibold text-brand hover:underline flex items-center gap-1"
            >
              <span>{isAuthenticated ? "Inspect credentials & capabilities" : "Connect with staff credentials"}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </Card>
      </div>

      {/* Authorized Quick Actions & Platform Modules */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-content-secondary uppercase tracking-wider">
          Quick Access & Operational Tools
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div
            onClick={() => onNavigate("studio")}
            className="p-4 rounded-xl bg-surface border border-border-base hover:border-brand/50 transition-all cursor-pointer space-y-2 group"
          >
            <div className="w-8 h-8 rounded-lg bg-brand/10 text-brand flex items-center justify-center group-hover:scale-105 transition-transform">
              <Subtitles className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-content-primary">AI Subtitle Studio</h4>
              <p className="text-[11px] text-content-secondary mt-0.5">High-speed local speech-to-text</p>
            </div>
          </div>

          <div
            onClick={() => onNavigate("history")}
            className="p-4 rounded-xl bg-surface border border-border-base hover:border-brand/50 transition-all cursor-pointer space-y-2 group"
          >
            <div className="w-8 h-8 rounded-lg bg-surface-elevated text-content-primary flex items-center justify-center group-hover:scale-105 transition-transform">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-content-primary">Local History</h4>
              <p className="text-[11px] text-content-secondary mt-0.5">{history.length} completed local jobs</p>
            </div>
          </div>

          <div
            onClick={() => onNavigate("videos")}
            className="p-4 rounded-xl bg-surface border border-border-base hover:border-brand/50 transition-all cursor-pointer space-y-2 group"
          >
            <div className="flex items-center justify-between">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated text-content-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                <HardDrive className="w-4 h-4" />
              </div>
              <Badge variant="neutral">D3</Badge>
            </div>
            <div>
              <h4 className="text-xs font-bold text-content-primary">Video Library</h4>
              <p className="text-[11px] text-content-secondary mt-0.5">Bunny Stream video picker</p>
            </div>
          </div>

          <div
            onClick={() => onNavigate("curriculum")}
            className="p-4 rounded-xl bg-surface border border-border-base hover:border-brand/50 transition-all cursor-pointer space-y-2 group"
          >
            <div className="flex items-center justify-between">
              <div className="w-8 h-8 rounded-lg bg-surface-elevated text-content-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                <FileText className="w-4 h-4" />
              </div>
              <Badge variant="neutral">D4</Badge>
            </div>
            <div>
              <h4 className="text-xs font-bold text-content-primary">Curriculum Manager</h4>
              <p className="text-[11px] text-content-secondary mt-0.5">Course and lecture bridge</p>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Local Processing Table */}
      <Card noPadding className="overflow-hidden">
        <div className="p-4 border-b border-border-subtle flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand" />
            <h3 className="text-xs font-bold text-content-primary">Recent Local Subtitle Transcriptions</h3>
          </div>
          {history.length > 0 && (
            <button
              onClick={() => onNavigate("history")}
              className="text-xs text-brand hover:underline font-medium"
            >
              View all ({history.length})
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="p-8 text-center">
            <Subtitles className="w-8 h-8 text-content-muted mx-auto mb-2" />
            <p className="text-xs text-content-secondary font-medium">No transcription tasks recorded yet.</p>
            <p className="text-[11px] text-content-muted mt-0.5">
              Drag and drop an audio or video file into the AI Subtitle Studio to get started.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate("studio")}
              className="mt-3.5"
            >
              Open Subtitle Studio
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {history.slice(0, 4).map((entry) => (
              <div
                key={entry.id}
                className="p-3.5 flex items-center justify-between gap-4 hover:bg-surface-elevated/40 transition-colors"
              >
                <div className="min-w-0 flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-brand/10 text-brand flex items-center justify-center shrink-0">
                    <Subtitles className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-content-primary truncate">{entry.filename}</p>
                    <p className="text-[11px] text-content-muted font-mono">
                      {entry.model_used} • {entry.device_used} • {entry.segment_count} cues • {entry.elapsed_seconds.toFixed(1)}s
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  <Badge variant="brand" size="sm">
                    {entry.language_detected.toUpperCase()}
                  </Badge>
                  <span className="font-mono text-[11px] text-content-muted hidden sm:inline">
                    {new Date(entry.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
