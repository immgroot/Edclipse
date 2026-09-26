"use client";

import React, { useState, useEffect } from "react";
import {
  Settings,
  Shield,
  CheckCircle2,
  Save,
  KeyRound,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

export default function AdminSettingsPage() {
  const { success, error } = useToast();

  const [siteName, setSiteName] = useState("EDCLIPSE");
  const [siteDescription, setSiteDescription] = useState("Premium learning. Within reach.");
  const [defaultPlaybackSpeed, setDefaultPlaybackSpeed] = useState(1.0);
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [videoWatermarkEnabled, setVideoWatermarkEnabled] = useState(true);

  const [systemInfo, setSystemInfo] = useState<{
    hasAdminPasscode: boolean;
    hasStudentPasscode: boolean;
    databaseProvider: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // MFA State
  const [mfaData, setMfaData] = useState<{
    mfaEnabled: boolean;
    secret?: string;
    otpAuthUrl?: string;
    qrSvg?: string;
    qrDataUrl?: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [isSubmittingMfa, setIsSubmittingMfa] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const loadMfa = async () => {
    try {
      const res = await fetch("/api/admin/mfa");
      if (res.ok) {
        const data = await res.json();
        setMfaData(data);
      }
    } catch {
      // MFA load optional
    }
  };

  const handleResetSecret = async () => {
    try {
      setIsSubmittingMfa(true);
      const res = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset-setup" }),
      });
      if (res.ok) {
        const data = await res.json();
        setMfaData(data);
        success("New MFA secret generated.");
      }
    } catch {
      error("Failed to generate new secret.");
    } finally {
      setIsSubmittingMfa(false);
    }
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/admin/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            setSiteName(data.settings.siteName || "EDCLIPSE");
            setSiteDescription(data.settings.siteDescription || "Premium learning. Within reach.");
            setDefaultPlaybackSpeed(data.settings.defaultPlaybackSpeed || 1.0);
            setAutoplayNext(data.settings.autoplayNext !== false);
            setVideoWatermarkEnabled(data.settings.videoWatermarkEnabled !== false);
          }
          if (data.systemInfo) {
            setSystemInfo(data.systemInfo);
          }
        }
      } catch {
        error("Failed to load settings");
      } finally {
        setIsLoading(false);
      }
    }

    load();
    loadMfa();
  }, [error]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteName: siteName.trim(),
          siteDescription: siteDescription.trim(),
          defaultPlaybackSpeed: parseFloat(String(defaultPlaybackSpeed)),
          autoplayNext,
          videoWatermarkEnabled,
        }),
      });

      if (res.ok) {
        success("Settings updated successfully");
      } else {
        error("Failed to update settings");
      }
    } catch {
      error("Error saving settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaData?.secret || !mfaCode.trim() || isSubmittingMfa) return;

    setIsSubmittingMfa(true);
    try {
      const res = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enable",
          secret: mfaData.secret,
          token: mfaCode.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success("Two-Factor Authentication enabled!");
        setMfaCode("");
        loadMfa();
      } else {
        error(data.error || "Failed to verify 2FA code.");
      }
    } catch {
      error("Network error enabling 2FA.");
    } finally {
      setIsSubmittingMfa(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePassword || isSubmittingMfa) return;

    setIsSubmittingMfa(true);
    try {
      const res = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disable",
          password: disablePassword,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success("Two-Factor Authentication disabled.");
        setDisablePassword("");
        loadMfa();
      } else {
        error(data.error || "Failed to disable 2FA. Check password.");
      }
    } catch {
      error("Network error disabling 2FA.");
    } finally {
      setIsSubmittingMfa(false);
    }
  };

  const handleCopySecret = () => {
    if (!mfaData?.secret) return;
    navigator.clipboard.writeText(mfaData.secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-3xl animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-zinc-100 flex items-center gap-2">
          <Settings className="w-6 h-6 text-amber-400" />
          <span>Platform Settings</span>
        </h1>
        <p className="text-xs text-zinc-400 mt-1">
          Configure site branding, anti-piracy watermarking, and administrator two-factor security.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Branding & Metadata */}
        <div className="p-6 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-4">
          <h2 className="text-sm font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
            Branding &amp; Metadata
          </h2>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Website Name
            </label>
            <input
              type="text"
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
              Tagline / Subtitle
            </label>
            <input
              type="text"
              value={siteDescription}
              onChange={(e) => setSiteDescription(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500 transition-colors"
            />
          </div>
        </div>

        {/* Video Learning Experience Defaults & Watermarking */}
        <div className="p-6 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-4">
          <h2 className="text-sm font-semibold text-zinc-200 border-b border-zinc-800 pb-2">
            Video Player &amp; Anti-Piracy Protection
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-1">
                Default Playback Speed
              </label>
              <select
                value={defaultPlaybackSpeed}
                onChange={(e) => setDefaultPlaybackSpeed(parseFloat(e.target.value))}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm text-zinc-100 focus:border-amber-500"
              >
                <option value={0.75}>0.75x</option>
                <option value={1.0}>1.0x (Normal)</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
                <option value={2.0}>2.0x</option>
              </select>
            </div>

            <div className="flex flex-col justify-end">
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-zinc-200 py-3">
                <input
                  type="checkbox"
                  checked={autoplayNext}
                  onChange={(e) => setAutoplayNext(e.target.checked)}
                  className="w-4 h-4 rounded border-zinc-700 bg-zinc-800 text-amber-500 accent-amber-500"
                />
                <span>Autoplay Next Lecture when completed</span>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-zinc-800">
            <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={videoWatermarkEnabled}
                onChange={(e) => setVideoWatermarkEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-700 bg-zinc-800 text-amber-500 accent-amber-500"
              />
              <span className="font-medium">Enable Dynamic Drifting Video Watermark</span>
            </label>
            <p className="text-[11px] text-zinc-400 mt-1 pl-6">
              Renders a translucent, drifting watermark containing the student&apos;s masked email and student ID across video playback to prevent unauthorized screen recordings and piracy.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Saving..." : "Save Platform Settings"}</span>
          </button>
        </div>
      </form>

      {/* Administrator Multi-Factor Authentication (MFA) Section */}
      <div className="p-6 bg-zinc-900/60 border border-zinc-800 rounded-xl space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
          <div className="flex items-center gap-2 text-violet-400">
            <ShieldCheck className="w-4 h-4" />
            <h2 className="text-sm font-semibold text-zinc-200">
              Administrator Two-Factor Authentication (2FA / TOTP)
            </h2>
          </div>
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
              mfaData?.mfaEnabled
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                : "bg-zinc-800 text-zinc-400"
            }`}
          >
            {mfaData?.mfaEnabled ? "Enabled" : "Disabled"}
          </span>
        </div>

        <p className="text-xs text-zinc-400 leading-relaxed">
          Standard RFC 6238 TOTP two-factor authentication compatible with Google Authenticator, Authy, and 1Password.
        </p>

        {mfaData?.mfaEnabled ? (
          <div className="space-y-4 p-4 rounded-xl bg-emerald-950/20 border border-emerald-900/40">
            <div className="flex items-center gap-2 text-emerald-300 text-xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Two-factor authentication is active on your administrator account.</span>
            </div>

            <form onSubmit={handleDisableMfa} className="space-y-2 pt-2 border-t border-emerald-900/40">
              <label className="block text-[11px] text-zinc-400">
                To disable 2FA, enter your administrator password:
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 flex-1 focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={isSubmittingMfa || !disablePassword}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-medium rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingMfa ? "Disabling..." : "Disable 2FA"}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-4 p-5 rounded-xl bg-zinc-950 border border-zinc-800">
            <div className="space-y-3">
              <div>
                <span className="text-xs font-semibold text-zinc-100 block">
                  Step 1: Scan QR Code with Authenticator App
                </span>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Scan this QR code using Google Authenticator, Authy, 1Password, or Apple Passwords:
                </p>
              </div>

              {mfaData?.qrDataUrl ? (
                <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 p-3 rounded-xl bg-zinc-900/50 border border-zinc-800/80">
                  <div className="bg-white p-2.5 rounded-xl shadow-lg border border-zinc-700 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={mfaData.qrDataUrl}
                      alt="TOTP Setup QR Code"
                      className="w-40 h-40 object-contain"
                    />
                  </div>
                  <div className="space-y-2 text-xs flex-1 w-full">
                    <span className="text-[11px] text-zinc-400 font-medium block">
                      Manual Secret Key:
                    </span>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <code className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-amber-400 tracking-wider select-all flex-1 break-all">
                        {mfaData?.secret || "Generating secret..."}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopySecret}
                        className="p-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors cursor-pointer shrink-0"
                        title="Copy secret key"
                      >
                        {copiedSecret ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-500">
                      Issuer: <strong className="text-zinc-400">Edclipse Admin</strong> • Algorithm: SHA-1 • 6 Digits
                    </p>
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={handleResetSecret}
                        disabled={isSubmittingMfa}
                        className="text-[11px] text-zinc-500 hover:text-zinc-300 underline transition-colors cursor-pointer"
                      >
                        Generate new secret key
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-6 text-center rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-500 text-xs">
                  Loading QR Code...
                </div>
              )}
            </div>

            <form onSubmit={handleEnableMfa} className="space-y-2 pt-3 border-t border-zinc-800">
              <span className="text-xs font-semibold text-zinc-200 block">
                Step 2: Verify 6-Digit Code
              </span>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  required
                  className="bg-zinc-900 border border-zinc-800 focus:border-violet-500 rounded-lg px-3 py-1.5 text-xs text-center font-mono tracking-widest text-zinc-100 w-32"
                />
                <button
                  type="submit"
                  disabled={isSubmittingMfa || mfaCode.length < 6}
                  className="px-4 py-1.5 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingMfa ? "Verifying..." : "Verify & Enable 2FA"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
