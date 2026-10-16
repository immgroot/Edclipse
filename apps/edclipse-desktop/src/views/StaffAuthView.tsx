import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  User,
  Monitor,
  LogOut,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Lock,
  ExternalLink,
  ShieldAlert,
  Clock,
  Sparkles,
  WifiOff,
  X,
  Globe,
  Server,
  Code,
  Copy,
  Check,
  Users,
  CreditCard,
  Shield,
  Layers,
} from "lucide-react";
import { DesktopAuthState, DesktopSession } from "../types";
import {
  initiateDesktopAuthorization,
  cancelDesktopAuthorization,
  openSystemBrowser,
  refreshDesktopSession,
  logoutDesktopSession,
  revokeCurrentDevice,
  clearSecureSession,
  MOCK_STAFF_PROFILE,
  MOCK_DEVICE_INFO,
  MOCK_STAFF_CAPABILITIES,
} from "../services/desktopAuth";
import {
  DesktopEnvironment,
  getCurrentEnvironment,
  setCurrentEnvironment,
  getServerUrl,
  isDevSimulationAllowed,
  checkServerConnectivity,
  ServerConnectivityStatus,
} from "../services/desktopEnvironment";
import { clearVideoCache } from "../services/desktopVideo";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { SearchInput } from "../components/ui/SearchInput";
import { Modal } from "../components/ui/Modal";

interface CapabilityMeta {
  label: string;
  category: "Curriculum & Media" | "Students & Directory" | "Commerce & Finance" | "Security & Governance";
  description: string;
}

const CAPABILITY_DEFINITIONS: Record<string, CapabilityMeta> = {
  "content.curriculum.view": {
    label: "View Course Curricula",
    category: "Curriculum & Media",
    description: "Browse course syllabi, section hierarchies, and lecture metadata across all branches.",
  },
  "content.curriculum.video.browse": {
    label: "Browse Video Media Library",
    category: "Curriculum & Media",
    description: "Inspect Bunny Stream video library, signed playback previews, and video processing statuses.",
  },
  "content.curriculum.video.upload": {
    label: "Upload Videos to Bunny Stream",
    category: "Curriculum & Media",
    description: "Upload video files directly to Bunny Stream video library using resumable TUS protocol.",
  },
  "content.curriculum.video.link": {
    label: "Link Media Assets to Lectures",
    category: "Curriculum & Media",
    description: "Assign Bunny Stream videos and workspace assets to curriculum lectures.",
  },
  "content.curriculum.video.bulk_import": {
    label: "Bulk Import Video Packages",
    category: "Curriculum & Media",
    description: "Use Smart Course Importer to scan Windows folders and bulk import course structures.",
  },
  "content.curriculum.subtitles.manage": {
    label: "Manage & Upload Subtitles",
    category: "Curriculum & Media",
    description: "Generate Faster-Whisper transcripts and attach WebVTT/SRT caption tracks to video lectures.",
  },
  "content.curriculum.sections.create": {
    label: "Create Course Sections",
    category: "Curriculum & Media",
    description: "Create new modules and sections in course curriculum.",
  },
  "content.curriculum.sections.edit": {
    label: "Edit & Reorder Sections",
    category: "Curriculum & Media",
    description: "Modify section titles, sort order, and syllabus arrangements.",
  },
  "content.curriculum.lectures.create": {
    label: "Create Lectures",
    category: "Curriculum & Media",
    description: "Add new lecture items within course sections.",
  },
  "content.curriculum.lectures.edit": {
    label: "Edit Lecture Details",
    category: "Curriculum & Media",
    description: "Update lecture names, descriptions, and duration properties.",
  },
  "content.curriculum.lectures.assign_video": {
    label: "Assign Primary Lecture Videos",
    category: "Curriculum & Media",
    description: "Associate Bunny Stream video GUIDs with syllabus lectures.",
  },
  "content.curriculum.lectures.subtitles": {
    label: "Publish Player Subtitles",
    category: "Curriculum & Media",
    description: "Upload captions directly to Bunny Stream tracks for student playback.",
  },
  "content.curriculum.publish": {
    label: "Publish Courses to Students",
    category: "Curriculum & Media",
    description: "Transition courses from Draft to Live Published state on edclipse.com.",
  },
  "users.directory.view": {
    label: "View Student Directory",
    category: "Students & Directory",
    description: "Inspect student account profiles and active registrations.",
  },
  "users.directory.export": {
    label: "Export Student Records",
    category: "Students & Directory",
    description: "Download CSV/JSON exports of student rosters and data.",
  },
  "learning.enrollments.view": {
    label: "View Course Enrollments",
    category: "Students & Directory",
    description: "Inspect course enrollment rosters and student progress.",
  },
  "learning.enrollments.manage": {
    label: "Manage Student Enrollments",
    category: "Students & Directory",
    description: "Grant, revoke, or modify student course access passes.",
  },
  "commerce.payments.view": {
    label: "View Financial Transactions",
    category: "Commerce & Finance",
    description: "Inspect payment records, invoices, and checkout transactions.",
  },
  "commerce.memberships.manage": {
    label: "Manage Membership Tiers",
    category: "Commerce & Finance",
    description: "Configure subscription tiers and institutional access ceilings.",
  },
  "security.audit.view": {
    label: "Inspect Platform Audit Logs",
    category: "Security & Governance",
    description: "Access immutable security audit events and staff mutation trails.",
  },
  "staff.roster.view": {
    label: "View Staff Roster",
    category: "Security & Governance",
    description: "Inspect staff members, assigned roles, and enrolled device counts.",
  },
  "staff.designer.overrides.edit": {
    label: "Edit Designer RBAC Overrides",
    category: "Security & Governance",
    description: "Apply granular ALLOW/DENY permission overrides for specific staff.",
  },
};

function getCapabilityMeta(capName: string): CapabilityMeta {
  if (CAPABILITY_DEFINITIONS[capName]) {
    return CAPABILITY_DEFINITIONS[capName];
  }
  let category: CapabilityMeta["category"] = "Security & Governance";
  if (capName.startsWith("content.")) category = "Curriculum & Media";
  else if (capName.startsWith("users.") || capName.startsWith("learning.")) category = "Students & Directory";
  else if (capName.startsWith("commerce.") || capName.startsWith("payment.")) category = "Commerce & Finance";

  const label = capName
    .split(".")
    .slice(1)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  return {
    label: label || capName,
    category,
    description: `Authorizes execution of ${capName} actions on the platform.`,
  };
}

interface StaffAuthViewProps {
  session: DesktopSession | null;
  authState: DesktopAuthState;
  onUpdateSession: (session: DesktopSession | null, state: DesktopAuthState) => void;
}

export const StaffAuthView: React.FC<StaffAuthViewProps> = ({
  session,
  authState,
  onUpdateSession,
}) => {
  const [authProgressMessage, setAuthProgressMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [capSearchQuery, setCapSearchQuery] = useState<string>("");
  const [timeRemainingSeconds, setTimeRemainingSeconds] = useState<number>(0);
  const [showRevokeModal, setShowRevokeModal] = useState<boolean>(false);
  const [isDevSimulation, setIsDevSimulation] = useState<boolean>(Boolean(session?.isSimulated));
  const [currentEnv, setCurrentEnvState] = useState<DesktopEnvironment>(getCurrentEnvironment());
  const [serverStatus, setServerStatus] = useState<ServerConnectivityStatus | null>(null);
  const [isPingingServer, setIsPingingServer] = useState<boolean>(false);
  const [showTechnicalIds, setShowTechnicalIds] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingAuthUrl, setPendingAuthUrl] = useState<string | null>(null);
  const [authCountdownSeconds, setAuthCountdownSeconds] = useState<number>(90);
  const [isCopiedAuthUrl, setIsCopiedAuthUrl] = useState<boolean>(false);
  const [showDevOptions, setShowDevOptions] = useState<boolean>(() => {
    return currentEnv === "development" || (typeof window !== "undefined" && window.location.hash.includes("dev_mode"));
  });

  const handleCopyId = (id: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(id);
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Sync simulation flag if session changes
  useEffect(() => {
    setIsDevSimulation(Boolean(session?.isSimulated));
  }, [session]);

  // Server health probe on load and on environment switch
  const checkHealth = async (targetEnv?: DesktopEnvironment) => {
    setIsPingingServer(true);
    const envToTest = targetEnv || currentEnv;
    const url = envToTest === "production" ? "https://edclipse.com" : "http://localhost:3000";
    const status = await checkServerConnectivity(url, 4000, session?.accessToken);
    setServerStatus(status);
    setIsPingingServer(false);
  };

  useEffect(() => {
    checkHealth(currentEnv);
  }, [currentEnv, session?.accessToken]);

  const handleSelectEnvironment = async (env: DesktopEnvironment) => {
    clearVideoCache();
    if (env === "production" && session?.isSimulated) {
      await clearSecureSession();
      onUpdateSession(null, "SIGNED_OUT");
      setIsDevSimulation(false);
    }
    setCurrentEnvironment(env);
    setCurrentEnvState(env);
    setErrorMessage(null);
    setSuccessMessage(null);
    checkHealth(env);
  };


  // Auto-login test hook for headless verification
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash.includes("auto_auth")) {
      handleSimulateLogin();
    }
  }, []);

  // 1. Authorization 90-second Countdown Timer
  useEffect(() => {
    if (authState !== "AUTHORIZING") {
      setAuthCountdownSeconds(90);
      return;
    }
    const timer = setInterval(() => {
      setAuthCountdownSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [authState]);

  // 2. Access Token Expiration Countdown & Silent Auto-Renewal
  useEffect(() => {
    if (!session?.expiresAt) {
      setTimeRemainingSeconds(0);
      return;
    }
    let isSilentRefreshing = false;

    const updateTime = async () => {
      const remaining = Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000));
      setTimeRemainingSeconds(remaining);

      // Silent background refresh when under 60 seconds remaining
      if (
        remaining <= 60 &&
        remaining > 0 &&
        !isSilentRefreshing &&
        !session.isSimulated &&
        session.refreshToken &&
        authState === "AUTHENTICATED"
      ) {
        isSilentRefreshing = true;
        try {
          const refreshed = await refreshDesktopSession(session);
          onUpdateSession(refreshed, "AUTHENTICATED");
        } catch {
          // Allow natural countdown to finish if refresh temporarily fails
        } finally {
          isSilentRefreshing = false;
        }
      } else if (remaining === 0 && authState === "AUTHENTICATED") {
        if (!session.isSimulated && session.refreshToken) {
          try {
            const refreshed = await refreshDesktopSession(session);
            onUpdateSession(refreshed, "AUTHENTICATED");
            return;
          } catch {}
        }
        onUpdateSession(session, "SESSION_EXPIRED");
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [session, authState]);

  // Initiate Sign In via System Browser
  const handleSignIn = async () => {
    setIsProcessing(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsDevSimulation(false);
    setPendingAuthUrl(null);
    setAuthCountdownSeconds(90);
    onUpdateSession(null, "AUTHORIZING");

    try {
      const targetUrl = getServerUrl();
      const newSession = await initiateDesktopAuthorization(
        targetUrl,
        (msg) => setAuthProgressMessage(msg),
        (url) => setPendingAuthUrl(url)
      );
      onUpdateSession(newSession, "AUTHENTICATED");
      setSuccessMessage(`Welcome, ${newSession.user.name}! Desktop connected to ${currentEnv === "production" ? "Production (edclipse.com)" : "Development"} with ${newSession.user.role} authority.`);
    } catch (err: any) {
      if (err?.message?.includes("cancelled") || err?.message?.includes("Cancelled")) {
        setErrorMessage("Sign-in cancelled by user.");
      } else {
        setErrorMessage(err?.message || "Failed to authorize desktop application.");
      }
      onUpdateSession(null, "SIGNED_OUT");
    } finally {
      setIsProcessing(false);
      setAuthProgressMessage("");
      setPendingAuthUrl(null);
    }
  };

  // Cancel Pending Browser Sign-In
  const handleCancelSignIn = async () => {
    setIsProcessing(true);
    try {
      await cancelDesktopAuthorization();
    } catch {}
    setAuthProgressMessage("");
    setPendingAuthUrl(null);
    setIsProcessing(false);
    onUpdateSession(null, "SIGNED_OUT");
    setErrorMessage("Sign-in aborted.");
  };

  // Quick Preset Simulation for Headless QA / Development Testing
  const handleSimulateLogin = () => {
    if (!isDevSimulationAllowed() && currentEnv === "production") {
      setErrorMessage("Security Error: Simulated staff identities are strictly prohibited in Production mode.");
      return;
    }
    const simSession: DesktopSession = {
      user: MOCK_STAFF_PROFILE,
      device: MOCK_DEVICE_INFO,
      capabilities: MOCK_STAFF_CAPABILITIES,
      accessToken: "mock_jwt_access_token_15m",
      refreshToken: "mock_refresh_token_30d",
      expiresAt: Date.now() + 900 * 1000,
      isSimulated: true,
      environment: "development",
    };
    setIsDevSimulation(true);
    onUpdateSession(simSession, "AUTHENTICATED");
    setSuccessMessage("Loaded simulated staff session (Administrator) for development testing.");
  };

  // Refresh Session & Rotate Token
  const handleRefresh = async () => {
    if (!session) return;
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const updated = await refreshDesktopSession(session);
      onUpdateSession(updated, "AUTHENTICATED");
    } catch (err: any) {
      if (isDevSimulation) {
        const updatedMock: DesktopSession = {
          ...session,
          expiresAt: Date.now() + 900 * 1000,
        };
        onUpdateSession(updatedMock, "AUTHENTICATED");
        setSuccessMessage("Session refreshed (Simulated token rotation renewed for 15 minutes).");
      } else {
        setErrorMessage(err?.message || "Session refresh failed or rejected by server.");
        onUpdateSession(session, "SESSION_EXPIRED");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Terminate Session (Sign Out)
  const handleSignOut = async () => {
    setIsProcessing(true);
    try {
      if (session) {
        await logoutDesktopSession(session);
      }
    } finally {
      setIsDevSimulation(false);
      onUpdateSession(null, "SIGNED_OUT");
      setIsProcessing(false);
      setSuccessMessage("Signed out cleanly. Device credentials cleared from local storage.");
    }
  };

  // Confirm Device Revocation
  const handleRevokeDevice = async () => {
    if (!session) return;
    setIsProcessing(true);
    setShowRevokeModal(false);
    try {
      await revokeCurrentDevice(session);
    } catch {
      // Ignored if offline
    } finally {
      setIsDevSimulation(false);
      onUpdateSession(null, "DEVICE_REVOKED");
      setIsProcessing(false);
      setErrorMessage("Device trust revoked successfully. Future access from this workstation is blocked until re-enrolled.");
    }
  };

  // Format mm:ss for access token TTL
  const formatTtl = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s < 10 ? "0" : ""}${s}s`;
  };

  const isAuthenticated = authState === "AUTHENTICATED" && session !== null;

  // Filter capabilities
  const capabilitiesList = Object.entries(session?.capabilities || {}).filter(([cap]) =>
    cap.toLowerCase().includes(capSearchQuery.toLowerCase())
  );
  const grantedCount = capabilitiesList.filter(([_, allowed]) => allowed).length;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* View Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-content-primary">Staff Authentication & Device Trust</h1>
            <Badge
              variant={isAuthenticated ? (isDevSimulation ? "warning" : "success") : "neutral"}
              dot={isAuthenticated}
            >
              {isAuthenticated
                ? isDevSimulation
                  ? "Dev Simulation (Unverified)"
                  : "Staff Connected"
                : "Offline / Signed Out"}
            </Badge>
          </div>
          <p className="text-xs text-content-secondary">
            Cryptographic RFC 7636 PKCE browser authentication, privacy-conscious device enrollment, and server-authoritative RBAC 4.0.
          </p>
        </div>

        {/* Development-Only Simulation Trigger (Strictly locked to Development environment) */}
        {!isAuthenticated && currentEnv === "development" && (
          <Button
            variant="secondary"
            size="sm"
            onClick={handleSimulateLogin}
            leftIcon={<Sparkles className="w-3.5 h-3.5 text-amber-500" />}
          >
            Simulate Staff Sign-In (Dev)
          </Button>
        )}
      </div>

      {/* Messages */}
      {successMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button onClick={() => setSuccessMessage(null)} className="text-emerald-500 hover:text-emerald-400">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage(null)} className="text-rose-500 hover:text-rose-400">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Target Server Environment Switcher Card */}
      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-brand" />
            <h2 className="text-sm font-bold text-content-primary">Target Server Environment</h2>
          </div>
          <div className="flex items-center gap-2">
            {serverStatus && (() => {
              let color = "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300";
              let dot = "bg-rose-500";
              let text = "UNREACHABLE";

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
              isLoading={isPingingServer}
              leftIcon={<RefreshCw className={`w-3 h-3 ${isPingingServer ? "animate-spin" : ""}`} />}
            >
              Test Connection
            </Button>
          </div>
        </div>

        {showDevOptions ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Option 1: Production (Live Platform) */}
              <button
                type="button"
                onClick={() => handleSelectEnvironment("production")}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  currentEnv === "production"
                    ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                    : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-blue-500" />
                    <span>Production Platform</span>
                  </span>
                  <Badge variant={currentEnv === "production" ? "brand" : "neutral"}>
                    https://edclipse.com
                  </Badge>
                </div>
                <p className="text-[11px] text-content-secondary mt-1.5 leading-relaxed">
                  Live Edclipse LMS. Real staff authentication, hardware security keys, server-authoritative RBAC 4.0, and registered workstations.
                </p>
                <div className="mt-2 text-[10px] font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Zero dev mocks permitted</span>
                </div>
              </button>

              {/* Option 2: Development (Local Staging) */}
              <button
                type="button"
                onClick={() => handleSelectEnvironment("development")}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  currentEnv === "development"
                    ? "bg-brand/10 border-brand text-brand ring-1 ring-brand"
                    : "bg-surface-elevated border-border-base text-content-secondary hover:text-content-primary"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                    <Server className="w-3.5 h-3.5 text-amber-500" />
                    <span>Local Development</span>
                  </span>
                  <Badge variant={currentEnv === "development" ? "brand" : "neutral"}>
                    http://localhost:3000
                  </Badge>
                </div>
                <p className="text-[11px] text-content-secondary mt-1.5 leading-relaxed">
                  Local Next.js dev server. Requires running <code className="font-mono">npm run dev</code> locally. Enables hermetic testing and isolated staging.
                </p>
                <div className="mt-2 text-[10px] font-mono text-amber-600 dark:text-amber-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Simulated dev presets enabled</span>
                </div>
              </button>
            </div>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowDevOptions(false)}
                className="text-[11px] text-content-muted hover:text-content-primary underline cursor-pointer"
              >
                Hide Developer Options
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Standard Production Card */}
            <div className="p-3.5 rounded-xl border bg-brand/5 border-brand/30 text-left">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-content-primary flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-brand" />
                  <span>Production Platform Gateway</span>
                </span>
                <Badge variant="brand">
                  https://edclipse.com
                </Badge>
              </div>
              <p className="text-[11px] text-content-secondary mt-1.5 leading-relaxed">
                Live Edclipse platform with server-authoritative RBAC 4.0, registered workstations, and verified staff sessions.
              </p>
              <div className="mt-2 flex items-center justify-between text-[10px]">
                <span className="font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Production invariants enforced</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowDevOptions(true)}
                  className="text-content-muted hover:text-content-primary underline cursor-pointer"
                >
                  Configure Developer Endpoint
                </button>
              </div>
            </div>
          </div>
        )}

        {serverStatus && !serverStatus.online && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">Target Server Offline or Unreachable</p>
              <p className="text-[11px] leading-relaxed">
                {serverStatus.error || `Unable to reach ${serverStatus.serverUrl}.`}
                {currentEnv === "development"
                  ? " If you intend to connect to the live website, switch the target above to Production (https://edclipse.com)."
                  : " Please verify your workstation has an active internet connection."}
              </p>
            </div>
          </div>
        )}
      </Card>

      {/* Truth-in-UI Session Banners */}
      {isDevSimulation && isAuthenticated && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs flex items-center gap-2 font-mono">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>[DEV SIMULATION — UNVERIFIED] Simulated Administrator session loaded for UI inspection. Live server features will not mutate remote data.</span>
        </div>
      )}

      {!isDevSimulation && isAuthenticated && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2 font-mono">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>[VERIFIED LIVE SESSION] Authenticated with {currentEnv === "production" ? "Production (edclipse.com)" : "Development"}. Server-authoritative RBAC 4.0 active.</span>
        </div>
      )}

      {/* State A: Signed Out / Offline */}
      {!isAuthenticated && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Primary Action Card */}
            <Card className="lg:col-span-2 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-content-primary">Connect to Edclipse LMS</h3>
                  <p className="text-xs text-content-secondary mt-0.5 leading-relaxed">
                    Authenticate through your default system browser with hardware keys (WebAuthn/FIDO2), TOTP 2FA, or enterprise credentials.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-surface-elevated border border-border-base space-y-1.5">
                <span className="text-xs font-semibold text-content-primary flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5 text-amber-500" />
                  <span>Offline Processing Guarantee (Phase D1)</span>
                </span>
                <p className="text-[11px] text-content-secondary leading-relaxed">
                  You are currently offline or signed out. You can continue to use the <strong>AI Subtitle Studio</strong> (RTX 5080 GPU & Ryzen 9 CPU Faster-Whisper) with zero cloud upload. Server-connected actions (publishing subtitles, curriculum management) require signing in.
                </p>
              </div>

              {authState === "AUTHORIZING" ? (
                <div className="pt-2 space-y-3">
                  <div className="p-3.5 rounded-xl bg-brand/5 border border-brand/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-content-primary flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 text-brand animate-spin" />
                        <span>{authProgressMessage || "Waiting for browser approval..."}</span>
                      </span>
                      <Badge variant="brand" size="sm">
                        <Clock className="w-3 h-3 mr-1" />
                        {authCountdownSeconds}s remaining
                      </Badge>
                    </div>

                    <p className="text-[11px] text-content-secondary leading-relaxed">
                      Your default browser was opened. Please sign in to approve workstation access. This application will connect automatically once authorized.
                    </p>

                    {pendingAuthUrl && (
                      <div className="pt-1 space-y-1.5 border-t border-brand/10">
                        <span className="text-[10px] text-content-muted uppercase tracking-wider font-mono block">
                          Manual Authorization Link (Fallback)
                        </span>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={pendingAuthUrl}
                            className="flex-1 bg-surface-elevated border border-border-base rounded-lg px-2.5 py-1 text-[11px] font-mono text-content-secondary select-all truncate"
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              if (typeof navigator !== "undefined" && navigator.clipboard) {
                                navigator.clipboard.writeText(pendingAuthUrl);
                              }
                              setIsCopiedAuthUrl(true);
                              setTimeout(() => setIsCopiedAuthUrl(false), 2000);
                            }}
                            leftIcon={isCopiedAuthUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          >
                            {isCopiedAuthUrl ? "Copied" : "Copy"}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openSystemBrowser(pendingAuthUrl)}
                            leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
                          >
                            Launch
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="danger"
                      size="md"
                      onClick={handleCancelSignIn}
                      isLoading={isProcessing}
                      leftIcon={<X className="w-4 h-4" />}
                      className="w-full"
                    >
                      Cancel Sign-In
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="pt-2">
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleSignIn}
                    isLoading={isProcessing}
                    leftIcon={<ExternalLink className="w-4 h-4" />}
                    className="w-full"
                  >
                    Sign In via Default Browser (OAuth 2.0 PKCE)
                  </Button>
                </div>
              )}
            </Card>

            {/* Zero-Trust Client Invariants Sidebar */}
            <Card variant="subtle" className="space-y-4">
              <span className="text-[11px] font-bold text-content-secondary uppercase tracking-wider flex items-center gap-1.5 font-mono">
                <Lock className="w-3.5 h-3.5 text-brand" />
                <span>Zero-Trust Invariants</span>
              </span>

              <div className="space-y-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-content-primary flex items-center gap-1.5 text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>No Passwords in Desktop</span>
                  </p>
                  <p className="text-[11px] text-content-secondary leading-relaxed">
                    Credentials are typed solely inside your browser, inheriting your existing 2FA/WebAuthn.
                  </p>
                </div>

                <div className="space-y-0.5">
                  <p className="font-semibold text-content-primary flex items-center gap-1.5 text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Ephemeral Loopback</span>
                  </p>
                  <p className="text-[11px] text-content-secondary leading-relaxed">
                    Redirects strictly to 127.0.0.1 on a transient port, protected by high-entropy PKCE.
                  </p>
                </div>

                <div className="space-y-0.5">
                  <p className="font-semibold text-content-primary flex items-center gap-1.5 text-emerald-500">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Independently Revocable</span>
                  </p>
                  <p className="text-[11px] text-content-secondary leading-relaxed">
                    Device sessions can be revoked remotely from the LMS web security console.
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* State B: Authenticated Staff Session */}
      {isAuthenticated && session && (
        <div className="space-y-6">
          {/* Identity & Device Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Staff Identity */}
            <Card className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-brand" />
                  <span>Staff Identity</span>
                </span>
                <Badge variant="brand">{session.user.role}</Badge>
              </div>
              <div>
                <h3 className="text-sm font-bold text-content-primary">{session.user.name}</h3>
                <p className="text-xs text-content-secondary">{session.user.email}</p>
                {session.user.branchCode && (
                  <p className="text-[11px] text-content-muted font-mono mt-1">
                    Branch: {session.user.branchCode}
                  </p>
                )}
              </div>
            </Card>

            {/* Enrolled Workstation */}
            <Card className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Enrolled Device</span>
                </span>
                <Badge variant="success" dot>
                  {session.device.status}
                </Badge>
              </div>
              <div>
                <h3 className="text-xs font-bold text-content-primary truncate">{session.device.label}</h3>
                <p className="text-[11px] text-content-muted font-mono truncate">ID: {session.device.id}</p>
                <p className="text-[11px] text-content-muted font-mono">
                  Registered: {new Date(session.device.registeredAt).toLocaleDateString()}
                </p>
              </div>
            </Card>

            {/* Credential Health & Expiry */}
            <Card className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-content-secondary uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Credential Health</span>
                </span>
                <span className="font-mono text-xs font-bold text-amber-500 tabular-nums">
                  {formatTtl(timeRemainingSeconds)} TTL
                </span>
              </div>
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-content-secondary">Access Token (15m JWT):</span>
                  <span className="font-mono text-emerald-500 font-semibold">Active</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-content-secondary">Refresh Token (30d):</span>
                  <span className="font-mono text-brand font-semibold">Rotating</span>
                </div>
              </div>
            </Card>
          </div>

          {/* Action Button Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-surface border border-border-base">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRefresh}
                isLoading={isProcessing}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Refresh Session & Rotate Token
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setShowRevokeModal(true)}
                leftIcon={<ShieldAlert className="w-3.5 h-3.5" />}
              >
                Revoke Device Trust
              </Button>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              leftIcon={<LogOut className="w-3.5 h-3.5" />}
            >
              Sign Out
            </Button>
          </div>

          {/* RBAC 4.0 Effective Capabilities Section (Requirement 13) */}
          <Card className="space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border-subtle">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-content-primary">Effective RBAC 4.0 Capabilities</h3>
                  <Badge variant="brand">
                    {grantedCount} Granted / {capabilitiesList.length} Evaluated
                  </Badge>
                </div>
                <p className="text-xs text-content-secondary mt-0.5">
                  Resolved server-side through role defaults, branch ceilings, and personal ALLOW/DENY overrides.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="w-48 sm:w-60">
                  <SearchInput
                    value={capSearchQuery}
                    onChange={(e) => setCapSearchQuery(e.target.value)}
                    onClear={() => setCapSearchQuery("")}
                    placeholder="Filter permissions..."
                  />
                </div>
                <Button
                  variant={showTechnicalIds ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => setShowTechnicalIds((prev) => !prev)}
                  leftIcon={<Code className="w-3.5 h-3.5" />}
                  title="Toggle raw dot-separated technical identifiers"
                >
                  {showTechnicalIds ? "Hide Technical IDs" : "Show Technical IDs"}
                </Button>
              </div>
            </div>

            {/* Categorized Capabilities Grid */}
            {capabilitiesList.length === 0 ? (
              <div className="p-8 text-center text-xs text-content-muted">
                No capabilities match your search query.
              </div>
            ) : (
              <div className="space-y-6">
                {(
                  [
                    "Curriculum & Media",
                    "Students & Directory",
                    "Commerce & Finance",
                    "Security & Governance",
                  ] as const
                ).map((categoryName) => {
                  const items = capabilitiesList
                    .map(([capName, isAllowed]) => ({
                      capName,
                      isAllowed,
                      meta: getCapabilityMeta(capName),
                    }))
                    .filter((item) => item.meta.category === categoryName);

                  if (items.length === 0) return null;

                  const catAllowed = items.filter((i) => i.isAllowed).length;
                  const Icon =
                    categoryName === "Curriculum & Media"
                      ? Layers
                      : categoryName === "Students & Directory"
                      ? Users
                      : categoryName === "Commerce & Finance"
                      ? CreditCard
                      : Shield;

                  return (
                    <div key={categoryName} className="space-y-3">
                      <div className="flex items-center justify-between pb-1 border-b border-border-subtle/60">
                        <div className="flex items-center gap-2">
                          <Icon className="w-4 h-4 text-brand" />
                          <h4 className="text-xs font-bold text-content-primary uppercase tracking-wider">
                            {categoryName}
                          </h4>
                        </div>
                        <span className="text-[11px] font-mono text-content-muted">
                          {catAllowed} of {items.length} granted
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {items.map(({ capName, isAllowed, meta }) => (
                          <div
                            key={capName}
                            className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition-all ${
                              isAllowed
                                ? "bg-surface border-border-base hover:border-emerald-500/40 shadow-xs"
                                : "bg-surface-subtle/20 border-border-subtle opacity-60"
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <h5 className="text-xs font-bold text-content-primary">
                                  {meta.label}
                                </h5>
                                <Badge variant={isAllowed ? "success" : "neutral"} size="sm">
                                  {isAllowed ? "ALLOWED" : "DENIED"}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-content-secondary leading-relaxed">
                                {meta.description}
                              </p>
                            </div>

                            {/* Collapsible Technical Identifier View */}
                            {showTechnicalIds && (
                              <div className="pt-2 border-t border-border-subtle flex items-center justify-between gap-2 bg-surface-elevated/40 px-2 py-1.5 rounded-lg">
                                <code className="font-mono text-[10px] text-content-muted truncate" title={capName}>
                                  {capName}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => handleCopyId(capName)}
                                  className="text-content-muted hover:text-content-primary p-0.5 rounded transition-colors"
                                  title="Copy permission identifier"
                                >
                                  {copiedId === capName ? (
                                    <Check className="w-3 h-3 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Revocation Confirmation Modal */}
      <Modal
        isOpen={showRevokeModal}
        onClose={() => setShowRevokeModal(false)}
        title="Revoke Device Trust?"
        subtitle="This action will terminate authenticated access on this workstation."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowRevokeModal(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleRevokeDevice}>
              Yes, Revoke This Device
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs text-content-secondary leading-relaxed">
          <p>
            Revoking device trust will notify the Edclipse LMS to mark this device record as <strong>REVOKED</strong> and immediately invalidate all active access and refresh tokens.
          </p>
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400">
            <strong>Immediate Security Effect:</strong> Any ongoing server-connected operations will halt within 0 seconds. Local offline AI transcription will remain available.
          </div>
        </div>
      </Modal>
    </div>
  );
};
