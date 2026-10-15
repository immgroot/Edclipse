import React, { useState, useEffect } from "react";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { OverviewView } from "./views/OverviewView";
import { ActivityView } from "./views/ActivityView";
import { SubtitleStudioView } from "./views/SubtitleStudioView";
import { ModelManagerView } from "./views/ModelManagerView";
import { LocalHistoryView } from "./views/LocalHistoryView";
import { HardwareStatusView } from "./views/HardwareStatusView";
import { SettingsView } from "./views/SettingsView";
import { RoadmapView } from "./views/RoadmapView";
import { AboutView } from "./views/AboutView";
import { StaffAuthView } from "./views/StaffAuthView";
import { VideoLibraryView } from "./views/VideoLibraryView";
import { CourseWorkspaceView } from "./views/CourseWorkspaceView";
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
} from "./services/tauri";
import { PermissionDeniedState } from "./components/ui/PermissionDeniedState";
import {
  loadSecureSession,
  clearSecureSession,
  MOCK_STAFF_PROFILE,
  MOCK_DEVICE_INFO,
  MOCK_STAFF_CAPABILITIES,
} from "./services/desktopAuth";
import { clearVideoCache } from "./services/desktopVideo";
import { ArrowRight, Subtitles, ShieldCheck, Activity, Cpu, Settings, Video, FolderTree } from "lucide-react";


const VALID_VIEWS: ActiveView[] = [
  "overview",
  "activity",
  "studio",
  "models",
  "history",
  "videos",
  "workspace",
  "curriculum",
  "students",
  "payments",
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
  const [models, setModels] = useState<WhisperModelItem[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [session, setSession] = useState<DesktopSession | null>(null);
  const [authState, setAuthState] = useState<DesktopAuthState>("SIGNED_OUT");
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [globalSearchTerm, setGlobalSearchTerm] = useState<string>("");
  const [studioVideoContext, setStudioVideoContext] = useState<WorkspaceVideoContext | null>(null);

  const isLightFromHash = typeof window !== "undefined" && window.location.hash.includes("theme=light");

  const [settings, setSettings] = useState<AppSettings>({
    default_model: "tiny",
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

  // Initial Session & Hardware Fetch
  useEffect(() => {
    async function initSession() {
      if (typeof window !== "undefined" && window.location.hash.includes("auto_auth")) {
        const isDenied = window.location.hash.includes("denied");
        setSession({
          accessToken: "mock.jwt.dev_token",
          refreshToken: "mock.refresh.dev_token",
          expiresAt: Date.now() + 900000,
          user: MOCK_STAFF_PROFILE,
          device: MOCK_DEVICE_INFO,
          capabilities: isDenied ? {} : MOCK_STAFF_CAPABILITIES,
        });
        setAuthState("AUTHENTICATED");
        return;
      }
      const saved = await loadSecureSession();
      if (saved && saved.accessToken) {
        if (saved.expiresAt && Date.now() > saved.expiresAt) {
          setSession(saved);
          setAuthState("SESSION_EXPIRED");
        } else {
          setSession(saved);
          setAuthState("AUTHENTICATED");
        }
      }
    }
    initSession();

    if (typeof window !== "undefined" && window.location.hash.includes("theme=light")) {
      setSettings((prev) => ({ ...prev, theme: "light" }));
    }
  }, []);

  // Listen for environment changes across the entire desktop application
  useEffect(() => {
    const handleEnvChanged = (e: any) => {
      const newEnv = e.detail;
      clearVideoCache();
      if (newEnv === "production" && session?.isSimulated) {
        clearSecureSession();
        setSession(null);
        setAuthState("SIGNED_OUT");
      }
    };
    window.addEventListener("edclipse:environment-changed", handleEnvChanged);
    return () => window.removeEventListener("edclipse:environment-changed", handleEnvChanged);
  }, [session]);


  // Initial Data Fetch
  useEffect(() => {
    async function initData() {
      try {
        const [hw, mdls, hist, sett] = await Promise.all([
          probeHardware(),
          listModels(),
          loadHistory(),
          loadSettings(),
        ]);
        setHardware(hw);
        setModels(mdls);
        setHistory(hist);
        if (sett) {
          setSettings(isLightFromHash ? { ...sett, theme: "light" } : sett);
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
      setModels(mdls);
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

  const handleUpdateSession = (newSession: DesktopSession | null, newState: DesktopAuthState) => {
    setSession(newSession);
    setAuthState(newState);
  };

  // Search Results
  const searchResults = [
    { title: "AI Subtitle Studio", view: "studio" as ActiveView, icon: Subtitles, section: "CONTENT" },
    { title: "Bunny Video Library", view: "videos" as ActiveView, icon: Video, section: "CONTENT" },
    { title: "Course Workspace", view: "workspace" as ActiveView, icon: FolderTree, section: "CONTENT" },
    { title: "Local History", view: "history" as ActiveView, icon: Activity, section: "CONTENT" },
    { title: "Neural Models", view: "models" as ActiveView, icon: Cpu, section: "CONTENT" },
    { title: "Staff & Identity", view: "auth" as ActiveView, icon: ShieldCheck, section: "ADMINISTRATION" },
    { title: "Application Settings", view: "settings" as ActiveView, icon: Settings, section: "SYSTEM" },
  ].filter((item) =>
    globalSearchTerm.trim() === ""
      ? true
      : item.title.toLowerCase().includes(globalSearchTerm.toLowerCase()) ||
        item.section.toLowerCase().includes(globalSearchTerm.toLowerCase())
  );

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
        />

        {/* Scrollable View Container */}
        <main className="flex-1 overflow-y-auto p-6 bg-app">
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

          {/* Course Workspace & Unified Asset Library (Phase D3.4) */}
          {activeView === "workspace" && (
            <CourseWorkspaceView
              session={session}
              onSessionUpdate={(updated) => handleUpdateSession(updated, "AUTHENTICATED")}
              onNavigateVideos={() => handleSelectView("videos")}
              onNavigateHome={() => handleSelectView("overview")}
              onNavigateStudioWithVideo={(ctx) => {
                setStudioVideoContext(ctx);
                handleSelectView("studio");
              }}
            />
          )}

          {activeView === "curriculum" && (
            <PlaceholderView
              title="Curriculum & Lecture Manager"
              targetPhase="Phase D4"
              requiredCapability="content.curriculum.view"
              description="Desktop drag-and-drop course organizer providing high-speed lecture structuring, section reordering, and direct media attachment."
              features={[
                "Reorder sections and lectures with zero cloud latency",
                "Link local or Bunny videos directly into syllabus items",
                "Bulk import course structures from local filesystem directories",
                "Real-time synchronization with production PostgreSQL",
              ]}
              isAllowed={Boolean(session?.capabilities?.["content.curriculum.view"])}
              onNavigateHome={() => handleSelectView("overview")}
            />
          )}

          {activeView === "audit" && (
            typeof window !== "undefined" && window.location.hash.includes("demo_denied") ? (
              <PermissionDeniedState
                requiredCapability="security.audit.view"
                moduleName="Platform Security Audit Logs"
                onBack={() => handleSelectView("overview")}
              />
            ) : (
              <PlaceholderView
                title="Platform Security Audit Logs"
                targetPhase="Phase D4"
                requiredCapability="security.audit.view"
                description="Centralized inspection of platform mutation records, staff override changes, payment actions, and device authorizations."
                features={[
                  "Immutable PostgreSQL audit event stream with tamper verification",
                  "Filter by actor, action type, IP address, and target resource",
                  "Detailed JSON metadata diff inspection for administrative operations",
                  "Strict founder-only audit integrity invariants",
                ]}
                isAllowed={Boolean(session?.capabilities?.["security.audit.view"])}
                onNavigateHome={() => handleSelectView("overview")}
              />
            )
          )}

          {activeView === "students" && (
            <PlaceholderView
              title="Student Directory & Enrollments"
              targetPhase="Future Milestone"
              requiredCapability="users.directory.view"
              description="Administrative student directory, subscription status verification, and course progress tracking."
              features={[
                "Search and filter student accounts across all cohorts",
                "Inspect enrollment dates, progress completion, and device sessions",
                "Manage student status and account support requests",
                "Zero client-side data caching of sensitive PII",
              ]}
              isAllowed={Boolean(session?.capabilities?.["users.directory.view"])}
              onNavigateHome={() => handleSelectView("overview")}
            />
          )}

          {activeView === "payments" && (
            <PlaceholderView
              title="Commerce & Payment Ledger"
              targetPhase="Future Milestone"
              requiredCapability="commerce.payments.view"
              description="Platform transaction history, subscription receipts, manual payment records, and wallet top-ups."
              features={[
                "Real-time payment receipt ledger with transaction status",
                "Process subscription verification and refund triggers",
                "Wallet balance adjustment audits",
                "Direct integration with Stripe / payment gateway webhooks",
              ]}
              isAllowed={Boolean(session?.capabilities?.["commerce.payments.view"])}
              onNavigateHome={() => handleSelectView("overview")}
            />
          )}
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
