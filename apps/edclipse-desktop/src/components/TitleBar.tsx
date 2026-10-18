import React from "react";
import { Sun, Moon, Shield, RefreshCw, Search, ShieldCheck, Globe, AlertTriangle, LogOut } from "lucide-react";
import { HardwareInfo, ActiveView, DesktopSession } from "../types";
import { getEnvironmentConfig } from "../services/desktopEnvironment";
import { APP_VERSION } from "../version";
import { AdminQuickNav } from "./AdminQuickNav";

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
  students: { section: "MANAGEMENT", page: "Students (Future)" },
  payments: { section: "ADMINISTRATION", page: "Payments & Invoices (SSO)" },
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
  const isGpu = hardware?.gpu_detected && hardware?.gpu_verified;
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

  return (
    <header className="h-14 border-b border-border-base bg-surface px-4 flex items-center justify-between shrink-0 select-none transition-colors duration-150">
      {/* Left: Window Title & Dynamic Breadcrumb */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-[11px] font-bold text-content-muted tracking-wider uppercase font-mono">
          {breadcrumb.section}
        </span>
        <span className="text-content-muted text-xs">/</span>
        <span className="text-xs font-semibold text-content-primary truncate">
          {breadcrumb.page}
        </span>
      </div>

      {/* Middle/Right: Actions & Status Pills */}
      <div className="flex items-center gap-2.5">
        {/* Global Search Button */}
        {onOpenSearch && (
          <button
            onClick={onOpenSearch}
            className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-elevated hover:bg-surface-subtle text-content-secondary hover:text-content-primary border border-border-base text-xs transition-colors"
            title="Global Quick Search (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-content-muted" />
            <span>Search modules & cues...</span>
            <kbd className="px-1.5 py-0.5 text-[9px] font-mono text-content-muted bg-surface rounded border border-border-base">
              Ctrl+K
            </kbd>
          </button>
        )}

        {/* Target Environment Badge */}
        <div
          onClick={onOpenAuth}
          className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10px] font-mono font-semibold cursor-pointer border transition-colors ${
            envConfig.isProduction
              ? "bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
              : "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20"
          }`}
          title={`Target Server: ${envConfig.label} (${envConfig.serverUrl}) - Click to configure`}
        >
          <Globe className="w-3 h-3 shrink-0" />
          <span>{envConfig.badgeLabel}</span>
        </div>

        {/* Hardware Status Pill */}
        <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-surface-elevated border border-border-base text-[11px] font-mono">
          <span className={`w-1.5 h-1.5 rounded-full ${isGpu ? "bg-emerald-500" : "bg-amber-500"}`} />
          <span className="text-content-primary font-medium">
            {isGpu ? "RTX 5080 (CUDA float16)" : "Ryzen 9 (CPU int8)"}
          </span>
          <button
            onClick={onRefreshHardware}
            disabled={isRefreshing}
            className="text-content-muted hover:text-content-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded transition-colors ml-0.5"
            title="Refresh hardware status"
          >
            <RefreshCw className={`w-3 h-3 ${isRefreshing ? "animate-spin text-amber-500" : ""}`} />
          </button>
        </div>

        {/* Admin Quick Nav SSO Bridge (When staff is authenticated) */}
        {isAuthenticated && (
          <AdminQuickNav session={session} onOpenAuth={onOpenAuth} />
        )}

        {/* Security / Connection Pill with Truth-in-UI */}
        {isAuthenticated ? (
          isSimulated ? (
            <div
              onClick={onOpenAuth}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[10px] font-mono font-semibold cursor-pointer hover:bg-amber-500/20 transition-colors"
              title="Simulated Dev Staff Session (Unverified against live backend)"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Dev Simulation (Unverified)</span>
            </div>
          ) : (
            <div
              onClick={onOpenAuth}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-[10px] font-mono font-semibold cursor-pointer hover:bg-emerald-500/20 transition-colors"
              title="Verified Staff Connection with Server-Authoritative RBAC"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Staff Connected</span>
            </div>
          )
        ) : session?.accessToken && isExpired ? (
          <div
            onClick={onOpenAuth}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[10px] font-mono font-semibold cursor-pointer hover:bg-amber-500/20 transition-colors"
            title="Staff Session Expired — Click to reconnect"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Session Expired</span>
          </div>
        ) : (
          <div
            onClick={onOpenAuth}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-surface-elevated border border-border-base text-content-secondary text-[10px] font-mono cursor-pointer hover:bg-surface-subtle transition-colors"
            title="Signed out / Offline Local Studio Mode"
          >
            <Shield className="w-3 h-3 text-emerald-500" />
            <span>Offline Private</span>
          </div>
        )}

        {/* Version Badge */}
        <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-md bg-surface-elevated border border-border-base text-[10px] font-mono text-content-tertiary">
          v{APP_VERSION}
        </span>

        {/* Explicit Sign Out Trigger */}
        {isAuthenticated && onSignOut && (
          <button
            onClick={onSignOut}
            className="p-2 rounded-xl bg-surface-elevated hover:bg-rose-500/10 text-content-secondary hover:text-rose-400 border border-border-base hover:border-rose-500/30 transition-colors cursor-pointer"
            title="Sign Out of Edclipse Desktop"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}

        {/* Theme Toggle Button */}
        <button
          onClick={onToggleTheme}
          className="p-2 rounded-xl bg-surface-elevated hover:bg-surface-subtle text-content-secondary hover:text-content-primary border border-border-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors cursor-pointer"
          title={`Switch Theme (Current: ${theme})`}
        >
          {theme === "dark" ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-violet-500" />}
        </button>
      </div>
    </header>
  );
};
