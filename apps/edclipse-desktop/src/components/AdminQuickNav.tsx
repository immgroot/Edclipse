import React, { useState, useRef, useEffect } from "react";
import {
  LifeBuoy,
  CreditCard,
  Layers,
  Activity,
  ShieldAlert,
  Users,
  ChevronDown,
  ExternalLink,
  Lock,
  ShieldCheck,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { DesktopSession } from "../types";
import { ADMIN_PORTALS, AdminPortalDef, canAccessAdminPortal, launchAdminPortal } from "../services/desktopAdminSso";

interface AdminQuickNavProps {
  session: DesktopSession | null;
  onOpenAuth?: () => void;
  className?: string;
}

export const AdminQuickNav: React.FC<AdminQuickNavProps> = ({ session, onOpenAuth, className = "" }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeLaunchingId, setActiveLaunchingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setErrorMessage(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
        setErrorMessage(null);
      }
    };

    if (isOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handlePortalClick = async (portal: AdminPortalDef) => {
    if (!session) {
      onOpenAuth?.();
      return;
    }

    const permitted = canAccessAdminPortal(portal, session);
    if (!permitted) {
      setErrorMessage(`Insufficient permissions: requires capability '${portal.requiredCapability}'.`);
      return;
    }

    setActiveLaunchingId(portal.id);
    setErrorMessage(null);

    const result = await launchAdminPortal(portal.destination, session);
    setActiveLaunchingId(null);

    if (result.success) {
      setIsOpen(false);
    } else {
      setErrorMessage(result.error || "Failed to open administration portal.");
    }
  };

  const renderIcon = (id: string, classNameStr: string) => {
    switch (id) {
      case "support":
        return <LifeBuoy className={classNameStr} />;
      case "payments":
        return <CreditCard className={classNameStr} />;
      case "access-matrix":
        return <Layers className={classNameStr} />;
      case "health":
        return <Activity className={classNameStr} />;
      case "audit":
        return <ShieldAlert className={classNameStr} />;
      case "team":
        return <Users className={classNameStr} />;
      default:
        return <ExternalLink className={classNameStr} />;
    }
  };

  return (
    <div className={`relative inline-block text-left ${className}`} ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          setErrorMessage(null);
        }}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors border shadow-xs focus:outline-hidden focus:ring-2 focus:ring-brand bg-surface-elevated border-border-base hover:bg-surface text-content-primary"
        title="Quick jump to web administration consoles via Single-Sign-On"
      >
        <ShieldCheck className="w-3.5 h-3.5 text-brand" />
        <span className="hidden sm:inline">Admin Portals</span>
        <ChevronDown className={`w-3 h-3 text-content-muted transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg shadow-xl border z-50 overflow-hidden bg-surface border-border-base text-content-primary animate-in fade-in zoom-in-95 duration-100">
          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-border-subtle bg-surface-elevated/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-content-muted">
                Web Admin Consoles
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded font-mono bg-brand/10 text-brand border border-brand/20">
                SSO Bridge
              </span>
            </div>
            <p className="text-[11px] text-content-secondary mt-1">
              Seamless 1-click transition into web management tools with authenticated session.
            </p>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="px-3 py-2 bg-rose-950/70 border-b border-rose-800/50 flex items-start gap-2 text-[11px] text-rose-200">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Portal List */}
          <div className="p-1.5 max-h-96 overflow-y-auto space-y-1">
            {ADMIN_PORTALS.map((portal) => {
              const permitted = canAccessAdminPortal(portal, session);
              const isLaunching = activeLaunchingId === portal.id;

              return (
                <button
                  key={portal.id}
                  type="button"
                  disabled={isLaunching}
                  onClick={() => handlePortalClick(portal)}
                  className={`w-full text-left p-2 rounded-md transition-colors flex items-start gap-2.5 ${
                    permitted
                      ? "hover:bg-surface-elevated cursor-pointer"
                      : "opacity-50 cursor-not-allowed bg-surface-subtle/30"
                  }`}
                >
                  <div
                    className={`p-1.5 rounded-md mt-0.5 shrink-0 ${
                      permitted
                        ? "bg-brand/10 text-brand border border-brand/20"
                        : "bg-surface-subtle text-content-muted border border-border-base"
                    }`}
                  >
                    {isLaunching ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                    ) : (
                      renderIcon(portal.id, "w-3.5 h-3.5")
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-content-primary truncate flex items-center gap-1.5">
                        {portal.label}
                        {!permitted && <Lock className="w-2.5 h-2.5 text-content-muted shrink-0" />}
                      </span>
                      {portal.badge && (
                        <span className="text-[9px] px-1 py-0.2 rounded font-medium bg-surface-elevated text-content-secondary border border-border-base shrink-0">
                          {portal.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-content-muted truncate mt-0.5">
                      {isLaunching ? "Opening default browser with SSO token..." : portal.description}
                    </p>
                  </div>

                  <ExternalLink className="w-3 h-3 text-content-muted shrink-0 mt-1" />
                </button>
              );
            })}
          </div>

          {/* Footer */}
          <div className="px-3 py-2 border-t border-border-subtle bg-surface-elevated/40 text-[10px] text-content-muted flex items-center justify-between">
            <span>Staff Account: {session?.user?.name || "Connected"}</span>
            <span className="font-mono text-content-secondary">{session?.user?.role || "STAFF"}</span>
          </div>
        </div>
      )}
    </div>
  );
};
