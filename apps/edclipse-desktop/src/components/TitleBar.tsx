import React from "react";
import {
  Sun,
  Moon,
  RefreshCw,
  Search,
  Globe,
  LogOut,
  Minus,
  Square,
  X,
} from "lucide-react";
import { HardwareInfo, ActiveView, DesktopSession } from "../types";
import { getEnvironmentConfig } from "../services/desktopEnvironment";
import { APP_VERSION } from "../version";
import { AdminQuickNav } from "./AdminQuickNav";
import { DesktopSymbol } from "./brand/DesktopLogo";
import { minimizeWindow, toggleMaximizeWindow, closeWindow } from "../services/tauri";

interface TitleBarProps {
  activeView: ActiveView;
  hardware: HardwareInfo | null;
  onRefreshHardware: () => void;
  isRefreshing: boolean;
  theme: "dark" | "light" | "system";
  onToggleTheme: () => void;
  session: DesktopSession | null;
  onOpenSearch?: () => void;
  onOpenAuth?: () => void;
  onSignOut?: () => void;
}

const VIEW_BREADCRUMBS: Record<ActiveView, { section: string; page: string }> = {
  overview: { section: "HOME", page: "Overview" },
  activity: { section: "HOME", page: "Activity Stream" },
  studio: { section: "CONTENT", page: "AI Subtitle Studio" },
  history: { section: "CONTENT", page: "Local History" },
  models: { section: "CONTENT", page: "Model Manager" },
  videos: { section: "CONTENT", page: "Video Library (Phase D3)" },
  workspace: { section: "CONTENT", page: "Course Workspace (Phase D3.4)" },
  queue: { section: "CONTENT", page: "Subtitle Batch Queue" },
  curriculum: { section: "CONTENT", page: "Curriculum Manager (Phase D4)" },
  importer: { section: "CONTENT MANAGEMENT", page: "Smart Course Importer (Phase D3.5)" },
  students: { section: "MANAGEMENT", page: "Students (Proposed)" },
  payments: { section: "ADMINISTRATION", page: "Payments & Invoices (SSO)" },
  reconciliation: { section: "ADMINISTRATION", page: "Bank Reconciliation" },
  dlq: { section: "ADMINISTRATION", page: "Payment DLQ" },
  support: { section: "ADMINISTRATION", page: "Support Desk (SSO)" },
  "access-matrix": { section: "ADMINISTRATION", page: "Access Matrix (SSO)" },
  health: { section: "ADMINISTRATION", page: "System Health (SSO)" },
  auth: { section: "ADMINISTRATION", page: "Staff & Identity" },
  audit: { section: "ADMINISTRATION", page: "Security Audit Trail (SSO)" },
  hardware: { section: "SYSTEM", page: "Hardware & Resources" },
  settings: { section: "SYSTEM", page: "Application Settings" },
  roadmap: { section: "SYSTEM", page: "Product Roadmap" },
  about: { section: "SYSTEM", page: "About & Credits" },
};

export const TitleBar: React.FC<TitleBarProps> = ({
  activeView,
  hardware,
  onRefreshHardware,
  isRefreshing,
  theme,
  onToggleTheme,
  session,
  onOpenSearch,
  onOpenAuth,
  onSignOut,
}) => {
  const isGpu = Boolean(hardware?.gpu_detected && hardware?.gpu_verified);
  const [envConfig, setEnvConfig] = React.useState(getEnvironmentConfig());
  const [currentTime, setCurrentTime] = React.useState(Date.now());

  React.useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const isExpired = Boolean(session?.expiresAt && currentTime > session.expiresAt);
  const isAuthenticated = Boolean(session?.accessToken && !isExpired);
  const isSimulated = Boolean(session?.isSimulated);

  React.useEffect(() => {
    const handleEnvChange = () => {
      setEnvConfig(getEnvironmentConfig());
    };
    window.addEventListener("edclipse:environment-changed", handleEnvChange);
    window.addEventListener("storage", handleEnvChange);
    return () => {
      window.removeEventListener("edclipse:environment-changed", handleEnvChange);
      window.removeEventListener("storage", handleEnvChange);
    };
  }, []);

  const breadcrumb = VIEW_BREADCRUMBS[activeView] || { section: "EDCLIPSE", page: "Desktop" };

  // Dynamic hardware label (Never hardcodes specific GPU model as universal requirement)
  const hardwareLabel = isGpu
    ? `${hardware?.gpu_name || "NVIDIA GPU"} (CUDA float16)`
    : hardware?.cpu_model
    ? `${hardware.cpu_model} (CPU int8)`
    : "CPU Engine (int8)";

  return (
    <header
      data-tauri-drag-region
      className="h-12 border-b border-border-base bg-[#f4f4f5] dark:bg-[#0d0d14] px-3.5 flex items-center justify-between shrink-0 select-none transition-colors duration-150 z-30"
    >
      {/* Left: Brand Symbol, Title & Dynamic Breadcrumb */}
      <div data-tauri-drag-region className="flex items-center gap-3 min-w-0 pointer-events-auto">
        <div data-tauri-drag-region className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-purple-500/20 text-purple-400 flex items-center justify-center">
            <DesktopSymbol className="w-3.5 h-3.5" />
          </div>
          <span data-tauri-drag-region className="text-xs font-bold tracking-wider font-mono text-content-primary">
            EDCLIPSE DESKTOP
          </span>
        </div>
        <span className="text-content-muted text-xs">•</span>
        <div data-tauri-drag-region className="flex items-center gap-1.5 text-xs truncate">
          <span data-tauri-drag-region className="text-[11px] font-bold text-content-muted tracking-wider uppercase font-mono hidden sm:inline">
            {breadcrumb.section}
          </span>
          <span className="text-content-muted text-xs hidden sm:inline">/</span>
          <span data-tauri-drag-region className="font-semibold text-purple-600 dark:text-purple-400 truncate">
            {breadcrumb.page}
          </span>
        </div>
      </div>

      {/* Middle: System Heartbeat & Hardware Pill */}
      <div className="hidden lg:flex items-center gap-3 pointer-events-auto">
        {/* Connection Beacon */}
        {isAuthenticated ? (
          isSimulated ? (
            <div
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 dark:bg-amber-500/10 text-amber-900 dark:text-amber-400 border border-amber-500/30 text-[11px] font-mono cursor-pointer hover:bg-amber-500/25 transition-colors"
              title="Simulated Dev Staff Session"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              <span>SIMULATION (UNVERIFIED)</span>
            </div>
          ) : (
            <div
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-400 border border-emerald-500/30 text-[11px] font-mono cursor-pointer hover:bg-emerald-500/25 transition-colors"
              title="Verified Staff Connection (Watchdog 60s active)"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>ONLINE (WATCHDOG 60s)</span>
            </div>
          )
        ) : session?.accessToken && isExpired ? (
          <div
            onClick={onOpenAuth}
            className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 dark:bg-rose-500/10 text-rose-900 dark:text-rose-400 border border-rose-500/30 text-[11px] font-mono cursor-pointer hover:bg-rose-500/25 transition-colors"
            title="Session expired"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            <span>SESSION EXPIRED</span>
          </div>
        ) : (
          <div
            onClick={onOpenAuth}
            className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-elevated text-content-secondary border border-border-base text-[11px] font-mono cursor-pointer hover:bg-surface-elevated/80 transition-colors"
            title="Offline Local Studio Mode"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-content-muted" />
            <span>OFFLINE (LOCAL WORKSPACE SAFE)</span>
          </div>
        )}

        {/* Dynamic Inference Hardware Pill */}
        <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/15 dark:bg-purple-500/10 text-purple-900 dark:text-purple-300 border border-purple-500/30 text-[11px] font-mono">
          <span className={`w-1.5 h-1.5 rounded-full ${isGpu ? "bg-purple-400 animate-pulse" : "bg-amber-400"}`} />
          <span className="truncate max-w-[220px]" title={hardwareLabel}>
            {hardwareLabel}
          </span>
          <button
            onClick={onRefreshHardware}
            disabled={isRefreshing}
            className="text-content-muted hover:text-content-primary transition-colors ml-0.5"
            title="Refresh hardware status"
          >
            <RefreshCw className={`w-2.5 h-2.5 ${isRefreshing ? "animate-spin text-purple-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Right: Actions, Identity, Controls & Windows Buttons */}
      <div className="flex items-center gap-2 pointer-events-auto">
        {/* Global Search Button (Ctrl+K) */}
        {onOpenSearch && (
          <button
            onClick={onOpenSearch}
            className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-surface-elevated hover:bg-surface text-content-primary border border-border-base text-xs transition-colors"
            title="Global Quick Search (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-content-muted" />
            <span className="text-[11px]">Jump...</span>
            <kbd className="px-1.5 py-0.2 text-[9px] font-mono text-content-muted bg-surface-subtle rounded border border-border-base">
              Ctrl+K
            </kbd>
          </button>
        )}

        {/* Target Environment Badge */}
        <div
          onClick={onOpenAuth}
          className={`hidden xl:flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-mono font-semibold cursor-pointer border transition-colors ${
            envConfig.isProduction
              ? "bg-blue-500/10 border-blue-500/30 text-blue-300 hover:bg-blue-500/20"
              : "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
          }`}
          title={`Target Server: ${envConfig.label} (${envConfig.serverUrl}) - Click to configure`}
        >
          <Globe className="w-3 h-3 shrink-0" />
          <span>{envConfig.badgeLabel}</span>
        </div>

        {/* Admin Quick Nav SSO Bridge */}
        {isAuthenticated && (
          <AdminQuickNav session={session} onOpenAuth={onOpenAuth} />
        )}

        {/* Staff Profile Pill */}
        {isAuthenticated && session?.user ? (
          <div
            onClick={onOpenAuth}
            className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 border border-purple-500/30 text-purple-900 dark:text-purple-300 text-xs cursor-pointer hover:bg-purple-200 dark:hover:bg-purple-900/60 transition"
            title={`${session.user.name} (${session.user.role})`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
            <span className="font-medium text-[11px] truncate max-w-[130px]">{session.user.name}</span>
          </div>
        ) : null}

        {/* Version Badge */}
        <span className="hidden 2xl:inline-flex items-center px-1.5 py-0.5 rounded bg-surface-elevated border border-border-base text-[10px] font-mono text-content-muted">
          v{APP_VERSION}
        </span>

        {/* Explicit Sign Out Trigger */}
        {isAuthenticated && onSignOut && (
          <button
            onClick={onSignOut}
            className="p-1.5 rounded-lg bg-surface-elevated hover:bg-rose-500/20 text-content-muted hover:text-rose-500 border border-border-base hover:border-rose-500/30 transition-colors cursor-pointer"
            title="Sign Out of Edclipse Desktop"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Theme Toggle Button */}
        <button
          onClick={onToggleTheme}
          className="p-1.5 rounded-lg bg-surface-elevated hover:bg-surface text-content-muted hover:text-content-primary border border-border-base transition-colors cursor-pointer"
          title={`Switch Theme (Current: ${theme})`}
        >
          {theme === "dark" ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-violet-500" />}
        </button>

        {/* Windows 11 Native Frameless Window Buttons */}
        <div className="flex items-center ml-1 border-l border-border-base pl-1.5">
          <button
            onClick={minimizeWindow}
            className="w-7 h-7 flex items-center justify-center hover:bg-surface-elevated text-content-muted hover:text-content-primary rounded transition"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={toggleMaximizeWindow}
            className="w-7 h-7 flex items-center justify-center hover:bg-surface-elevated text-content-muted hover:text-content-primary rounded transition"
            title="Maximize / Restore"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={closeWindow}
            className="w-7 h-7 flex items-center justify-center hover:bg-rose-600 hover:text-white text-content-muted rounded transition"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
