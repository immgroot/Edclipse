import React, { useState, useEffect, useCallback, Suspense, lazy } from "react";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { OverviewView } from "./views/OverviewView";

// Safe route-level lazy loading for heavy views
const ActivityView = lazy(() => import("./views/ActivityView").then(m => ({ default: m.ActivityView })));
const SubtitleStudioView = lazy(() => import("./views/SubtitleStudioView").then(m => ({ default: m.SubtitleStudioView })));
const SubtitleQueueView = lazy(() => import("./views/SubtitleQueueView").then(m => ({ default: m.SubtitleQueueView })));
const ModelManagerView = lazy(() => import("./views/ModelManagerView").then(m => ({ default: m.ModelManagerView })));
const LocalHistoryView = lazy(() => import("./views/LocalHistoryView").then(m => ({ default: m.LocalHistoryView })));
const HardwareStatusView = lazy(() => import("./views/HardwareStatusView").then(m => ({ default: m.HardwareStatusView })));
const SettingsView = lazy(() => import("./views/SettingsView").then(m => ({ default: m.SettingsView })));
const RoadmapView = lazy(() => import("./views/RoadmapView").then(m => ({ default: m.RoadmapView })));
const AboutView = lazy(() => import("./views/AboutView").then(m => ({ default: m.AboutView })));
const StaffAuthView = lazy(() => import("./views/StaffAuthView").then(m => ({ default: m.StaffAuthView })));
const VideoLibraryView = lazy(() => import("./views/VideoLibraryView").then(m => ({ default: m.VideoLibraryView })));
const CourseWorkspaceView = lazy(() => import("./views/CourseWorkspaceView").then(m => ({ default: m.CourseWorkspaceView })));
const SmartCourseImporterView = lazy(() => import("./views/SmartCourseImporterView").then(m => ({ default: m.SmartCourseImporterView })));
const CurriculumEditorView = lazy(() => import("./views/CurriculumEditorView").then(m => ({ default: m.CurriculumEditorView })));
const AdminPortalBridgeView = lazy(() => import("./views/AdminPortalBridgeView").then(m => ({ default: m.AdminPortalBridgeView })));
const SupportDeskView = lazy(() => import("./views/SupportDeskView").then(m => ({ default: m.SupportDeskView })));
const PaymentsLedgerView = lazy(() => import("./views/PaymentsLedgerView").then(m => ({ default: m.PaymentsLedgerView })));
const ReconciliationView = lazy(() => import("./views/ReconciliationView").then(m => ({ default: m.ReconciliationView })));
const DLQManagerView = lazy(() => import("./views/DLQManagerView").then(m => ({ default: m.DLQManagerView })));
const AccessMatrixView = lazy(() => import("./views/AccessMatrixView").then(m => ({ default: m.AccessMatrixView })));
const AuditLogExplorerView = lazy(() => import("./views/AuditLogExplorerView").then(m => ({ default: m.AuditLogExplorerView })));
import { PlaceholderView } from "./components/ui/PlaceholderView";
import { Modal } from "./components/ui/Modal";
import { SearchInput } from "./components/ui/SearchInput";
import {
  ActiveView,
  HardwareInfo,
  WhisperModelItem,
  HistoryEntry,
  AppSettings,
  DesktopSession,
  DesktopAuthState,
  WorkspaceVideoContext,
} from "./types";
import {
  probeHardware,
  listModels,
  loadHistory,
  loadSettings,
  saveSettings,
  clearHistory,
  cancelTranscription,
} from "./services/tauri";
import { PermissionDeniedState } from "./components/ui/PermissionDeniedState";
import {
  loadSecureSession,
  clearSecureSession,
  refreshDesktopSession,
  cancelActiveSessionRefresh,
  validateDesktopSession,
  logoutDesktopSession,
  MOCK_STAFF_PROFILE,
  MOCK_DEVICE_INFO,
  MOCK_STAFF_CAPABILITIES,
} from "./services/desktopAuth";
import { getServerUrl } from "./services/desktopEnvironment";
import { abortAllDesktopRequests } from "./services/desktopHttp";
import { startDesktopEventStream, stopDesktopEventStream } from "./services/desktopEvents";
import { LockedWelcomeScreen } from "./components/auth/LockedWelcomeScreen";
import { clearVideoCache } from "./services/desktopVideo";
import { ArrowRight, Subtitles, ShieldCheck, Activity, Cpu, Settings, Video, FolderTree, ListOrdered, LifeBuoy, CreditCard, Layers } from "lucide-react";

const ViewLoadingFallback: React.FC = () => (
  <div className="flex-1 flex flex-col items-center justify-center p-12 space-y-3 min-h-[300px]">
    <div className="w-8 h-8 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
    <span className="text-xs font-medium text-content-tertiary">Loading module...</span>
  </div>
);

export const DEFAULT_MODELS: WhisperModelItem[] = [
  {
    name: "tiny",
    size_mb: 75,
    actual_size_mb: 74.6,
    vram_req_mb: 500,
    speed: "10x",
    description: "Ultra-fast preview, lowest resource footprint",
    is_installed: true,
  },
  {
    name: "base",
    size_mb: 145,
    actual_size_mb: 141.0,
    vram_req_mb: 1000,
    speed: "7x",
    description: "Fast balanced model for quick drafts",
    is_installed: true,
  },
  {
    name: "small",
    size_mb: 485,
    actual_size_mb: 463.7,
    vram_req_mb: 2000,
    speed: "4x",
    description: "Recommended daily driver for lecture transcripts",
    is_installed: true,
  },
  {
    name: "medium",
    size_mb: 1500,
    actual_size_mb: 0.0,
    vram_req_mb: 4000,
    speed: "2x",
    description: "High accuracy for technical & accented speech",
    is_installed: false,
  },
  {
    name: "large-v3",
    size_mb: 3100,
    actual_size_mb: 0.0,
    vram_req_mb: 8000,
    speed: "1x",
    description: "State-of-the-art maximum accuracy across 99+ languages",
    is_installed: false,
  },
];

const VALID_VIEWS: ActiveView[] = [
  "overview",
  "activity",
  "studio",
  "queue",
  "models",
  "history",
  "videos",
  "workspace",
  "curriculum",
  "importer",
  "students",
  "payments",
  "reconciliation",
  "dlq",
  "support",
  "access-matrix",
  "health",
  "auth",
  "audit",
  "hardware",
  "settings",
  "roadmap",
  "about",
];

export const App: React.FC = () => {
  const getInitialView = (): ActiveView => {
    if (typeof window !== "undefined") {
      const hash = window.location.hash.replace("#", "").split("?")[0] as ActiveView;
      if (VALID_VIEWS.includes(hash)) return hash;
    }
    return "overview";
  };

  const [activeView, setActiveView] = useState<ActiveView>(getInitialView);
  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [models, setModels] = useState<WhisperModelItem[]>(DEFAULT_MODELS);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [session, setSession] = useState<DesktopSession | null>(null);
  const [authState, setAuthState] = useState<DesktopAuthState>("SIGNED_OUT");
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [globalSearchTerm, setGlobalSearchTerm] = useState<string>("");
  const [studioVideoContext, setStudioVideoContext] = useState<WorkspaceVideoContext | null>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);

  // Monotonic Session Generation / Revocation Epoch:
  // Invalidates pending asynchronous callbacks across revocation, logout, or account switching
  const sessionEpochRef = React.useRef<number>(0);
  // Live session ref ensures asynchronous verification compares against current state rather than stale closures
  const sessionRef = React.useRef<DesktopSession | null>(session);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Per-User Active Course Persistence (Prevents cross-account leakage)
  useEffect(() => {
    if (!session?.user?.id) {
      setActiveCourseId(null);
      return;
    }
    try {
      const userStorageKey = `edclipse_active_course_${session.user.id}`;
      const savedCourseId = localStorage.getItem(userStorageKey);
      setActiveCourseId(savedCourseId || null);
    } catch {
      setActiveCourseId(null);
    }
  }, [session?.user?.id]);

  const handleSelectCourseId = useCallback(
    (courseId: string | null) => {
      setActiveCourseId(courseId);
      try {
        if (session?.user?.id) {
          const userStorageKey = `edclipse_active_course_${session.user.id}`;
          if (courseId) {
            localStorage.setItem(userStorageKey, courseId);
          } else {
            localStorage.removeItem(userStorageKey);
          }
        }
      } catch {}
    },
    [session?.user?.id]
  );

  const isLightFromHash = typeof window !== "undefined" && window.location.hash.includes("theme=light");

  const [settings, setSettings] = useState<AppSettings>({
    default_model: "small",
    default_device: "auto",
    default_compute_type: "default",
    cpu_thread_limit: 8,
    default_export_format: "vtt",
    theme: isLightFromHash ? "light" : "dark",
    enable_gpu: true,
    auto_scroll_cues: true,
  });

  const [isRefreshingHardware, setIsRefreshingHardware] = useState(false);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);

  // Apply Theme Mode (Dark, Light, System)
  useEffect(() => {
    const applyTheme = (theme: "dark" | "light" | "system") => {
      let isDark = theme === "dark";
      if (theme === "system") {
        isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      }
      if (isDark) {
        document.documentElement.classList.add("dark");
        document.documentElement.style.colorScheme = "dark";
      } else {
        document.documentElement.classList.remove("dark");
        document.documentElement.style.colorScheme = "light";
      }
    };

    applyTheme(settings.theme);

    if (settings.theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => applyTheme("system");
      mediaQuery.addEventListener("change", handler);
      return () => mediaQuery.removeEventListener("change", handler);
    }
  }, [settings.theme]);

  // Initial Session & Mandatory Authentication Verification
  useEffect(() => {
    async function initSession() {
      setIsCheckingSession(true);
      setAuthError(null);
      const capturedEpoch = sessionEpochRef.current;
      try {
        if (typeof window !== "undefined" && window.location.hash.includes("auto_auth")) {
          const isDenied = window.location.hash.includes("denied");
          const devSession: DesktopSession = {
            accessToken: "mock.jwt.dev_token",
            refreshToken: "mock.refresh.dev_token",
            expiresAt: Date.now() + 900000,
            user: MOCK_STAFF_PROFILE,
            device: MOCK_DEVICE_INFO,
            capabilities: isDenied ? {} : MOCK_STAFF_CAPABILITIES,
            isSimulated: true,
          };
          if (sessionEpochRef.current === capturedEpoch) {
            setSession(devSession);
            setAuthState("AUTHENTICATED");
          }
          return;
        }

        const saved = await loadSecureSession();
        if (sessionEpochRef.current !== capturedEpoch) return;

        if (saved && saved.accessToken) {
          const result = await validateDesktopSession(saved, getServerUrl());
          if (sessionEpochRef.current !== capturedEpoch) return;

          if (result.valid) {
            const activeSess = result.session || saved;
            setSession(activeSess);
            setAuthState("AUTHENTICATED");
          } else {
            sessionEpochRef.current += 1;
            cancelActiveSessionRefresh({ userId: saved.user?.id });
            await clearSecureSession();
            setSession(null);
            setAuthState("SESSION_EXPIRED");
            setAuthError("Previous session was revoked or expired. Please sign in again.");
          }
        } else {
          setAuthState("SIGNED_OUT");
        }
      } catch (err: any) {
        console.error("Session init verification error:", err);
        setAuthState("SIGNED_OUT");
      } finally {
        setIsCheckingSession(false);
      }
    }
    initSession();

    const handleHash = () => {
      const hash = window.location.hash.replace("#", "").split("?")[0] as ActiveView;
      if (VALID_VIEWS.includes(hash)) {
        setActiveView(hash);
      }
      if (window.location.hash.includes("auto_auth")) {
        const isDenied = window.location.hash.includes("denied");
        setSession({
          accessToken: "mock.jwt.dev_token",
          refreshToken: "mock.refresh.dev_token",
          expiresAt: Date.now() + 900000,
          user: MOCK_STAFF_PROFILE,
          device: MOCK_DEVICE_INFO,
          capabilities: isDenied ? {} : MOCK_STAFF_CAPABILITIES,
          isSimulated: true,
        });
        setAuthState("AUTHENTICATED");
      }
    };
    window.addEventListener("hashchange", handleHash);

    if (typeof window !== "undefined" && window.location.hash.includes("theme=light")) {
      setSettings((prev) => ({ ...prev, theme: "light" }));
    }

    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  // Window Focus / Sleep Resume Revalidation Watchdog
  useEffect(() => {
    const handleWindowFocus = async () => {
      if (!session || session.isSimulated || authState !== "AUTHENTICATED") return;
      const capturedEpoch = sessionEpochRef.current;
      const capturedUserId = session.user?.id;
      const capturedToken = session.accessToken;

      try {
        const result = await validateDesktopSession(session, getServerUrl());
        if (
          sessionEpochRef.current !== capturedEpoch ||
          !sessionRef.current ||
          sessionRef.current.user?.id !== capturedUserId ||
          sessionRef.current.accessToken !== capturedToken
        ) {
          return;
        }

        if (!result.valid) {
          console.warn("Session revoked during background focus check. Halting active operations.");
          sessionEpochRef.current += 1;
          cancelActiveSessionRefresh({ userId: capturedUserId });
          stopDesktopEventStream();
          abortAllDesktopRequests();
          try {
            await cancelTranscription("active");
          } catch {}
          await clearSecureSession();
          setSession(null);
          setAuthState("SESSION_EXPIRED");
          setAuthError("Session was revoked on server. Active operations halted.");
        } else if (result.session) {
          setSession(result.session);
        }
      } catch (err) {
        // Offline / network failure: preserve session
      }
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, [session, authState]);

  // Listen for environment changes across the entire desktop application
  useEffect(() => {
    const handleEnvChanged = (e: any) => {
      const newEnv = e.detail;
      clearVideoCache();
      if (newEnv === "production" && session?.isSimulated) {
        sessionEpochRef.current += 1;
        cancelActiveSessionRefresh();
        stopDesktopEventStream();
        abortAllDesktopRequests();
        clearSecureSession();
        setSession(null);
        setAuthState("SIGNED_OUT");
      }
    };
    window.addEventListener("edclipse:environment-changed", handleEnvChanged);
    return () => window.removeEventListener("edclipse:environment-changed", handleEnvChanged);
  }, [session]);

  // Proactive Session Lifecycle Watchdog: Automatically refreshes near-expiry access tokens
  useEffect(() => {
    if (!session || !session.refreshToken || session.isSimulated || authState !== "AUTHENTICATED") return;

    const checkAndRefresh = async () => {
      if (!session.expiresAt) return;
      const timeLeft = session.expiresAt - Date.now();
      // If less than 2 minutes left (or expired), proactively refresh in background
      if (timeLeft < 120_000) {
        const capturedEpoch = sessionEpochRef.current;
        const capturedUserId = session.user?.id;
        const capturedToken = session.refreshToken;

        try {
          const refreshed = await refreshDesktopSession(session);

          // Epoch and live identity check: verify epoch hasn't moved and session ref still matches
          if (
            sessionEpochRef.current !== capturedEpoch ||
            !sessionRef.current ||
            sessionRef.current.user?.id !== capturedUserId ||
            sessionRef.current.refreshToken !== capturedToken
          ) {
            console.warn("[AUTH RACE PREVENTION] Discarding stale refreshed session after revocation/epoch change.");
            return;
          }

          setSession(refreshed);
          setAuthState("AUTHENTICATED");
        } catch (err: any) {
          if (err?.message === "SESSION_REFRESH_CANCELLED") {
            console.warn("[AUTH RACE PREVENTION] Refresh was cancelled. Discarding.");
            return;
          }
          if (
            sessionEpochRef.current === capturedEpoch &&
            sessionRef.current?.user?.id === capturedUserId &&
            Date.now() > session.expiresAt
          ) {
            setAuthState("SESSION_EXPIRED");
          }
        }
      }
    };

    const interval = setInterval(checkAndRefresh, 45_000); // Check every 45s
    return () => clearInterval(interval);
  }, [session, authState]);

  // Real-Time Telemetry & Session Revocation Watchdog (Phase 2.5 SSE Stream)
  useEffect(() => {
    if (!session || !session.accessToken || session.isSimulated || authState !== "AUTHENTICATED") {
      stopDesktopEventStream();
      return;
    }

    startDesktopEventStream(
      session,
      {
        onRevocation: (event) => {
          console.warn(`[DESKTOP REVOCATION]: Authoritative event received: ${event.type}. Locking workstation.`);
          sessionEpochRef.current += 1;
          cancelActiveSessionRefresh({
            userId: sessionRef.current?.user?.id || session?.user?.id,
            refreshToken: sessionRef.current?.refreshToken || session?.refreshToken,
          });
          stopDesktopEventStream();
          abortAllDesktopRequests();
          try {
            cancelTranscription("active");
          } catch {}
          clearSecureSession().catch(() => {});
          setSession(null);
          setAuthState(event.type === "DEVICE_REVOKED" ? "DEVICE_REVOKED" : "SESSION_EXPIRED");
          setAuthError(
            event.type === "DEVICE_REVOKED"
              ? "This workstation hardware token has been remotely revoked by an administrator."
              : event.type === "STAFF_REVOKED"
              ? "Staff control center access has been revoked for this account."
              : event.type === "ACCOUNT_SUSPENDED"
              ? "Your account has been suspended. Please contact platform administration."
              : "Your session has been terminated. Please sign in again."
          );
        },
        onCapabilitiesUpdated: (newCapabilities) => {
          setSession((prev) => (prev && prev.accessToken ? { ...prev, capabilities: newCapabilities } : null));
        },
      },
      getServerUrl()
    );

    return () => {
      stopDesktopEventStream();
    };
  }, [session?.user?.id, session?.accessToken, authState]);


  // Initial Data Fetch
  useEffect(() => {
    async function initData() {
      try {
        const [hwRes, mdlsRes, histRes, settRes] = await Promise.allSettled([
          probeHardware(),
          listModels(),
          loadHistory(),
          loadSettings(),
        ]);
        if (hwRes.status === "fulfilled" && hwRes.value) {
          setHardware(hwRes.value);
        }
        if (mdlsRes.status === "fulfilled" && mdlsRes.value && mdlsRes.value.length > 0) {
          setModels(mdlsRes.value);
        } else {
          setModels(DEFAULT_MODELS);
        }
        if (histRes.status === "fulfilled" && histRes.value) {
          setHistory(histRes.value);
        }
        if (settRes.status === "fulfilled" && settRes.value) {
          setSettings(isLightFromHash ? { ...settRes.value, theme: "light" } : settRes.value);
        }
      } catch (err) {
        console.error("Initialization error:", err);
      }
    }
    initData();
  }, []);

  // Global Keyboard Shortcuts (Ctrl+K for search)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleRefreshHardware = async () => {
    setIsRefreshingHardware(true);
    try {
      const hw = await probeHardware();
      setHardware(hw);
    } finally {
      setIsRefreshingHardware(false);
    }
  };

  const handleRefreshModels = async () => {
    setIsRefreshingModels(true);
    try {
      const mdls = await listModels();
      setModels(mdls && mdls.length > 0 ? mdls : DEFAULT_MODELS);
    } catch {
      setModels(DEFAULT_MODELS);
    } finally {
      setIsRefreshingModels(false);
    }
  };

  const handleClearHistory = async () => {
    await clearHistory();
    setHistory([]);
  };

  const handleAddHistory = (entry: HistoryEntry) => {
    setHistory((prev) => [entry, ...prev]);
  };

  const handleToggleTheme = () => {
    const nextTheme: "dark" | "light" = settings.theme === "dark" ? "light" : "dark";
    const updated: AppSettings = { ...settings, theme: nextTheme };
    setSettings(updated);
    saveSettings(updated);
  };

  const handleUpdateSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    saveSettings(newSettings);
  };

  // Hash change synchronization for testing and deep links
  useEffect(() => {
    const handleHash = () => {
      const hash = window.location.hash.replace("#", "").split("?")[0] as ActiveView;
      if (VALID_VIEWS.includes(hash)) {
        setActiveView(hash);
      }
    };
    window.addEventListener("hashchange", handleHash);
    return () => window.removeEventListener("hashchange", handleHash);
  }, []);

  const handleSelectView = (view: ActiveView) => {
    setActiveView(view);
    window.location.hash = view;
  };

  const handleUpdateSession = async (newSession: DesktopSession | null, newState: DesktopAuthState) => {
    if (newState !== "AUTHENTICATED" || newSession?.user?.id !== session?.user?.id) {
      sessionEpochRef.current += 1;
      cancelActiveSessionRefresh();
    }
    if (authState !== "AUTHENTICATED" && newState === "AUTHENTICATED" && !newSession?.accessToken) {
      return;
    }
    setSession(newSession);
    setAuthState(newState);
  };

  const handleAuditSessionUpdate = useCallback((updated: DesktopSession) => {
    const current = sessionRef.current;
    // Reject stale session updates from mismatched or inactive accounts
    if (!current || !updated || current.user?.id !== updated.user?.id) {
      console.warn("[AUTH RACE PREVENTION] Discarding stale audit session update after account switch/logout.");
      return;
    }
    setSession(updated);
    setAuthState("AUTHENTICATED");
  }, []);

  const handleAuthRevocation = useCallback(async (code?: string) => {
    sessionEpochRef.current += 1;
    const currentSession = sessionRef.current;
    cancelActiveSessionRefresh(
      currentSession
        ? { userId: currentSession.user?.id, refreshToken: currentSession.refreshToken }
        : undefined
    );
    stopDesktopEventStream();
    abortAllDesktopRequests();
    try {
      await cancelTranscription("active");
    } catch {}
    await clearSecureSession().catch(() => {});
    setSession(null);
    setAuthState(code === "DEVICE_REVOKED" ? "DEVICE_REVOKED" : "SESSION_EXPIRED");
    setAuthError(
      code === "DEVICE_REVOKED"
        ? "This workstation hardware token has been remotely revoked by an administrator."
        : code === "STAFF_REVOKED"
        ? "Staff control center access has been revoked for this account."
        : "Your desktop session has expired or was revoked. Please sign in again."
    );
  }, []);

  const handleWorkspaceSessionUpdate = useCallback((updated: DesktopSession) => {
    setSession(updated);
    setAuthState("AUTHENTICATED");
  }, []);

  const handleWorkspaceNavigateVideos = useCallback(() => {
    handleSelectView("videos");
  }, []);

  const handleWorkspaceNavigateHome = useCallback(() => {
    handleSelectView("overview");
  }, []);

  const handleWorkspaceNavigateStudioWithVideo = useCallback((ctx: WorkspaceVideoContext) => {
    setStudioVideoContext(ctx);
    handleSelectView("studio");
  }, []);

  const handleSignOut = async () => {
    sessionEpochRef.current += 1;
    const currentSession = sessionRef.current || session;
    cancelActiveSessionRefresh(
      currentSession
        ? { userId: currentSession.user?.id, refreshToken: currentSession.refreshToken }
        : undefined
    );
    try {
      stopDesktopEventStream();
      abortAllDesktopRequests();
      try {
        await cancelTranscription("active");
      } catch {}
      await logoutDesktopSession(currentSession, getServerUrl());
    } finally {
      await clearSecureSession();
      setSession(null);
      setAuthState("SIGNED_OUT");
      setAuthError(null);
    }
  };

  // Search Results
  const searchResults = [
    { title: "AI Subtitle Studio", view: "studio" as ActiveView, icon: Subtitles, section: "CONTENT" },
    { title: "Bulk Subtitle Queue", view: "queue" as ActiveView, icon: ListOrdered, section: "CONTENT" },
    { title: "Bunny Video Library", view: "videos" as ActiveView, icon: Video, section: "CONTENT" },
    { title: "Course Workspace", view: "workspace" as ActiveView, icon: FolderTree, section: "CONTENT" },
    { title: "Local History", view: "history" as ActiveView, icon: Activity, section: "CONTENT" },
    { title: "Neural Models", view: "models" as ActiveView, icon: Cpu, section: "CONTENT" },
    { title: "Staff & Identity", view: "auth" as ActiveView, icon: ShieldCheck, section: "ADMINISTRATION" },
    { title: "Support Desk & SLA", view: "support" as ActiveView, icon: LifeBuoy, section: "ADMINISTRATION" },
    { title: "Payments & Invoices", view: "payments" as ActiveView, icon: CreditCard, section: "ADMINISTRATION" },
    { title: "Access Matrix & Pricing", view: "access-matrix" as ActiveView, icon: Layers, section: "ADMINISTRATION" },
    { title: "System Health Telemetry", view: "health" as ActiveView, icon: Activity, section: "ADMINISTRATION" },
    { title: "Security Audit Trail", view: "audit" as ActiveView, icon: Activity, section: "ADMINISTRATION" },
    { title: "Application Settings", view: "settings" as ActiveView, icon: Settings, section: "SYSTEM" },
  ].filter((item) =>
    globalSearchTerm.trim() === ""
      ? true
      : item.title.toLowerCase().includes(globalSearchTerm.toLowerCase()) ||
        item.section.toLowerCase().includes(globalSearchTerm.toLowerCase())
  );

  // Mandatory Authentication Gate: Lock all modules until verified server authentication succeeds
  if (authState !== "AUTHENTICATED") {
    return (
      <LockedWelcomeScreen
        isCheckingSession={isCheckingSession}
        initialError={authError}
        serverUrl={getServerUrl()}
        onLoginSuccess={async (newSession) => {
          sessionEpochRef.current += 1;
          cancelActiveSessionRefresh();
          setSession(newSession);
          setAuthState("AUTHENTICATED");
          setAuthError(null);
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex bg-app text-content-primary overflow-hidden font-sans select-none transition-colors duration-150">
      {/* Collapsible Left Navigation Sidebar */}
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        hardware={hardware}
        session={session}
        authState={authState}
        onOpenAuth={() => handleSelectView("auth")}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-app">
        {/* Top Header Bar */}
        <TitleBar
          activeView={activeView}
          hardware={hardware}
          onRefreshHardware={handleRefreshHardware}
          isRefreshing={isRefreshingHardware}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          session={session}
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenAuth={() => handleSelectView("auth")}
          onSignOut={handleSignOut}
        />

        {/* Scrollable View Container */}
        <main className="flex-1 overflow-y-auto p-6 bg-app">
          <Suspense fallback={<ViewLoadingFallback />}>
            {activeView === "overview" && (
            <OverviewView
              onNavigate={handleSelectView}
              hardware={hardware}
              models={models}
              history={history}
              session={session}
              authState={authState}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "activity" && (
            <ActivityView
              session={session}
              history={history}
              onNavigateStudio={() => handleSelectView("studio")}
            />
          )}

          {activeView === "studio" && (
            <SubtitleStudioView
              hardware={hardware}
              models={models}
              onAddHistory={handleAddHistory}
              session={session}
              onSessionUpdate={(updated) => handleUpdateSession(updated, "AUTHENTICATED")}
              workspaceVideo={studioVideoContext}
              onClearWorkspaceVideo={() => setStudioVideoContext(null)}
              onNavigateWorkspace={() => handleSelectView("workspace")}
              onNavigateQueue={() => handleSelectView("queue")}
            />
          )}

          {activeView === "queue" && (
            <SubtitleQueueView
              session={session}
              onNavigateStudio={(videoCtx) => {
                setStudioVideoContext(videoCtx);
                handleSelectView("studio");
              }}
              onNavigateCourses={() => handleSelectView("curriculum")}
            />
          )}

          {activeView === "models" && (
            <ModelManagerView
              models={models}
              onRefreshModels={handleRefreshModels}
              isRefreshing={isRefreshingModels}
            />
          )}

          {activeView === "history" && (
            <LocalHistoryView
              history={history}
              onClearHistory={handleClearHistory}
              onNavigateStudio={() => handleSelectView("studio")}
            />
          )}

          {activeView === "hardware" && (
            <HardwareStatusView
              hardware={hardware}
              onRefreshHardware={handleRefreshHardware}
              isRefreshing={isRefreshingHardware}
            />
          )}

          {activeView === "auth" && (
            <StaffAuthView
              session={session}
              authState={authState}
              onUpdateSession={handleUpdateSession}
            />
          )}

          {activeView === "settings" && (
            <SettingsView
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              session={session}
              onSessionUpdate={handleUpdateSession}
            />
          )}

          {activeView === "roadmap" && <RoadmapView />}

          {activeView === "about" && <AboutView hardware={hardware} />}

          {/* Bunny Stream Video Library (Phase D3.2) */}
          {activeView === "videos" && (
            <VideoLibraryView
              session={session}
              onSessionUpdate={(updated) => handleUpdateSession(updated, "AUTHENTICATED")}
              onNavigateStudio={() => handleSelectView("studio")}
              onNavigateHome={() => handleSelectView("overview")}
            />
          )}

          {/* Course Workspace & Unified Asset Library (Phase D3.4 / 2C) */}
          {activeView === "workspace" && (
            <CourseWorkspaceView
              session={session}
              activeCourseId={activeCourseId}
              onSelectCourseId={handleSelectCourseId}
              onSessionUpdate={handleWorkspaceSessionUpdate}
              onNavigateVideos={handleWorkspaceNavigateVideos}
              onNavigateHome={handleWorkspaceNavigateHome}
              onNavigateStudioWithVideo={handleWorkspaceNavigateStudioWithVideo}
            />
          )}

          {/* Curriculum & Course Manager (Phase D3.5) */}
          {activeView === "curriculum" && (
            session?.capabilities?.["content.curriculum.view"] === false ? (
              <PermissionDeniedState
                requiredCapability="content.curriculum.view"
                moduleName="Curriculum & Course Manager"
                onBack={() => handleSelectView("overview")}
              />
            ) : (
              <CurriculumEditorView
                session={session}
                hardware={hardware}
                models={models}
                onSessionUpdate={(s) => setSession(s)}
                onNavigateStudioWithVideo={(ctx) => {
                  setStudioVideoContext(ctx);
                  handleSelectView("studio");
                }}
                onNavigateWorkspace={(courseId) => {
                  if (courseId) handleSelectCourseId(courseId);
                  handleSelectView("workspace");
                }}
                onNavigateImporter={() => handleSelectView("importer")}
                onNavigateVideos={() => handleSelectView("videos")}
              />
            )
          )}

          {/* Smart Course Importer (Phase D3.5) */}
          {activeView === "importer" && (
            <SmartCourseImporterView
              session={session}
              onNavigateWorkspace={() => handleSelectView("workspace")}
              onNavigateVideos={() => handleSelectView("videos")}
              onSelectView={handleSelectView}
              onNavigateStudioWithVideo={(ctx) => {
                setStudioVideoContext(ctx);
                handleSelectView("studio");
              }}
            />
          )}

          {activeView === "support" && (
            <SupportDeskView
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "payments" && (
            <PaymentsLedgerView
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "reconciliation" && (
            <ReconciliationView
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "dlq" && (
            <DLQManagerView
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "access-matrix" && (
            <AccessMatrixView
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "health" && (
            <AdminPortalBridgeView
              portalId="health"
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "audit" && (
            <AuditLogExplorerView
              session={session}
              onSessionUpdate={handleAuditSessionUpdate}
              onSessionRevoked={handleAuthRevocation}
              onNavigateHome={() => handleSelectView("overview")}
              onOpenAuth={() => handleSelectView("auth")}
            />
          )}

          {activeView === "students" && (
            <PlaceholderView
              title="Student Directory & Enrollments"
              targetPhase="Stage 1 Proposal"
              requiredCapability="users.directory.view"
              description="Authoritative student directory proposal, verified residency tags (PK/IN/GLOBAL), 30-day allowance quotas, and digital wallet inspector."
              features={[
                "Search and filter student accounts across all cohorts",
                "Inspect enrollment dates, progress completion, and device sessions",
                "Manage student status and account support requests",
                "Verified Billing Residency: Pakistan (PKR), India (INR), Global (USD)",
                "30-day tier enrollment quotas and allowance usage inspector",
                "Single-click SSO bridge transition to Web Admin /admin/users",
              ]}
              isAllowed={Boolean(session?.capabilities?.["users.directory.view"])}
              session={session}
              onNavigateHome={() => handleSelectView("overview")}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* Global Quick Search Modal (Ctrl+K) */}
      <Modal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        title="Quick Navigation & Global Search"
        subtitle="Jump directly to any module or tool across the Edclipse Desktop."
        maxWidth="md"
      >
        <div className="space-y-4">
          <SearchInput
            placeholder="Type a module name or shortcut..."
            value={globalSearchTerm}
            onChange={(e) => setGlobalSearchTerm(e.target.value)}
            onClear={() => setGlobalSearchTerm("")}
            autoFocus
          />

          <div className="max-h-64 overflow-y-auto divide-y divide-border-subtle rounded-xl border border-border-base bg-surface-elevated/40">
            {searchResults.length === 0 ? (
              <div className="p-4 text-center text-xs text-content-muted">
                No matching navigation modules found.
              </div>
            ) : (
              searchResults.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.view}
                    onClick={() => {
                      handleSelectView(item.view);
                      setIsSearchOpen(false);
                      setGlobalSearchTerm("");
                    }}
                    className="w-full p-3 flex items-center justify-between text-left hover:bg-surface-elevated transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-lg bg-brand/10 text-brand flex items-center justify-center">
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-content-primary">{item.title}</p>
                        <p className="text-[10px] text-content-muted font-mono">{item.section}</p>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-content-muted" />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default App;
