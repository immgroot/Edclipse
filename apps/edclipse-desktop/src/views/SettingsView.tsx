import React, { useState, useEffect } from "react";
import {
  Shield,
  Sliders,
  Save,
  CheckCircle2,
  Lock,
  Sun,
  Moon,
  Laptop,
  RotateCcw,
  Globe,
  Server,
  RefreshCw,
} from "lucide-react";
import { AppSettings } from "../types";
import { saveSettings } from "../services/tauri";
import {
  getCurrentEnvironment,
  setCurrentEnvironment,
  DesktopEnvironment,
  checkServerConnectivity,
  ServerConnectivityStatus,
} from "../services/desktopEnvironment";
import { clearVideoCache } from "../services/desktopVideo";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Select } from "../components/ui/Select";
import { Badge } from "../components/ui/Badge";

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const [formData, setFormData] = useState<AppSettings>({
    ...settings,
    environment: settings.environment || getCurrentEnvironment(),
  });
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerConnectivityStatus | null>(null);
  const [isPinging, setIsPinging] = useState(false);

  const checkHealth = async (env?: DesktopEnvironment) => {
    setIsPinging(true);
    const target = env || formData.environment || getCurrentEnvironment();
    const url = target === "production" ? "https://edclipse.com" : "http://localhost:3000";
    const res = await checkServerConnectivity(url);
    setServerStatus(res);
    setIsPinging(false);
  };

  useEffect(() => {
    checkHealth();
  }, [formData.environment]);

  const handleEnvironmentChange = (env: DesktopEnvironment) => {
    clearVideoCache();
    setCurrentEnvironment(env);
    const updated: AppSettings = { ...formData, environment: env };
    setFormData(updated);
    onUpdateSettings(updated);
    checkHealth(env);
  };


  const handleSave = async () => {
    await saveSettings(formData);
    onUpdateSettings(formData);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleThemeChange = (newTheme: "dark" | "light" | "system") => {
    const updated = { ...formData, theme: newTheme };
    setFormData(updated);
    onUpdateSettings(updated);
  };

  const handleResetDefaults = () => {
    const defaults: AppSettings = {
      default_model: "tiny",
      default_device: "auto",
      default_compute_type: "default",
      cpu_thread_limit: 8,
      default_export_format: "vtt",
      theme: "dark",
      enable_gpu: true,
      auto_scroll_cues: true,
      environment: "production",
    };
    setFormData(defaults);
    onUpdateSettings(defaults);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <h1 className="text-xl font-bold text-content-primary flex items-center gap-2">
            <Sliders className="w-5 h-5 text-brand" />
            <span>Application Settings</span>
          </h1>
          <p className="text-xs text-content-secondary mt-0.5">
            Configure desktop interface appearance, neural inference parameters, and workstation resource limits.
          </p>
        </div>

        <Badge variant="neutral">Local Storage</Badge>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Settings saved successfully to workstation local configuration.</span>
        </div>
      )}

      {/* Theme & Interface Appearance Card */}
      <Card className="space-y-4">
        <CardHeader
          title="User Interface & Theme"
          subtitle="Choose your preferred color theme for high-contrast day or low-fatigue night work."
          icon={<Sun className="w-4 h-4 text-amber-500" />}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            onClick={() => handleThemeChange("dark")}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
              formData.theme === "dark"
                ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
            }`}
          >
            <Moon className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-bold text-content-primary">Dark Theme</p>
              <p className="text-[11px] text-content-muted mt-0.5 leading-snug">
                Deep black zinc surfaces designed for focused working sessions.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleThemeChange("light")}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
              formData.theme === "light"
                ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
            }`}
          >
            <Sun className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
            <div>
              <p className="text-xs font-bold text-content-primary">Light Theme</p>
              <p className="text-[11px] text-content-muted mt-0.5 leading-snug">
                Clean daylight slate surfaces with crisp typography and contrast.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleThemeChange("system")}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
              formData.theme === "system"
                ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
            }`}
          >
            <Laptop className="w-4 h-4 mt-0.5 shrink-0 text-sky-500" />
            <div>
              <p className="text-xs font-bold text-content-primary">System Match</p>
              <p className="text-[11px] text-content-muted mt-0.5 leading-snug">
                Automatically synchronize with your Windows OS dark/light mode.
              </p>
            </div>
          </button>
        </div>
      </Card>

      {/* Target Server Environment Card */}
      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
          <CardHeader
            title="Server Environment & Connectivity"
            subtitle="Configure target backend for staff synchronization, RBAC validation, and video services."
            icon={<Globe className="w-4 h-4 text-brand" />}
          />
          <div className="flex items-center gap-2">
            {serverStatus && (() => {
              let color = "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300";
              let dot = "bg-rose-500";
              let text = "OFFLINE / UNREACHABLE";

              if (serverStatus.state === "CONNECTED") {
                color = "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300";
                dot = "bg-emerald-500";
                text = `CONNECTED (${serverStatus.latencyMs}ms)`;
              } else if (serverStatus.state === "AUTHENTICATION_REQUIRED") {
                color = "bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300";
                dot = "bg-sky-500";
                text = `AUTH REQUIRED (${serverStatus.latencyMs}ms)`;
              } else if (serverStatus.state === "SERVER_REACHABLE") {
                color = "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300";
                dot = "bg-emerald-500";
                text = `ONLINE (${serverStatus.latencyMs}ms)`;
              } else if (serverStatus.state === "PERMISSION_DENIED") {
                color = "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300";
                dot = "bg-amber-500";
                text = `RESTRICTED (${serverStatus.latencyMs}ms)`;
              } else if (serverStatus.state === "INCOMPATIBLE_SERVER") {
                color = "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300";
                dot = "bg-amber-500";
                text = "INCOMPATIBLE SERVER";
              }

              return (
                <span className={`flex items-center gap-1.5 text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border ${color}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                  <span>{text}</span>
                </span>
              );
            })()}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => checkHealth()}
              isLoading={isPinging}
              leftIcon={<RefreshCw className={`w-3 h-3 ${isPinging ? "animate-spin" : ""}`} />}
            >
              Ping Server
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => handleEnvironmentChange("production")}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
              formData.environment === "production"
                ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
            }`}
          >
            <Globe className="w-4 h-4 mt-0.5 shrink-0 text-blue-500" />
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-content-primary">Production (Live)</p>
                <Badge variant={formData.environment === "production" ? "brand" : "neutral"}>
                  https://edclipse.com
                </Badge>
              </div>
              <p className="text-[11px] text-content-muted leading-snug">
                Connects to the live Edclipse platform. Enforces real staff authentication, RBAC 4.0, and registered workstations.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleEnvironmentChange("development")}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all ${
              formData.environment === "development"
                ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
            }`}
          >
            <Server className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-content-primary">Local Staging (Dev)</p>
                <Badge variant={formData.environment === "development" ? "brand" : "neutral"}>
                  http://localhost:3000
                </Badge>
              </div>
              <p className="text-[11px] text-content-muted leading-snug">
                Connects to local Next.js development server. Enables test simulation presets and offline hermetic development.
              </p>
            </div>
          </button>
        </div>
      </Card>

      {/* Inference & Accelerator Defaults Card */}
      <Card className="space-y-4">
        <CardHeader
          title="Neural Speech-to-Text Defaults"
          subtitle="Set default model weights, accelerator preferences, and CPU threading."
          icon={<Sliders className="w-4 h-4 text-brand" />}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <Select
            label="Default Neural Model"
            value={formData.default_model}
            onChange={(e) => setFormData({ ...formData, default_model: e.target.value })}
            options={[
              { value: "tiny", label: "Tiny (75 MB - Fastest)" },
              { value: "base", label: "Base (145 MB - Balanced)" },
              { value: "small", label: "Small (485 MB - Recommended Daily)" },
              { value: "medium", label: "Medium (1.5 GB - Technical/Accented)" },
              { value: "large-v3", label: "Large-v3 (3.1 GB - State of the Art)" },
            ]}
          />

          <Select
            label="Preferred Compute Accelerator"
            value={formData.default_device}
            onChange={(e) => setFormData({ ...formData, default_device: e.target.value })}
            options={[
              { value: "auto", label: "Auto-Detect (Prioritize NVIDIA Dedicated GPU)" },
              { value: "cuda", label: "NVIDIA Dedicated GPU (CUDA float16)" },
              { value: "cpu", label: "Host Central Processor (CPU int8)" },
            ]}
          />

          <Select
            label="Default Export Format"
            value={formData.default_export_format}
            onChange={(e) =>
              setFormData({ ...formData, default_export_format: e.target.value as "vtt" | "srt" })
            }
            options={[
              { value: "vtt", label: "Standard WebVTT (.vtt) - LMS Default" },
              { value: "srt", label: "SubRip Subtitle (.srt)" },
            ]}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-content-primary">
              <span>CPU Execution Thread Ceiling</span>
              <span className="font-mono text-content-secondary">{formData.cpu_thread_limit} Threads</span>
            </div>
            <input
              type="range"
              min={1}
              max={32}
              value={formData.cpu_thread_limit}
              onChange={(e) => setFormData({ ...formData, cpu_thread_limit: parseInt(e.target.value) })}
              className="w-full accent-brand mt-2 cursor-pointer"
            />
            <p className="text-[11px] text-content-muted">
              Limits thread allocation when falling back to host CPU processing.
            </p>
          </div>
        </div>
      </Card>

      {/* Privacy & Zero-Cloud Boundary Card */}
      <Card variant="subtle" className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-content-primary flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-500" />
            <span>Workstation Privacy & Resource Isolation Guarantee</span>
          </span>
          <Badge variant="success" dot>
            ENFORCED
          </Badge>
        </div>

        <div className="space-y-2 text-xs text-content-secondary">
          <div className="p-3 rounded-xl bg-surface border border-border-base flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-content-primary">Strict Filesystem Sandboxing</p>
              <p className="text-[11px] text-content-muted leading-relaxed">
                Edclipse Desktop never scans personal folders (Documents, Desktop, Downloads). Only media files explicitly picked through the native Windows file dialog or drag-and-drop are accessed.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-surface border border-border-base flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-content-primary">Zero Background Inferences</p>
              <p className="text-[11px] text-content-muted leading-relaxed">
                Local AI processes exclusively when commanded by you. The application does not register Windows startup hooks, background daemons, or unverified telemetry.
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Action Footer */}
      <div className="flex items-center justify-between pt-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleResetDefaults}
          leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
        >
          Reset to Factory Defaults
        </Button>

        <Button
          variant="primary"
          size="md"
          onClick={handleSave}
          leftIcon={<Save className="w-4 h-4" />}
        >
          Save Application Preferences
        </Button>
      </div>
    </div>
  );
};
