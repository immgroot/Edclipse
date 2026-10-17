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
  Terminal,
  Database,
  Trash2,
  AlertTriangle,
  HardDrive,
} from "lucide-react";
import { AppSettings, DesktopSession, DesktopAuthState } from "../types";
import { saveSettings } from "../services/tauri";
import {
  getCurrentEnvironment,
  setCurrentEnvironment,
  DesktopEnvironment,
  checkServerConnectivity,
  ServerConnectivityStatus,
  getServerUrl,
} from "../services/desktopEnvironment";
import { clearVideoCache } from "../services/desktopVideo";
import { refreshDesktopSession } from "../services/desktopAuth";
import { Card, CardHeader } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Select } from "../components/ui/Select";
import { Badge } from "../components/ui/Badge";
import { APP_VERSION, BUILD_ID } from "../version";

export type SettingsTab = "GENERAL" | "CONNECTION" | "STORAGE" | "DEVELOPER";

interface SettingsViewProps {
  settings: AppSettings;
  onUpdateSettings: (newSettings: AppSettings) => void;
  session?: DesktopSession | null;
  onSessionUpdate?: (newSession: DesktopSession | null, newState: DesktopAuthState) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  session,
  onSessionUpdate,
}) => {
  const currentEnv = settings.environment || getCurrentEnvironment();
  const [formData, setFormData] = useState<AppSettings>({
    ...settings,
    environment: currentEnv,
  });
  const [activeTab, setActiveTab] = useState<SettingsTab>("GENERAL");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [cacheClearedSuccess, setCacheClearedSuccess] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerConnectivityStatus | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  // Hide developer settings in production by default (Requirement 14)
  const [showDevTab, setShowDevTab] = useState<boolean>(currentEnv === "development");

  const checkHealth = async (env?: DesktopEnvironment) => {
    setIsPinging(true);
    const target = env || formData.environment || getCurrentEnvironment();
    const url = target === "production" ? "https://edclipse.com" : "http://localhost:3000";
    let res = await checkServerConnectivity(url, 4000, session?.accessToken);

    // If authentication is required and an active refresh token is available,
    // automatically attempt a refresh and re-probe with the refreshed access token
    if (res.state === "AUTHENTICATION_REQUIRED" && session?.refreshToken && !session?.isSimulated) {
      try {
        const refreshed = await refreshDesktopSession(session, url);
        onSessionUpdate?.(refreshed, "AUTHENTICATED");
        res = await checkServerConnectivity(url, 4000, refreshed.accessToken);
      } catch {
        onSessionUpdate?.(session, "SESSION_EXPIRED");
      }
    }

    setServerStatus(res);
    setIsPinging(false);
  };

  useEffect(() => {
    checkHealth();
  }, [formData.environment, session?.accessToken]);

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

  const handleClearCache = () => {
    clearVideoCache();
    setCacheClearedSuccess(true);
    setTimeout(() => setCacheClearedSuccess(false), 3000);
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
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border-subtle">
        <div>
          <h1 className="text-xl font-bold text-content-primary flex items-center gap-2">
            <Sliders className="w-5 h-5 text-brand" />
            <span>Application Settings</span>
          </h1>
          <p className="text-xs text-content-secondary mt-0.5">
            Configure desktop appearance, neural inference accelerators, and backend server connectivity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="neutral">Workstation Preferences</Badge>
        </div>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Settings saved successfully to workstation local configuration.</span>
        </div>
      )}

      {cacheClearedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Video cache and transient buffers cleared successfully.</span>
        </div>
      )}

      {/* Settings Navigation Tabs (Requirement 14) */}
      <div className="flex items-center justify-between border-b border-border-subtle">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("GENERAL")}
            className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer transition-all ${
              activeTab === "GENERAL"
                ? "border-brand text-brand font-bold bg-brand/5"
                : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated"
            }`}
          >
            General & Appearance
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("CONNECTION")}
            className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer transition-all ${
              activeTab === "CONNECTION"
                ? "border-brand text-brand font-bold bg-brand/5"
                : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated"
            }`}
          >
            Account & Connection
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("STORAGE")}
            className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer transition-all ${
              activeTab === "STORAGE"
                ? "border-brand text-brand font-bold bg-brand/5"
                : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated"
            }`}
          >
            Storage & Cloud Integrations
          </button>

          {/* Developer Options Tab (Hidden in Production unless explicitly toggled) */}
          {showDevTab && (
            <button
              type="button"
              onClick={() => setActiveTab("DEVELOPER")}
              className={`px-4 py-2 text-xs font-semibold border-b-2 cursor-pointer transition-all flex items-center gap-1.5 ${
                activeTab === "DEVELOPER"
                  ? "border-amber-500 text-amber-500 font-bold bg-amber-500/5"
                  : "border-transparent text-amber-600/80 hover:text-amber-500 hover:bg-amber-500/5"
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Developer Options</span>
            </button>
          )}
        </div>

        {/* Discreet toggle to expose Developer tab in production if needed */}
        {!showDevTab && (
          <button
            type="button"
            onClick={() => setShowDevTab(true)}
            className="text-[10px] font-mono text-content-muted hover:text-content-secondary px-2 py-1 transition-colors"
            title="Enable advanced development tools"
          >
            + Dev Tools
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: GENERAL & APPEARANCE */}
      {/* ========================================================================= */}
      {activeTab === "GENERAL" && (
        <div className="space-y-6">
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
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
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
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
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
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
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

          {/* Neural Speech-to-Text & Subtitles */}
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

          {/* Privacy & Sandboxing Guarantee */}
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

          {/* Release & Build Metadata Card */}
          <div className="p-4 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs">
            <div>
              <p className="font-semibold text-content-primary">Edclipse Desktop Control Center</p>
              <p className="text-[11px] text-content-muted mt-0.5">Build ID: {BUILD_ID}</p>
            </div>
            <Badge variant="brand">v{APP_VERSION}</Badge>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: ACCOUNT & CONNECTION */}
      {/* ========================================================================= */}
      {activeTab === "CONNECTION" && (
        <div className="space-y-6">
          {/* Server Connection Status Card */}
          <Card className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
              <CardHeader
                title="Server Connection & Status"
                subtitle="Monitors real-time connectivity to Edclipse production APIs and authentication services."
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

            <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-content-muted block">
                  Active Server URL
                </span>
                <p className="font-mono font-bold text-content-primary mt-0.5">
                  {getServerUrl()}
                </p>
              </div>
              <Badge variant="brand">Production Endpoint</Badge>
            </div>
          </Card>

          {/* Cache & Local Buffers */}
          <Card className="space-y-4">
            <CardHeader
              title="Local Cache & Storage Management"
              subtitle="Clear local catalog caches and temporary media buffers without losing saved sessions."
              icon={<Database className="w-4 h-4 text-brand" />}
            />

            <div className="flex items-center justify-between pt-1">
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-content-primary">Video Library Cache</p>
                <p className="text-[11px] text-content-muted">
                  Clears in-memory catalog cache for Bunny Stream Library 763761.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleClearCache}
                leftIcon={<Trash2 className="w-3.5 h-3.5 text-rose-500" />}
              >
                Clear Video Cache
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB: STORAGE & CLOUD INTEGRATIONS (Phase 9 - Universal Resource Manager)  */}
      {/* ========================================================================= */}
      {activeTab === "STORAGE" && (
        <div className="space-y-6 text-xs">
          {/* Storage Provider Status Card */}
          <Card className="space-y-4">
            <CardHeader
              title="Educational Resource Storage Provider"
              subtitle="Private cloud storage infrastructure for course PDFs, code, notes, and archives."
              icon={<Database className="w-4 h-4 text-brand" />}
            />

            <div className="p-4 rounded-xl bg-surface-elevated border border-border-base space-y-3">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-content-primary">Bunny.net Edge Storage</span>
                    <Badge variant="warning" className="border-amber-500/30 text-amber-400 bg-amber-500/10">
                      Standby Mode (Pending Owner Approval)
                    </Badge>
                  </div>
                  <p className="text-[11px] text-content-muted">
                    Object storage tier: Standard HDD ($0.01 / GB / month) with Edge CDN acceleration.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border-subtle">
                <div className="p-2.5 rounded-lg bg-surface">
                  <span className="text-[10px] text-content-muted uppercase font-mono">Primary Storage Region</span>
                  <p className="font-semibold text-content-primary mt-0.5">Falkenstein, Germany (EU)</p>
                  <p className="text-[10px] text-content-muted">Direct high-throughput fiber to South Asia</p>
                </div>
                <div className="p-2.5 rounded-lg bg-surface">
                  <span className="text-[10px] text-content-muted uppercase font-mono">CDN Edge PoPs</span>
                  <p className="font-semibold text-content-primary mt-0.5">119+ PoPs Globally</p>
                  <p className="text-[10px] text-emerald-400 font-mono">Karachi, Lahore, Mumbai, Delhi</p>
                </div>
                <div className="p-2.5 rounded-lg bg-surface">
                  <span className="text-[10px] text-content-muted uppercase font-mono">Security & Access</span>
                  <p className="font-semibold text-content-primary mt-0.5">SHA-256 Token Auth</p>
                  <p className="text-[10px] text-content-muted">Expiring cryptographic signed links</p>
                </div>
              </div>
            </div>
          </Card>

          {/* Current Staged Resources & Quotas */}
          <Card className="space-y-4">
            <CardHeader
              title="Usage Estimates & Resource Governance"
              subtitle="Current course library footprint and platform cost safeguards."
              icon={<HardDrive className="w-4 h-4 text-emerald-400" />}
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                <span className="text-[10px] text-content-muted uppercase font-mono">Staged Standby Files</span>
                <p className="text-base font-bold text-content-primary mt-0.5 font-mono">70 Files</p>
                <span className="text-[10px] text-amber-400 font-mono">Local Disk Quarantine</span>
              </div>
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                <span className="text-[10px] text-content-muted uppercase font-mono">Total Staged Volume</span>
                <p className="text-base font-bold text-content-primary mt-0.5 font-mono">5.49 MB</p>
                <span className="text-[10px] text-content-muted font-mono">5,754,538 bytes</span>
              </div>
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                <span className="text-[10px] text-content-muted uppercase font-mono">Storage Cost at Rest</span>
                <p className="text-base font-bold text-emerald-400 mt-0.5 font-mono">$0.000055/mo</p>
                <span className="text-[10px] text-content-muted font-mono">$0.01 / GB rate</span>
              </div>
              <div className="p-3 rounded-xl bg-surface-elevated border border-border-base">
                <span className="text-[10px] text-content-muted uppercase font-mono">Est. Monthly Bandwidth</span>
                <p className="text-base font-bold text-emerald-400 mt-0.5 font-mono">&lt; $0.02 / mo</p>
                <span className="text-[10px] text-content-muted font-mono">100 complete downloads</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-content-primary">
                <span>Platform Safety Safeguards</span>
                <Badge variant="success" className="border-emerald-500/30 text-emerald-400">Strictly Enforced</Badge>
              </div>
              <ul className="space-y-1 text-[11px] text-content-muted list-disc list-inside">
                <li>Maximum single file upload limit: <strong>150 MB</strong> (PDFs, Archives).</li>
                <li>Executable blocking: MZ, ELF, and Mach-O headers are strictly rejected.</li>
                <li>Archive decompression safety: Zip-Slip traversal and Zip-Bomb limits enforced.</li>
                <li>Billable provisioning gate: Paid storage creation requires explicit platform owner authorization.</li>
              </ul>
            </div>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: DEVELOPER OPTIONS (Requirement 14 - Separated and Protected) */}
      {/* ========================================================================= */}
      {activeTab === "DEVELOPER" && showDevTab && (
        <div className="space-y-6">
          <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Developer & Internal Testing Tools</span>
            </div>
            <button
              onClick={() => {
                setShowDevTab(false);
                setActiveTab("GENERAL");
              }}
              className="text-amber-500 hover:text-amber-300 text-[11px]"
            >
              Hide Dev Options
            </button>
          </div>

          <Card className="space-y-4">
            <CardHeader
              title="Environment Switcher"
              subtitle="Toggle between live production server and local staging backend."
              icon={<Terminal className="w-4 h-4 text-amber-500" />}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => handleEnvironmentChange("production")}
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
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
                    Connects to the live Edclipse platform. Real OAuth 2.0 PKCE, RBAC 4.0, and registered workstations.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleEnvironmentChange("development")}
                className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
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
                    Connects to local Next.js development server. Enables test simulation presets and offline dev.
                  </p>
                </div>
              </button>
            </div>
          </Card>
        </div>
      )}

      {/* Action Footer */}
      <div className="flex items-center justify-between pt-4 border-t border-border-subtle">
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
