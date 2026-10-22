import React, { useState, useEffect } from "react";
import {
  Lock,
  ShieldCheck,
  ShieldAlert,
  Loader2,
  ExternalLink,
  Copy,
  Check,
  Cpu,
  Globe,
} from "lucide-react";
import { DesktopSession } from "../../types";
import {
  initiateDesktopAuthorization,
  cancelDesktopAuthorization,
  openSystemBrowser,
} from "../../services/desktopAuth";
import {
  getCurrentEnvironment,
  getServerUrl,
  checkServerConnectivity,
  ServerConnectivityStatus,
} from "../../services/desktopEnvironment";
import { APP_VERSION, APP_TITLE, BUILD_ID } from "../../version";
import { Button } from "../ui/Button";

interface LockedWelcomeScreenProps {
  onLoginSuccess: (session: DesktopSession) => void;
  serverUrl?: string;
  isCheckingSession?: boolean;
  initialError?: string | null;
}

export const LockedWelcomeScreen: React.FC<LockedWelcomeScreenProps> = ({
  onLoginSuccess,
  serverUrl = getServerUrl(),
  isCheckingSession = false,
  initialError = null,
}) => {
  const [isAuthorizing, setIsAuthorizing] = useState(false);
  const [authStatus, setAuthStatus] = useState<string>("");
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [copied, setCopied] = useState(false);
  const [connectivity, setConnectivity] = useState<ServerConnectivityStatus | null>(null);
  const currentEnv = getCurrentEnvironment();

  useEffect(() => {
    checkServerConnectivity(serverUrl).then(setConnectivity).catch(() => null);
  }, [serverUrl]);

  const handleStartLogin = async () => {
    setErrorMessage(null);
    setIsAuthorizing(true);
    setAuthStatus("Initializing staff authorization session...");
    setAuthUrl(null);

    try {
      const session = await initiateDesktopAuthorization(
        serverUrl,
        (status) => setAuthStatus(status),
        (url) => setAuthUrl(url)
      );
      setIsAuthorizing(false);
      onLoginSuccess(session);
    } catch (err: any) {
      setIsAuthorizing(false);
      setAuthUrl(null);
      const msg = err?.message || String(err);
      if (msg.includes("timed out") || msg.includes("timeout")) {
        setErrorMessage("Authentication timed out (90s elapsed). Please try again.");
      } else if (msg.includes("cancelled") || msg.includes("canceled")) {
        setErrorMessage("Authentication cancelled.");
      } else {
        setErrorMessage(msg);
      }
    }
  };

  const handleCancelLogin = async () => {
    try {
      await cancelDesktopAuthorization();
    } catch {}
    setIsAuthorizing(false);
    setAuthStatus("");
    setAuthUrl(null);
  };

  const handleCopyLink = () => {
    if (authUrl) {
      navigator.clipboard.writeText(authUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="relative min-h-screen w-full bg-[#09090d] dark:bg-[#09090d] light:bg-[#f9f8f6] flex flex-col justify-between items-center p-6 select-none overflow-hidden">
      {/* Background ambient gradient glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] bg-brand/10 blur-[120px] rounded-full pointer-events-none" />

      {/* Header bar */}
      <div className="w-full max-w-4xl flex items-center justify-between z-10 pt-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-brand/20 border border-brand/30 flex items-center justify-center text-brand font-bold text-sm">
            E
          </div>
          <div>
            <h1 className="text-sm font-semibold text-content-primary leading-tight">
              {APP_TITLE}
            </h1>
            <span className="text-[10px] text-content-tertiary">
              Build {BUILD_ID}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-elevated border border-border-base text-xs text-content-secondary">
            <Globe className="w-3 h-3 text-emerald-400" />
            <span>{currentEnv === "production" ? "edclipse.com" : "Local Dev"}{connectivity?.online ? " (Online)" : ""}</span>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-brand/10 border border-brand/20 text-[11px] font-medium text-brand">
            v{APP_VERSION}
          </span>
        </div>
      </div>

      {/* Main Center Card */}
      <div className="w-full max-w-md z-10 my-auto">
        <div className="bg-surface-elevated/90 backdrop-blur-md border border-border-base rounded-2xl p-7 shadow-2xl relative overflow-hidden">
          {/* Top accent line */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-brand via-sky-400 to-brand" />

          {/* Lock Icon Emblem */}
          <div className="flex justify-center mb-5">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-brand/10 border border-brand/30 flex items-center justify-center text-brand shadow-inner">
                <Lock className="w-8 h-8" />
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>

          {/* Heading */}
          <div className="text-center mb-6">
            <h2 className="text-xl font-bold text-content-primary">
              Control Center Locked
            </h2>
            <p className="text-xs text-content-secondary mt-1.5 leading-relaxed">
              Staff authentication required to unlock local neural tools, curriculum management, and video ingestion.
            </p>
          </div>

          {/* Error Message if present */}
          {errorMessage && (
            <div className="mb-5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">Authentication Notice</p>
                <p className="text-rose-600 dark:text-rose-200/90 text-[11px] mt-0.5">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Checking Session State */}
          {isCheckingSession && (
            <div className="py-6 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 text-brand animate-spin" />
              <p className="text-xs text-content-secondary font-medium">
                Validating staff session credentials...
              </p>
            </div>
          )}

          {/* Authorizing in Progress State */}
          {!isCheckingSession && isAuthorizing && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-brand/5 border border-brand/20 space-y-3">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 text-brand animate-spin shrink-0" />
                  <p className="text-xs font-semibold text-content-primary">
                    Browser Consent in Progress
                  </p>
                </div>
                <p className="text-[11px] text-content-secondary leading-relaxed">
                  {authStatus || "Waiting for browser approval in your default system browser (up to 90 seconds)..."}
                </p>

                {authUrl && (
                  <div className="pt-2 border-t border-border-base/50 space-y-2">
                    <p className="text-[10px] text-content-tertiary">
                      If browser did not open automatically, copy and paste this link:
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="text-[11px] flex-1 py-1"
                        onClick={() => openSystemBrowser(authUrl)}
                        leftIcon={<ExternalLink className="w-3 h-3" />}
                      >
                        Open Browser
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="text-[11px] px-2.5 py-1"
                        onClick={handleCopyLink}
                        leftIcon={copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      >
                        {copied ? "Copied" : "Copy"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <Button
                variant="ghost"
                className="w-full text-xs text-content-tertiary hover:text-content-primary"
                onClick={handleCancelLogin}
              >
                Cancel Authorization
              </Button>
            </div>
          )}

          {/* Idle State: Action Buttons */}
          {!isCheckingSession && !isAuthorizing && (
            <div className="space-y-3">
              <Button
                variant="primary"
                size="lg"
                className="w-full py-2.5 font-semibold text-xs tracking-wide shadow-lg shadow-brand/25"
                onClick={handleStartLogin}
                leftIcon={<ShieldCheck className="w-4 h-4" />}
              >
                Sign In with Staff Account
              </Button>

              <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border-base/50 text-[11px] text-content-tertiary space-y-1">
                <div className="flex items-center gap-1.5 text-content-secondary font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-brand" />
                  <span>Secure PKCE Authorization</span>
                </div>
                <p className="leading-relaxed">
                  Uses RFC 7636 PKCE token exchange with dynamic loopback port binding. No passwords stored in desktop client.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer bar */}
      <div className="w-full max-w-4xl flex items-center justify-between z-10 text-[11px] text-content-tertiary border-t border-border-base/40 pt-3">
        <div className="flex items-center gap-2">
          <Cpu className="w-3.5 h-3.5 text-brand" />
          <span>NVIDIA RTX 5080 CUDA • Faster-Whisper Local Inference</span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] text-emerald-400/90 font-medium">
            Zero Cloud AI API Costs
          </span>
          <span className="text-content-tertiary/40">•</span>
          <span>Edclipse Desktop v{APP_VERSION}</span>
        </div>
      </div>
    </div>
  );
};
