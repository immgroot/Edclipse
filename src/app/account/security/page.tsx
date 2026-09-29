"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Shield,
  ShieldCheck,
  Lock,
  Laptop,
  Monitor,
  Smartphone,
  Globe,
  RefreshCw,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Copy,
  Check,
  X,
  Wallet,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";

interface SessionItem {
  id: string;
  deviceCategory?: string;
  deviceType?: string;
  browserFamily?: string;
  browser?: string;
  osFamily?: string;
  os?: string;
  countryCode?: string | null;
  countryName?: string | null;
  location?: string | null;
  city?: string | null;
  lastSeenAt: string;
  signedInAt?: string;
  maskedIp?: string | null;
  isCurrent: boolean;
  isActive?: boolean;
}

interface TrustedDeviceItem {
  id: string;
  deviceLabel: string;
  browser: string;
  operatingSystem: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

// Minimal reusable modal
function Modal({
  isOpen,
  onClose,
  title,
  children,
  maxWidth = "max-w-md",
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div
        className={`bg-zinc-900 border border-zinc-800 rounded-2xl w-full ${maxWidth} p-6 shadow-2xl space-y-4 animate-scale-up`}
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="text-base font-bold text-zinc-100">{title}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default function SecurityPage() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);

  // 2FA state
  const [isMfaEnabled, setIsMfaEnabled] = useState(false);
  const [isMfaModalOpen, setIsMfaModalOpen] = useState(false);
  const [mfaSetupData, setMfaSetupData] = useState<{
    secret: string;
    qrDataUrl: string;
    otpauthUri: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [isEnablingMfa, setIsEnablingMfa] = useState(false);
  const [mfaError, setMfaError] = useState("");
  const [copiedMfaSecret, setCopiedMfaSecret] = useState(false);

  // Disable 2FA modal state
  const [isDisableMfaModalOpen, setIsDisableMfaModalOpen] = useState(false);
  const [disableMfaPassword, setDisableMfaPassword] = useState("");
  const [isDisablingMfa, setIsDisablingMfa] = useState(false);
  const [disableMfaError, setDisableMfaError] = useState("");

  // Sessions & Policy State
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [devicePolicy, setDevicePolicy] = useState<"SINGLE_DEVICE" | "TWO_DEVICES">("SINGLE_DEVICE");
  const [isUpdatingPolicy, setIsUpdatingPolicy] = useState(false);
  const [isRevokingSession, setIsRevokingSession] = useState<string | null>(null);
  const [isRevokingAllOther, setIsRevokingAllOther] = useState(false);

  // Trusted Devices State
  const [trustedDevices, setTrustedDevices] = useState<TrustedDeviceItem[]>([]);
  const [isRevokingTrusted, setIsRevokingTrusted] = useState<string | null>(null);
  const [isRevokingAllTrusted, setIsRevokingAllTrusted] = useState(false);

  // Notifications/Notice
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const fetchSecurityData = async () => {
    try {
      setLoading(true);
      const [meRes, sessionsRes, policyRes, trustedRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/auth/sessions", { cache: "no-store" }),
        fetch("/api/auth/device-policy", { cache: "no-store" }),
        fetch("/api/auth/trusted-devices", { cache: "no-store" }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        const u = meData.user || meData;
        setUser(u);
        setIsMfaEnabled(Boolean(u.mfaEnabled));
      }

      if (sessionsRes.ok) {
        const sData = await sessionsRes.json();
        setSessions(sData.sessions || []);
      }

      if (policyRes.ok) {
        const pData = await policyRes.json();
        if (pData.policy) {
          setDevicePolicy(pData.policy);
        }
      }

      if (trustedRes.ok) {
        const tData = await trustedRes.json();
        setTrustedDevices(tData.trustedDevices || []);
      }
    } catch (err) {
      console.error("Failed to load security data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSecurityData();
  }, []);

  const handleOpenMfaModal = async () => {
    try {
      setMfaError("");
      setMfaCode("");
      setMfaSetupData(null);
      setIsMfaModalOpen(true);

      const res = await fetch("/api/auth/mfa/setup", { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        setMfaError(data.error || "Failed to initialize 2FA setup.");
        return;
      }

      setMfaSetupData(data);
    } catch {
      setMfaError("Network error. Please try again.");
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mfaCode.length !== 6) return;

    try {
      setIsEnablingMfa(true);
      setMfaError("");

      const res = await fetch("/api/auth/mfa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: mfaCode }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMfaError(data.error || "Invalid verification code. Please check your authenticator app.");
        return;
      }

      setIsMfaEnabled(true);
      setIsMfaModalOpen(false);
      setNotice({ type: "success", message: "Two-Factor Authentication successfully enabled on your account." });
      await fetchSecurityData();
    } catch {
      setMfaError("Network error. Please try again.");
    } finally {
      setIsEnablingMfa(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disableMfaPassword) return;

    try {
      setIsDisablingMfa(true);
      setDisableMfaError("");

      const res = await fetch("/api/auth/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disableMfaPassword }),
      });

      const data = await res.json();

      if (!res.ok) {
        setDisableMfaError(data.error || "Failed to disable 2FA. Verify your password.");
        return;
      }

      setIsMfaEnabled(false);
      setIsDisableMfaModalOpen(false);
      setDisableMfaPassword("");
      setNotice({ type: "success", message: "Two-Factor Authentication disabled." });
      await fetchSecurityData();
    } catch {
      setDisableMfaError("Network error. Please try again.");
    } finally {
      setIsDisablingMfa(false);
    }
  };

  const handleUpdateDevicePolicy = async (newPolicy: "SINGLE_DEVICE" | "TWO_DEVICES") => {
    if (newPolicy === devicePolicy) return;
    try {
      setIsUpdatingPolicy(true);
      const res = await fetch("/api/auth/device-policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy: newPolicy }),
      });

      if (res.ok) {
        setDevicePolicy(newPolicy);
        setNotice({ type: "success", message: `Device sign-in policy updated to ${newPolicy === "TWO_DEVICES" ? "Up to Two Devices" : "Single Device"}.` });
        await fetchSecurityData();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to update device policy.");
      }
    } catch {
      alert("Network error updating policy.");
    } finally {
      setIsUpdatingPolicy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      setIsRevokingSession(sessionId);
      const res = await fetch(`/api/auth/sessions?sessionId=${sessionId}`, {
        method: "DELETE",
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // non-json response
      }

      if (res.ok) {
        setSessions((prev) =>
          prev.map((s) => (s.id === sessionId ? { ...s, isActive: false } : s))
        );
        setNotice({ type: "success", message: data?.message || "Session signed out successfully." });
      } else {
        setNotice({ type: "error", message: data?.error || "Failed to sign out session." });
      }
    } catch {
      setNotice({ type: "error", message: "Network connection error while signing out session." });
    } finally {
      setIsRevokingSession(null);
    }
  };

  const handleRevokeAllOtherSessions = async () => {
    if (!confirm("Are you sure you want to sign out all other devices?")) return;

    try {
      setIsRevokingAllOther(true);
      const res = await fetch("/api/auth/sessions/revoke-all", {
        method: "POST",
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // non-json response
      }

      if (res.ok) {
        setSessions((prev) =>
          prev.map((s) => (s.isCurrent ? s : { ...s, isActive: false }))
        );
        setNotice({ type: "success", message: data?.message || "All other devices signed out." });
      } else {
        setNotice({ type: "error", message: data?.error || "Failed to sign out other devices." });
      }
    } catch {
      setNotice({ type: "error", message: "Network connection error while signing out other devices." });
    } finally {
      setIsRevokingAllOther(false);
    }
  };

  const handleRevokeTrustedDevice = async (deviceId: string) => {
    try {
      setIsRevokingTrusted(deviceId);
      const res = await fetch(`/api/auth/trusted-devices?id=${deviceId}`, {
        method: "DELETE",
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {}

      if (res.ok) {
        setTrustedDevices((prev) => prev.filter((d) => d.id !== deviceId));
        setNotice({
          type: "success",
          message: data?.message || "Trusted device removed successfully.",
        });
      } else {
        setNotice({
          type: "error",
          message: data?.error || "Failed to remove trusted device.",
        });
      }
    } catch {
      setNotice({
        type: "error",
        message: "Network connection error while removing trusted device.",
      });
    } finally {
      setIsRevokingTrusted(null);
    }
  };

  const handleRevokeAllTrustedDevices = async () => {
    if (
      !confirm(
        "Are you sure you want to remove trust from ALL browsers? Every browser will require two-factor verification on the next login."
      )
    ) {
      return;
    }

    try {
      setIsRevokingAllTrusted(true);
      const res = await fetch("/api/auth/trusted-devices?all=true", {
        method: "DELETE",
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {}

      if (res.ok) {
        setTrustedDevices([]);
        setNotice({
          type: "success",
          message: data?.message || "All trusted devices removed successfully.",
        });
      } else {
        setNotice({
          type: "error",
          message: data?.error || "Failed to remove all trusted devices.",
        });
      }
    } catch {
      setNotice({
        type: "error",
        message: "Network connection error while removing trusted devices.",
      });
    } finally {
      setIsRevokingAllTrusted(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <Navbar user={user} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 space-y-8">
        {/* Navigation Breadcrumb / Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
              <Link href="/account" className="hover:text-zinc-200 transition-colors">
                Account
              </Link>
              <span>/</span>
              <span className="text-violet-400 font-medium">Security &amp; Sessions</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-2.5">
              <Shield className="w-6 h-6 text-violet-400" />
              <span>Account Security &amp; Devices</span>
            </h1>
          </div>

          {/* Quick Subpage Navigation */}
          <div className="flex items-center gap-1.5 bg-zinc-900/80 p-1 rounded-xl border border-zinc-800 text-xs font-medium max-w-full overflow-x-auto no-scrollbar scroll-smooth">
            <Link
              href="/account"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Overview
            </Link>
            <span className="px-3 py-1.5 rounded-lg bg-violet-500/10 text-violet-400 border border-violet-500/30 whitespace-nowrap">
              Security &amp; Sessions
            </span>
            <Link
              href="/wallet"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Wallet &amp; Payments
            </Link>
            <Link
              href="/rewards"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Rewards
            </Link>
            <Link
              href="/subscribe"
              className="px-3 py-1.5 rounded-lg text-violet-400 hover:text-violet-300 hover:bg-violet-950/40 transition-colors whitespace-nowrap"
            >
              Subscribe Store
            </Link>
          </div>
        </div>

        {/* Global Notice */}
        {notice && (
          <div
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs animate-fade-in ${
              notice.type === "success"
                ? "bg-emerald-950/40 border-emerald-500/40 text-emerald-300"
                : "bg-rose-950/40 border-rose-500/40 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="text-xs opacity-75 hover:opacity-100 underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 1. Two-Factor Authentication (TOTP) Card */}
          <div className="p-6 sm:p-7 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-zinc-200 text-sm font-bold">
                  <ShieldCheck className={`w-4 h-4 ${isMfaEnabled ? "text-emerald-400" : "text-zinc-400"}`} />
                  <span>Two-Factor Authentication (2FA)</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                    isMfaEnabled
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : "bg-zinc-800 text-zinc-400 border-zinc-700"
                  }`}
                >
                  {isMfaEnabled ? "Active" : "Disabled"}
                </span>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">
                Protect your account with a 6-digit TOTP security code from your authenticator app (Google Authenticator, Apple Passwords, 1Password, or Bitwarden) during login.
              </p>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 font-mono">
                {isMfaEnabled ? "Algorithm: SHA1 • Period: 30s" : "Status: Not configured"}
              </span>
              {isMfaEnabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setDisableMfaError("");
                    setDisableMfaPassword("");
                    setIsDisableMfaModalOpen(true);
                  }}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-700/50 border border-zinc-700 text-zinc-300 transition-colors cursor-pointer"
                >
                  Disable 2FA
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenMfaModal}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/30 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Enable 2FA</span>
                </button>
              )}
            </div>
          </div>

          {/* 2. Device Login Policy Card */}
          <div className="p-6 sm:p-7 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-zinc-200 text-sm font-bold">
                  <Laptop className="w-4 h-4 text-violet-400" />
                  <span>Device Sign-In Policy</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-violet-500/10 text-violet-300 border border-violet-500/30">
                  {devicePolicy === "TWO_DEVICES" ? "MAX 2 DEVICES" : "SINGLE DEVICE"}
                </span>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed">
                Control how many simultaneous devices you can remain signed into.
              </p>

              <div className="space-y-2 pt-1">
                {/* Option 1: Single Device */}
                <label
                  onClick={() => handleUpdateDevicePolicy("SINGLE_DEVICE")}
                  className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    devicePolicy === "SINGLE_DEVICE"
                      ? "bg-violet-950/30 border-violet-700/60 text-zinc-100"
                      : "bg-zinc-950/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="devicePolicy"
                    checked={devicePolicy === "SINGLE_DEVICE"}
                    onChange={() => handleUpdateDevicePolicy("SINGLE_DEVICE")}
                    className="mt-0.5 text-violet-600 focus:ring-violet-500"
                  />
                  <div className="text-xs">
                    <span className="font-semibold block text-zinc-200">
                      Single Device (Recommended)
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Signing in from a new browser or device immediately logs out previous sessions.
                    </span>
                  </div>
                </label>

                {/* Option 2: Up to Two Devices */}
                <label
                  onClick={() => handleUpdateDevicePolicy("TWO_DEVICES")}
                  className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    devicePolicy === "TWO_DEVICES"
                      ? "bg-violet-950/30 border-violet-700/60 text-zinc-100"
                      : "bg-zinc-950/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <input
                    type="radio"
                    name="devicePolicy"
                    checked={devicePolicy === "TWO_DEVICES"}
                    onChange={() => handleUpdateDevicePolicy("TWO_DEVICES")}
                    className="mt-0.5 text-violet-600 focus:ring-violet-500"
                  />
                  <div className="text-xs">
                    <span className="font-semibold block text-zinc-200">
                      Up to Two Devices
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Stay signed in on 2 devices simultaneously (e.g. desktop + mobile). A 3rd sign-in logs out the oldest device.
                    </span>
                  </div>
                </label>
              </div>
            </div>

            {isUpdatingPolicy && (
              <div className="text-[11px] text-violet-400 flex items-center gap-1.5 animate-pulse">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Updating policy...</span>
              </div>
            )}
          </div>

          {/* 3. Active Devices & Sessions Card */}
          {(() => {
            const activeSessions = sessions.filter((s) => s.isActive !== false);
            const signedOutSessions = sessions.filter((s) => s.isActive === false);

            return (
              <div className="lg:col-span-2 p-6 sm:p-7 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-800">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-violet-400" />
                    <h4 className="text-sm font-bold text-zinc-100">
                      Active Devices &amp; Sessions ({activeSessions.length})
                    </h4>
                  </div>

                  {activeSessions.filter((s) => !s.isCurrent).length > 0 && (
                    <button
                      type="button"
                      onClick={handleRevokeAllOtherSessions}
                      disabled={isRevokingAllOther}
                      className="self-start sm:self-auto px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-700/50 border border-zinc-700 text-zinc-300 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isRevokingAllOther ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5" />
                      )}
                      <span>Sign Out All Other Devices</span>
                    </button>
                  )}
                </div>

                {activeSessions.length === 0 ? (
                  <p className="text-xs text-zinc-500 italic py-2">
                    No active sessions found.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {activeSessions.map((sess) => {
                      const browser = sess.browserFamily || sess.browser || "Browser";
                      const os = sess.osFamily || sess.os || "Unknown OS";
                      const rawCat = (sess.deviceCategory || sess.deviceType || "Desktop").toLowerCase();
                      const isMobile = rawCat === "mobile" || /iphone|android/i.test(os);
                      const isTablet = rawCat === "tablet" || /ipad/i.test(os);
                      const DeviceIcon = isMobile ? Smartphone : isTablet ? Smartphone : Monitor;
                      const locationStr = sess.location || sess.countryName || "Location unavailable";

                      return (
                        <div
                          key={sess.id}
                          className={`p-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                            sess.isCurrent
                              ? "bg-violet-950/20 border-violet-700/40"
                              : "bg-zinc-950/60 border-zinc-800/80"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`p-2.5 rounded-xl ${sess.isCurrent ? "bg-violet-600/20 text-violet-400" : "bg-zinc-800/80 text-zinc-400"}`}>
                              <DeviceIcon className="w-4 h-4" />
                            </div>

                            <div className="min-w-0 text-xs">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-zinc-100 truncate">
                                  {browser} on {os}
                                </span>
                                {sess.isCurrent && (
                                  <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    THIS DEVICE
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 mt-0.5">
                                <span className="flex items-center gap-1 text-zinc-300">
                                  <Globe className="w-3 h-3 text-zinc-500" />
                                  <span>{locationStr}</span>
                                </span>
                                <span>•</span>
                                <span>
                                  Last active:{" "}
                                  {Date.now() - new Date(sess.lastSeenAt).getTime() < 120000
                                    ? "Now"
                                    : new Date(sess.lastSeenAt).toLocaleDateString("en-US", {
                                        month: "short",
                                        day: "numeric",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                </span>
                                {sess.signedInAt && (
                                  <>
                                    <span>•</span>
                                    <span className="text-zinc-500">
                                      Signed in:{" "}
                                      {new Date(sess.signedInAt).toLocaleDateString("en-US", {
                                        month: "short",
                                        day: "numeric",
                                      })}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {!sess.isCurrent && (
                            <button
                              type="button"
                              onClick={() => handleRevokeSession(sess.id)}
                              disabled={isRevokingSession === sess.id}
                              className="px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-400 hover:text-rose-300 hover:bg-rose-950/40 border border-transparent hover:border-rose-800/50 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                              title="Sign out this device"
                            >
                              {isRevokingSession === sess.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <span>Sign Out</span>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Recent Sign-Out History */}
                {signedOutSessions.length > 0 && (
                  <div className="pt-4 border-t border-zinc-800/70 space-y-2.5">
                    <h5 className="text-xs font-semibold text-zinc-400">
                      Recent Sign-Out History ({signedOutSessions.length})
                    </h5>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {signedOutSessions.map((sess) => {
                        const browser = sess.browserFamily || sess.browser || "Browser";
                        const os = sess.osFamily || sess.os || "Unknown OS";
                        const rawCat = (sess.deviceCategory || sess.deviceType || "Desktop").toLowerCase();
                        const isMobile = rawCat === "mobile" || /iphone|android/i.test(os);
                        const isTablet = rawCat === "tablet" || /ipad/i.test(os);
                        const DeviceIcon = isMobile ? Smartphone : isTablet ? Smartphone : Monitor;
                        const locationStr = sess.location || sess.countryName || "Location unavailable";

                        return (
                          <div
                            key={sess.id}
                            className="p-3 rounded-xl border border-zinc-800/60 bg-zinc-950/40 flex items-center justify-between gap-3 opacity-60 hover:opacity-100 transition-opacity"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="p-2 rounded-lg bg-zinc-900 text-zinc-500">
                                <DeviceIcon className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0 text-xs">
                                <span className="font-medium text-zinc-300 truncate block">
                                  {browser} on {os}
                                </span>
                                <span className="text-[10px] text-zinc-500 truncate block">
                                  {locationStr} • Signed out
                                </span>
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded text-[9px] font-medium bg-zinc-800 text-zinc-500 shrink-0">
                              Signed Out
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4. Trusted Devices (30-Day MFA Trust) Card */}
          <div className="lg:col-span-2 p-6 sm:p-7 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <h4 className="text-sm font-bold text-zinc-100">
                  Trusted Devices ({trustedDevices.length})
                </h4>
              </div>

              {trustedDevices.length > 0 && (
                <button
                  type="button"
                  onClick={handleRevokeAllTrustedDevices}
                  disabled={isRevokingAllTrusted}
                  className="self-start sm:self-auto px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-700/50 border border-zinc-700 text-zinc-300 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isRevokingAllTrusted ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <X className="w-3.5 h-3.5" />
                  )}
                  <span>Remove All Trusted Devices</span>
                </button>
              )}
            </div>

            <p className="text-xs text-zinc-400">
              Browsers that skip two-factor authentication for up to 30 days. You can remove trust anytime.
            </p>

            {trustedDevices.length === 0 ? (
              <div className="p-4 rounded-xl bg-zinc-950/40 border border-zinc-800/60 text-center space-y-1">
                <p className="text-xs text-zinc-400 font-medium">No trusted devices registered.</p>
                <p className="text-[11px] text-zinc-500">
                  You can choose &ldquo;Trust this device for 30 days&rdquo; during your next two-factor login.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {trustedDevices.map((dev) => (
                  <div
                    key={dev.id}
                    className={`p-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      dev.isCurrent
                        ? "bg-emerald-950/20 border-emerald-700/40"
                        : "bg-zinc-950/60 border-zinc-800/80"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`p-2.5 rounded-xl ${
                          dev.isCurrent
                            ? "bg-emerald-600/20 text-emerald-400"
                            : "bg-zinc-800/80 text-zinc-400"
                        }`}
                      >
                        <Laptop className="w-4 h-4" />
                      </div>

                      <div className="min-w-0 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-zinc-100 truncate">
                            {dev.deviceLabel}
                          </span>
                          {dev.isCurrent && (
                            <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              THIS BROWSER
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400 mt-0.5">
                          <span>
                            Trusted until{" "}
                            {new Date(dev.expiresAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                          <span>•</span>
                          <span>
                            Last used{" "}
                            {new Date(dev.lastUsedAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRevokeTrustedDevice(dev.id)}
                      disabled={isRevokingTrusted === dev.id}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-400 hover:text-rose-300 hover:bg-rose-950/40 border border-transparent hover:border-rose-800/50 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                      title="Remove trust for this browser"
                    >
                      {isRevokingTrusted === dev.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>Remove Trust</span>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Student 2FA Setup Modal */}
      {isMfaModalOpen && (
        <Modal
          isOpen={isMfaModalOpen}
          onClose={() => setIsMfaModalOpen(false)}
          title="Setup Two-Factor Authentication (TOTP)"
          maxWidth="max-w-md"
        >
          <div className="space-y-5">
            <div className="space-y-1">
              <p className="text-xs text-zinc-300">
                Scan this QR code with your authenticator app (Google Authenticator, Apple Passwords, 1Password, Bitwarden, etc.):
              </p>
            </div>

            {mfaSetupData?.qrDataUrl ? (
              <div className="flex flex-col items-center justify-center p-4 bg-zinc-950 rounded-2xl border border-zinc-800">
                <div className="p-3 bg-white rounded-xl shadow-md">
                  <img
                    src={mfaSetupData.qrDataUrl}
                    alt="Two-Factor Authentication QR Code"
                    className="w-44 h-44 object-contain"
                  />
                </div>
                <span className="text-[10px] text-zinc-500 font-mono mt-2">
                  ISO/IEC 18004 Compliant TOTP Matrix
                </span>
              </div>
            ) : (
              <div className="h-48 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-500 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin mr-2" />
                Generating secure secret...
              </div>
            )}

            {/* Manual Secret String */}
            {mfaSetupData?.secret && (
              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 text-center space-y-1.5">
                <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                  Can't scan? Enter this key manually:
                </span>
                <div className="flex items-center justify-center gap-2">
                  <code className="text-xs font-mono font-bold text-amber-300 tracking-wider">
                    {mfaSetupData.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(mfaSetupData.secret);
                      setCopiedMfaSecret(true);
                      setTimeout(() => setCopiedMfaSecret(false), 2000);
                    }}
                    className="p-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded transition-colors cursor-pointer"
                    title="Copy Key"
                  >
                    {copiedMfaSecret ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Code Verification Form */}
            <form onSubmit={handleEnableMfa} className="space-y-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Enter the 6-digit code from your app:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  required
                  className="w-full text-center tracking-[0.3em] font-mono font-extrabold text-xl py-2.5 bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl text-zinc-100 placeholder:text-zinc-700 transition-colors"
                />
              </div>

              {mfaError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{mfaError}</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isEnablingMfa || mfaCode.length !== 6}
                  className="flex-1 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-900/30 transition-all cursor-pointer"
                >
                  {isEnablingMfa ? "Verifying..." : "Verify & Enable 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsMfaModalOpen(false)}
                  className="py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Disable 2FA Password Confirmation Modal */}
      {isDisableMfaModalOpen && (
        <Modal
          isOpen={isDisableMfaModalOpen}
          onClose={() => setIsDisableMfaModalOpen(false)}
          title="Disable Two-Factor Authentication"
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p>
                Disabling two-factor authentication will remove the extra security check required during login.
              </p>
            </div>

            <form onSubmit={handleDisableMfa} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Enter your account password to confirm:
                </label>
                <input
                  type="password"
                  value={disableMfaPassword}
                  onChange={(e) => setDisableMfaPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                />
              </div>

              {disableMfaError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{disableMfaError}</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isDisablingMfa || !disableMfaPassword}
                  className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer"
                >
                  {isDisablingMfa ? "Disabling..." : "Confirm & Disable 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsDisableMfaModalOpen(false)}
                  className="py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}
