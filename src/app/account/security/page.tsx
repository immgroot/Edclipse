"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Laptop,
  Monitor,
  Smartphone,
  Mail,
  FileCode,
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
  Download,
  KeyRound,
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

interface DesktopDeviceItem {
  id: string;
  clientDeviceId: string;
  deviceLabel: string;
  osVersion: string;
  appVersion: string;
  status: "ACTIVE" | "REVOKED";
  isActive: boolean;
  lastSeenAt: string;
  enrolledAt?: string;
  revokedAt?: string | null;
  revokedReason?: string | null;
}

interface MfaPolicyStatus {
  status: "OPTIONAL" | "ENROLLED" | "GRACE_PERIOD" | "ENFORCED";
  isStaff: boolean;
  isFounderOrAdmin: boolean;
  mfaRequired: boolean;
  daysRemaining: number | null;
  deadline: string | null;
}

interface MfaStatusData {
  mfaEnabled: boolean;
  mfaTotpEnabled: boolean;
  mfaEmailEnabled: boolean;
  mfaPreferredMethod: "TOTP" | "EMAIL" | null;
  activeMethods: string[];
  policy?: MfaPolicyStatus;
  recoveryCodesCount: number;
}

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
        className={`bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl w-full ${maxWidth} p-6 shadow-2xl space-y-4 animate-scale-up max-h-[90vh] overflow-y-auto text-stone-900 dark:text-zinc-100`}
      >
        <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
          <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">{title}</h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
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

  // MFA Unified Status
  const [mfaStatus, setMfaStatus] = useState<MfaStatusData | null>(null);

  // TOTP Setup Modal State (with Bug 5 Step-Up Verification support)
  const [isTotpModalOpen, setIsTotpModalOpen] = useState(false);
  const [totpStage, setTotpStage] = useState<"STEP_UP" | "SHOW_QR">("SHOW_QR");
  const [totpStepUpCode, setTotpStepUpCode] = useState("");
  const [isSubmittingStepUp, setIsSubmittingStepUp] = useState(false);
  const [totpSetupData, setTotpSetupData] = useState<{
    secret: string;
    qrDataUrl: string;
    otpAuthUrl: string;
  } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [isEnablingTotp, setIsEnablingTotp] = useState(false);
  const [totpError, setTotpError] = useState("");
  const [copiedTotpSecret, setCopiedTotpSecret] = useState(false);

  // Email 2FA Setup Modal State
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailSentNotice, setEmailSentNotice] = useState<string | null>(null);
  const [isEnablingEmail, setIsEnablingEmail] = useState(false);
  const [emailMfaError, setEmailMfaError] = useState("");

  // Disable MFA Modal State (with Bug 6 Step-Up & Policy Enforced checks)
  const [isDisableModalOpen, setIsDisableModalOpen] = useState(false);
  const [disableMethod, setDisableMethod] = useState<"TOTP" | "EMAIL" | "ALL">("ALL");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableMfaCode, setDisableMfaCode] = useState("");
  const [isDisabling, setIsDisabling] = useState(false);
  const [disableError, setDisableError] = useState("");

  // Recovery Codes Modal State
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [isGeneratingRecovery, setIsGeneratingRecovery] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const [displayRecoveryCodes, setDisplayRecoveryCodes] = useState<string[] | null>(null);
  const [copiedAllRecovery, setCopiedAllRecovery] = useState(false);

  // Sessions & Policy State (Bug 4 Staff Multi-Session Support)
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [isStaffUser, setIsStaffUser] = useState(false);
  const [effectivePolicy, setEffectivePolicy] = useState<string>("SINGLE_DEVICE");
  const [maxAllowedSessions, setMaxAllowedSessions] = useState<number>(1);
  const [devicePolicy, setDevicePolicy] = useState<"SINGLE_DEVICE" | "TWO_DEVICES">("SINGLE_DEVICE");
  const [isUpdatingPolicy, setIsUpdatingPolicy] = useState(false);
  const [isRevokingSession, setIsRevokingSession] = useState<string | null>(null);
  const [isRevokingAllOther, setIsRevokingAllOther] = useState(false);

  // Desktop Devices State (Bug 7 Authorized Desktop Applications)
  const [desktopDevices, setDesktopDevices] = useState<DesktopDeviceItem[]>([]);
  const [isRevokeDesktopModalOpen, setIsRevokeDesktopModalOpen] = useState(false);
  const [revokeTargetDevice, setRevokeTargetDevice] = useState<DesktopDeviceItem | null>(null);
  const [isRevokingAllDesktop, setIsRevokingAllDesktop] = useState(false);
  const [revokeDesktopPassword, setRevokeDesktopPassword] = useState("");
  const [revokeDesktopMfaCode, setRevokeDesktopMfaCode] = useState("");
  const [isSubmittingDesktopRevocation, setIsSubmittingDesktopRevocation] = useState(false);
  const [revokeDesktopError, setRevokeDesktopError] = useState("");

  // Account-Wide Sign Out Everywhere State (Bug 7 / 8.7)
  const [isSignOutEverywhereModalOpen, setIsSignOutEverywhereModalOpen] = useState(false);
  const [signOutEverywherePassword, setSignOutEverywherePassword] = useState("");
  const [signOutEverywhereMfaCode, setSignOutEverywhereMfaCode] = useState("");
  const [isSigningOutEverywhere, setIsSigningOutEverywhere] = useState(false);
  const [signOutEverywhereError, setSignOutEverywhereError] = useState("");

  // Trusted Devices State
  const [trustedDevices, setTrustedDevices] = useState<TrustedDeviceItem[]>([]);
  const [isRevokingTrusted, setIsRevokingTrusted] = useState<string | null>(null);
  const [isRevokingAllTrusted, setIsRevokingAllTrusted] = useState(false);

  // Notifications
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Countdown timer for email OTP cooldown
  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [emailCooldown]);

  const fetchSecurityData = async () => {
    try {
      setLoading(true);
      const [meRes, sessionsRes, policyRes, trustedRes, mfaRes, desktopRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/auth/sessions", { cache: "no-store" }),
        fetch("/api/auth/device-policy", { cache: "no-store" }),
        fetch("/api/auth/trusted-devices", { cache: "no-store" }),
        fetch("/api/auth/mfa/status", { cache: "no-store" }),
        fetch("/api/auth/desktop-devices", { cache: "no-store" }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        const resolvedUser = meData.user || meData;
        setUser(resolvedUser);
      }

      if (sessionsRes.ok) {
        const sData = await sessionsRes.json();
        setSessions(sData.sessions || []);
        if (typeof sData.isStaff === "boolean") {
          setIsStaffUser(sData.isStaff);
        }
        if (sData.effectivePolicy) {
          setEffectivePolicy(sData.effectivePolicy);
        }
        if (sData.maxAllowedSessions) {
          setMaxAllowedSessions(sData.maxAllowedSessions);
        }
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

      if (mfaRes.ok) {
        const mData: MfaStatusData = await mfaRes.json();
        setMfaStatus(mData);
        if (mData.policy?.isStaff) {
          setIsStaffUser(true);
        }
      }

      if (desktopRes.ok) {
        const dData = await desktopRes.json();
        setDesktopDevices(dData.devices || []);
        if (typeof dData.isStaff === "boolean") {
          setIsStaffUser(dData.isStaff);
        }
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

  // --- Handlers for TOTP (Bug 5: Step-Up verification on replace) ---
  const requestTotpSetupSecret = async (mfaCodeParam?: string) => {
    try {
      setIsSubmittingStepUp(true);
      setTotpError("");

      const res = await fetch("/api/auth/mfa/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mfaCodeParam ? { mfaCode: mfaCodeParam } : {}),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.code === "STEP_UP_MFA_REQUIRED") {
          setTotpStage("STEP_UP");
          setTotpError("Verification code required to modify two-factor configuration.");
          return;
        }
        setTotpError(data.error || "Failed to initialize Authenticator setup.");
        return;
      }

      setTotpSetupData(data);
      setTotpStage("SHOW_QR");
    } catch {
      setTotpError("Network error. Please try again.");
    } finally {
      setIsSubmittingStepUp(false);
    }
  };

  const handleOpenTotpModal = async () => {
    setTotpError("");
    setTotpCode("");
    setTotpStepUpCode("");
    setTotpSetupData(null);
    setIsTotpModalOpen(true);

    if (mfaStatus?.mfaTotpEnabled) {
      // Require step-up first before generating new secret
      setTotpStage("STEP_UP");
    } else {
      setTotpStage("SHOW_QR");
      await requestTotpSetupSecret();
    }
  };

  const handleTotpStepUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totpStepUpCode.length !== 6) return;
    await requestTotpSetupSecret(totpStepUpCode);
  };

  const handleCancelTotpSetup = async () => {
    setIsTotpModalOpen(false);
    setTotpSetupData(null);
    setTotpCode("");
    setTotpStepUpCode("");
    setTotpError("");
    try {
      await fetch("/api/auth/mfa/setup", { method: "DELETE" });
    } catch {}
  };

  const handleEnableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totpCode.length !== 6) return;

    try {
      setIsEnablingTotp(true);
      setTotpError("");

      const res = await fetch("/api/auth/mfa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode }),
      });

      const data = await res.json();

      if (!res.ok) {
        setTotpError(data.error || "Invalid verification code. Please check your authenticator app.");
        return;
      }

      setIsTotpModalOpen(false);
      setNotice({ type: "success", message: "Authenticator App 2FA successfully activated on your account." });
      await fetchSecurityData();

      // If fresh recovery codes were generated, show recovery modal
      if (data.recoveryCodes && Array.isArray(data.recoveryCodes)) {
        setDisplayRecoveryCodes(data.recoveryCodes);
        setIsRecoveryModalOpen(true);
      }
    } catch {
      setTotpError("Network error. Please try again.");
    } finally {
      setIsEnablingTotp(false);
    }
  };

  // --- Handlers for Email 2FA (No automatic dispatch on modal open) ---
  const handleOpenEmailModal = () => {
    setEmailMfaError("");
    setEmailCode("");
    setEmailSentNotice(null);
    setIsEmailModalOpen(true);
  };

  const dispatchSetupEmailOtp = async () => {
    if (emailSending || emailCooldown > 0) return;
    try {
      setEmailSending(true);
      setEmailMfaError("");
      setEmailSentNotice(null);

      const res = await fetch("/api/auth/mfa/send-email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      const data = await res.json();
      if (!res.ok) {
        setEmailMfaError(data.error || "Failed to dispatch verification email.");
      } else {
        setEmailSentNotice(data.message || "A 6-digit code has been sent to your email address.");
        setEmailCooldown(data.cooldownSeconds || 60);
      }
    } catch {
      setEmailMfaError("Network connection error. Please try again.");
    } finally {
      setEmailSending(false);
    }
  };

  const handleEnableEmailMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailCode.length !== 6) return;

    try {
      setIsEnablingEmail(true);
      setEmailMfaError("");

      const res = await fetch("/api/auth/mfa/email/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: emailCode }),
      });

      const data = await res.json();

      if (!res.ok) {
        setEmailMfaError(data.error || "Invalid email verification code.");
        return;
      }

      setIsEmailModalOpen(false);
      setNotice({ type: "success", message: "Email Two-Factor Authentication successfully activated." });
      await fetchSecurityData();

      if (data.recoveryCodes && Array.isArray(data.recoveryCodes)) {
        setDisplayRecoveryCodes(data.recoveryCodes);
        setIsRecoveryModalOpen(true);
      }
    } catch {
      setEmailMfaError("Network error. Please try again.");
    } finally {
      setIsEnablingEmail(false);
    }
  };

  // --- Handlers for Preferred Method ---
  const handleSetPreferredMethod = async (method: "TOTP" | "EMAIL") => {
    try {
      const res = await fetch("/api/auth/mfa/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredMethod: method }),
      });
      const data = await res.json();
      if (res.ok) {
        setNotice({ type: "success", message: data.message || `Preferred method set to ${method}.` });
        await fetchSecurityData();
      } else {
        setNotice({ type: "error", message: data.error || "Failed to update preferred method." });
      }
    } catch {
      setNotice({ type: "error", message: "Network error updating preference." });
    }
  };

  // --- Handlers for Disabling MFA (Bug 6: Step-Up verification & Policy Enforced) ---
  const handleOpenDisableModal = (method: "TOTP" | "EMAIL" | "ALL") => {
    setDisableMethod(method);
    setDisablePassword("");
    setDisableMfaCode("");
    setDisableError("");
    setIsDisableModalOpen(true);
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePassword) return;

    try {
      setIsDisabling(true);
      setDisableError("");

      const res = await fetch("/api/auth/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: disablePassword,
          method: disableMethod,
          mfaCode: disableMfaCode || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setDisableError(data.error || "Failed to disable method. Please verify your credentials.");
        return;
      }

      setIsDisableModalOpen(false);
      setDisablePassword("");
      setDisableMfaCode("");
      setNotice({ type: "success", message: data.message || "Two-factor authentication method disabled." });
      await fetchSecurityData();
    } catch {
      setDisableError("Network error. Please try again.");
    } finally {
      setIsDisabling(false);
    }
  };

  // --- Handlers for Desktop Devices (Bug 7: Remote revocation from web) ---
  const handleOpenRevokeDesktopModal = (device: DesktopDeviceItem | null, revokeAll: boolean = false) => {
    setRevokeTargetDevice(device);
    setIsRevokingAllDesktop(revokeAll);
    setRevokeDesktopPassword("");
    setRevokeDesktopMfaCode("");
    setRevokeDesktopError("");
    setIsRevokeDesktopModalOpen(true);
  };

  const handleConfirmDesktopRevocation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmittingDesktopRevocation(true);
      setRevokeDesktopError("");

      let res: Response;
      if (isRevokingAllDesktop) {
        res = await fetch("/api/auth/desktop-devices/revoke-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            password: revokeDesktopPassword || undefined,
            mfaCode: revokeDesktopMfaCode || undefined,
          }),
        });
      } else if (revokeTargetDevice) {
        res = await fetch("/api/auth/desktop-devices", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deviceId: revokeTargetDevice.id,
            password: revokeDesktopPassword || undefined,
            mfaCode: revokeDesktopMfaCode || undefined,
          }),
        });
      } else {
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        setRevokeDesktopError(data.error || "Verification failed. Please check your credentials.");
        return;
      }

      setIsRevokeDesktopModalOpen(false);
      setRevokeTargetDevice(null);
      setRevokeDesktopPassword("");
      setRevokeDesktopMfaCode("");
      setNotice({
        type: "success",
        message:
          data.message ||
          (isRevokingAllDesktop
            ? "All Desktop Control Center applications revoked."
            : "Desktop device revoked successfully."),
      });
      await fetchSecurityData();
    } catch {
      setRevokeDesktopError("Network connection error. Please try again.");
    } finally {
      setIsSubmittingDesktopRevocation(false);
    }
  };

  // --- Handlers for Sign Out Everywhere (Bug 7 / 8.7) ---
  const handleOpenSignOutEverywhereModal = () => {
    setSignOutEverywherePassword("");
    setSignOutEverywhereMfaCode("");
    setSignOutEverywhereError("");
    setIsSignOutEverywhereModalOpen(true);
  };

  const handleConfirmSignOutEverywhere = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSigningOutEverywhere(true);
      setSignOutEverywhereError("");

      const res = await fetch("/api/auth/sessions/sign-out-everywhere", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: signOutEverywherePassword || undefined,
          mfaCode: signOutEverywhereMfaCode || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setSignOutEverywhereError(data.error || "Verification failed. Please check your credentials.");
        return;
      }

      setIsSignOutEverywhereModalOpen(false);
      setSignOutEverywherePassword("");
      setSignOutEverywhereMfaCode("");
      setNotice({
        type: "success",
        message:
          data.message ||
          "All other browser sessions, desktop applications, and trusted browsers signed out successfully.",
      });
      await fetchSecurityData();
    } catch {
      setSignOutEverywhereError("Network connection error. Please try again.");
    } finally {
      setIsSigningOutEverywhere(false);
    }
  };

  // --- Handlers for Recovery Codes ---
  const handleGenerateRecoveryCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryPassword) return;

    try {
      setIsGeneratingRecovery(true);
      setRecoveryError("");

      const res = await fetch("/api/auth/mfa/recovery-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: recoveryPassword }),
      });

      const data = await res.json();

      if (!res.ok) {
        setRecoveryError(data.error || "Incorrect password.");
        return;
      }

      setDisplayRecoveryCodes(data.recoveryCodes || []);
      setRecoveryPassword("");
      setNotice({ type: "success", message: "Ten fresh 64-bit recovery codes generated." });
      await fetchSecurityData();
    } catch {
      setRecoveryError("Network error generating recovery codes.");
    } finally {
      setIsGeneratingRecovery(false);
    }
  };

  const downloadRecoveryCodesTxt = () => {
    if (!displayRecoveryCodes) return;
    const content = `EDCLIPSE PLATFORM — TWO-FACTOR AUTHENTICATION RECOVERY CODES\nGenerated: ${new Date().toISOString()}\nAccount: ${user?.email || "Student"}\n\nIMPORTANT: Each code can be used exactly once. Store them in a secure password manager.\n\n` +
      displayRecoveryCodes.map((c, i) => `${i + 1}. ${c}`).join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `edclipse-recovery-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- Device Policy & Session Management ---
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
        setNotice({
          type: "success",
          message: `Device sign-in policy updated to ${newPolicy === "TWO_DEVICES" ? "Up to Two Devices" : "Single Device"}.`,
        });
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
      } catch {}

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
      } catch {}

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
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar user={user} />

      <main className="flex-1 max-w-7xl xl:max-w-[1440px] 2xl:max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 space-y-8">
        {/* Navigation Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 dark:border-[#272732] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
              <Link href="/account" className="hover:text-zinc-200 transition-colors">
                Account
              </Link>
              <span>/</span>
              <span className="text-violet-400 font-medium">Security &amp; Sessions</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-zinc-100 flex items-center gap-2.5">
              <Shield className="w-6 h-6 text-violet-400" />
              <span>Account Security &amp; Device Sessions</span>
            </h1>
          </div>

          <div className="flex items-center gap-1.5 bg-stone-200/80 dark:bg-stone-900/80 p-1 rounded-xl border border-stone-300 dark:border-stone-800 text-xs font-medium">
            <Link
              href="/account"
              className="px-3 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 transition-colors whitespace-nowrap"
            >
              Overview
            </Link>
            <span className="px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 text-violet-600 dark:text-violet-400 font-semibold shadow-xs whitespace-nowrap">
              Security &amp; Sessions
            </span>
          </div>
        </div>

        {/* Global Notice */}
        {notice && (
          <div
            className={`p-4 rounded-xl border text-xs flex items-center justify-between animate-fade-in ${
              notice.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {notice.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              onClick={() => setNotice(null)}
              className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Staff Mandatory Enrollment Deadline Alert Banner */}
        {mfaStatus?.policy?.isStaff && !mfaStatus.mfaEnabled && (
          <div
            className={`p-4 sm:p-5 rounded-2xl border flex items-start gap-3.5 shadow-xl animate-fade-in ${
              mfaStatus.policy.status === "ENFORCED"
                ? "bg-rose-950/40 border-rose-800/60 text-rose-200"
                : "bg-amber-950/40 border-amber-800/60 text-amber-200"
            }`}
          >
            <ShieldAlert
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                mfaStatus.policy.status === "ENFORCED" ? "text-rose-400" : "text-amber-400"
              }`}
            />
            <div className="space-y-1 text-xs">
              <h4 className="font-bold text-sm text-zinc-100">
                {mfaStatus.policy.status === "ENFORCED"
                  ? "Mandatory Staff Two-Factor Authentication Setup Required"
                  : `Mandatory Staff Security Notice: ${mfaStatus.policy.daysRemaining} Days Remaining`}
              </h4>
              <p className="leading-relaxed text-zinc-300">
                {mfaStatus.policy.status === "ENFORCED"
                  ? "Your 14-day staff enrollment grace period has ended. Platform security policy requires all staff accounts (Founders, Administrators, Support Specialists, and Moderators) to have an active Two-Factor Authentication method configured. Configure an Authenticator App or Email 2FA below to restore full administrative and desktop console privileges."
                  : `Platform security policy requires all staff accounts to configure Two-Factor Authentication by ${new Date(
                      mfaStatus.policy.deadline || ""
                    ).toLocaleDateString("en-US", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}. Please configure your preferred 2FA method below before the enrollment deadline to avoid any interruption in staff access.`}
              </p>
            </div>
          </div>
        )}

        {/* ================= SECTION 1: TWO-FACTOR AUTHENTICATION ================= */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-violet-400" />
              <h2 className="text-lg font-bold text-zinc-100">Two-Factor Authentication Methods</h2>
            </div>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border uppercase tracking-wider ${
                mfaStatus?.mfaEnabled
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : mfaStatus?.policy?.isStaff
                  ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                  : "bg-zinc-800 text-zinc-400 border-zinc-700"
              }`}
            >
              {mfaStatus?.mfaEnabled ? "2FA Active" : mfaStatus?.policy?.isStaff ? "Enrollment Required" : "Optional"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Method Card 1: Authenticator App (TOTP) */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col justify-between space-y-4 text-stone-900 dark:text-zinc-100">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-stone-900 dark:text-zinc-100 text-sm font-bold">
                    <Smartphone className="w-4 h-4 text-violet-400" />
                    <span>Authenticator App (TOTP)</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                      mfaStatus?.mfaTotpEnabled
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-zinc-800 text-zinc-500 border-zinc-700"
                    }`}
                  >
                    {mfaStatus?.mfaTotpEnabled ? "Active" : "Not Configured"}
                  </span>
                </div>

                <p className="text-xs text-stone-500 dark:text-zinc-400 leading-relaxed">
                  Generate secure 30-second verification codes using Google Authenticator, Microsoft Authenticator, 1Password, or Apple Passwords.
                </p>

                {mfaStatus?.mfaTotpEnabled && (
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 text-[11px] font-mono text-stone-600 dark:text-zinc-400 flex items-center justify-between">
                    <span>Algorithm: RFC 6238 • 30s Step</span>
                    {mfaStatus.mfaPreferredMethod === "TOTP" && (
                      <span className="text-violet-400 font-bold uppercase tracking-wider text-[10px]">
                        ★ Preferred
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleOpenTotpModal}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/30 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{mfaStatus?.mfaTotpEnabled ? "Replace App" : "Enable Authenticator"}</span>
                </button>

                {mfaStatus?.mfaTotpEnabled && (
                  <button
                    type="button"
                    onClick={() => handleOpenDisableModal("TOTP")}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 dark:bg-zinc-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-stone-700 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 border border-stone-200 dark:border-zinc-700 transition-colors cursor-pointer"
                  >
                    Disable
                  </button>
                )}
              </div>
            </div>

            {/* Method Card 2: Email Verification (Email OTP) */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col justify-between space-y-4 text-stone-900 dark:text-zinc-100">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-stone-900 dark:text-zinc-100 text-sm font-bold">
                    <Mail className="w-4 h-4 text-violet-400" />
                    <span>Email OTP Verification</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                      mfaStatus?.mfaEmailEnabled
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-zinc-800 text-zinc-500 border-zinc-700"
                    }`}
                  >
                    {mfaStatus?.mfaEmailEnabled ? "Active" : "Not Configured"}
                  </span>
                </div>

                <p className="text-xs text-stone-500 dark:text-zinc-400 leading-relaxed">
                  Receive a single-use 6-digit cryptographic passcode via email on every sign-in attempt from an untrusted browser.
                </p>

                {mfaStatus?.mfaEmailEnabled && (
                  <div className="p-2.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 text-[11px] font-mono text-stone-600 dark:text-zinc-400 flex items-center justify-between">
                    <span>Delivered to: {user?.email || "Account email"}</span>
                    {mfaStatus.mfaPreferredMethod === "EMAIL" && (
                      <span className="text-violet-400 font-bold uppercase tracking-wider text-[10px]">
                        ★ Preferred
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-stone-200 dark:border-zinc-800/80 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleOpenEmailModal}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/30 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{mfaStatus?.mfaEmailEnabled ? "Reverify Email" : "Enable Email 2FA"}</span>
                </button>

                {mfaStatus?.mfaEmailEnabled && (
                  <button
                    type="button"
                    onClick={() => handleOpenDisableModal("EMAIL")}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 dark:bg-zinc-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-stone-700 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 border border-stone-200 dark:border-zinc-700 transition-colors cursor-pointer"
                  >
                    Disable
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Preferred Method Selector (shown when both methods are enabled) */}
          {mfaStatus?.mfaTotpEnabled && mfaStatus?.mfaEmailEnabled && (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-stone-900 dark:text-zinc-200">Default Sign-In Challenge</span>
                <p className="text-[11px] text-zinc-400">
                  Select which Two-Factor challenge method is presented first during sign-in.
                </p>
              </div>

              <div className="flex items-center gap-3 text-xs font-medium">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="preferredMethod"
                    checked={mfaStatus.mfaPreferredMethod === "TOTP"}
                    onChange={() => handleSetPreferredMethod("TOTP")}
                    className="text-violet-600 focus:ring-violet-500"
                  />
                  <span>Authenticator App</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="radio"
                    name="preferredMethod"
                    checked={mfaStatus.mfaPreferredMethod === "EMAIL"}
                    onChange={() => handleSetPreferredMethod("EMAIL")}
                    className="text-violet-600 focus:ring-violet-500"
                  />
                  <span>Email OTP</span>
                </label>
              </div>
            </div>
          )}

          {/* Single-Use 64-Bit Recovery Codes Card */}
          {mfaStatus?.mfaEnabled && (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-zinc-800">
                <div className="flex items-center gap-2.5">
                  <FileCode className="w-5 h-5 text-violet-400" />
                  <div>
                    <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100">Backup Recovery Codes</h3>
                    <p className="text-xs text-zinc-400">
                      High-entropy 64-bit emergency recovery codes to restore account access if your phone or email is unavailable.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-stone-100 dark:bg-zinc-800 border border-stone-200 dark:border-zinc-700 text-stone-700 dark:text-zinc-300">
                    {mfaStatus.recoveryCodesCount} Codes Remaining
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryPassword("");
                      setRecoveryError("");
                      setIsRecoveryModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 border border-stone-200 dark:border-zinc-700 transition-colors cursor-pointer"
                  >
                    Regenerate Codes
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ================= SECTION 2: DEVICE POLICY & SESSIONS ================= */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-stone-200 dark:border-zinc-800">
          {/* Device Sign-In Policy Card (Bug 4) */}
          <div className="p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col justify-between space-y-4 text-stone-900 dark:text-zinc-100">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-stone-900 dark:text-zinc-100 text-sm font-bold">
                  <Laptop className="w-4 h-4 text-violet-400" />
                  <span>Device Sign-In Policy</span>
                </div>
                {isStaffUser || effectivePolicy === "STAFF_MULTI_SESSION" ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                    STAFF MULTI-SESSION (MAX {maxAllowedSessions || 5})
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-violet-500/10 text-violet-300 border border-violet-500/30">
                    {devicePolicy === "TWO_DEVICES" ? "MAX 2 DEVICES" : "SINGLE DEVICE"}
                  </span>
                )}
              </div>

              {isStaffUser || effectivePolicy === "STAFF_MULTI_SESSION" ? (
                <div className="space-y-3 pt-1">
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Platform staff and administrative roles are granted up to {maxAllowedSessions || 5} concurrent browser sessions across administrative workstations and mobile devices. Concurrency limits are automatically managed.
                  </p>
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 text-xs space-y-2">
                    <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Multi-Device Administrative Access Active</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Single-device restrictions do not constrain staff workflows. If session concurrency exceeds {maxAllowedSessions || 5}, the least recently active session is evicted automatically.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-xs text-stone-500 dark:text-zinc-400 leading-relaxed">
                    Control how many simultaneous devices you can remain signed into.
                  </p>

                  <div className="space-y-2 pt-1">
                    <label
                      onClick={() => handleUpdateDevicePolicy("SINGLE_DEVICE")}
                      className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        devicePolicy === "SINGLE_DEVICE"
                          ? "bg-violet-950/30 border-violet-700/60 text-zinc-100"
                          : "bg-stone-50 dark:bg-zinc-950/40 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-400 hover:border-stone-300 dark:hover:border-zinc-700"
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
                        <span className="font-semibold block text-stone-900 dark:text-zinc-200">
                          Single Device (Recommended)
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          Signing in from a new browser or device immediately logs out previous sessions.
                        </span>
                      </div>
                    </label>

                    <label
                      onClick={() => handleUpdateDevicePolicy("TWO_DEVICES")}
                      className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        devicePolicy === "TWO_DEVICES"
                          ? "bg-violet-950/30 border-violet-700/60 text-zinc-100"
                          : "bg-stone-50 dark:bg-zinc-950/40 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-400 hover:border-stone-300 dark:hover:border-zinc-700"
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
                        <span className="font-semibold block text-stone-900 dark:text-zinc-200">
                          Up to Two Devices
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          Stay signed in on 2 devices simultaneously (e.g. workstation + mobile).
                        </span>
                      </div>
                    </label>
                  </div>
                </>
              )}
            </div>

            {!isStaffUser && isUpdatingPolicy && (
              <div className="text-[11px] text-violet-400 flex items-center gap-1.5 animate-pulse">
                <RefreshCw className="w-3 h-3 animate-spin" />
                <span>Updating policy...</span>
              </div>
            )}
          </div>

          {/* Active Devices & Sessions Card */}
          {(() => {
            const activeSessions = sessions.filter((s) => s.isActive !== false);

            return (
              <div className="p-6 sm:p-7 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-4 h-4 text-violet-400" />
                    <h4 className="text-sm font-bold text-stone-900 dark:text-zinc-100">
                      Active Web Browser Sessions ({activeSessions.length})
                    </h4>
                  </div>

                  {activeSessions.filter((s) => !s.isCurrent).length > 0 && (
                    <button
                      type="button"
                      onClick={handleRevokeAllOtherSessions}
                      disabled={isRevokingAllOther}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isRevokingAllOther ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5" />
                      )}
                      <span>Sign Out Other Browsers</span>
                    </button>
                  )}
                </div>

                <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                  {activeSessions.map((s) => (
                    <div
                      key={s.id}
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                        s.isCurrent
                          ? "bg-violet-950/20 border-violet-700/40"
                          : "bg-stone-50 dark:bg-zinc-950/60 border-stone-200 dark:border-zinc-800/80"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-2 rounded-lg ${
                            s.isCurrent ? "bg-violet-600/20 text-violet-400" : "bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400"
                          }`}
                        >
                          <Monitor className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-stone-900 dark:text-zinc-200 truncate">
                              {s.browser || s.browserFamily || "Web Browser"} on {s.os || s.osFamily || "Operating System"}
                            </span>
                            {s.isCurrent && (
                              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                                THIS DEVICE
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-zinc-400 block mt-0.5">
                            Last seen: {new Date(s.lastSeenAt).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {!s.isCurrent && (
                        <button
                          type="button"
                          onClick={() => handleRevokeSession(s.id)}
                          disabled={isRevokingSession === s.id}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 dark:hover:border-rose-800/50 transition-colors cursor-pointer"
                        >
                          {isRevokingSession === s.id ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <span>Sign Out</span>
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        {/* ================= SECTION 3: AUTHORIZED DESKTOP APPLICATIONS (Bug 7) ================= */}
        {isStaffUser && (
          <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-zinc-800">
              <div className="flex items-center gap-2.5">
                <Laptop className="w-5 h-5 text-violet-400" />
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                    <span>Authorized Desktop Applications ({desktopDevices.filter((d) => d.isActive).length})</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Edclipse Desktop Control Center installations linked to this account for local RTX AI inference and course ingestion.
                  </p>
                </div>
              </div>

              {desktopDevices.filter((d) => d.isActive).length > 0 && (
                <button
                  type="button"
                  onClick={() => handleOpenRevokeDesktopModal(null, true)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Revoke All Desktop Applications</span>
                </button>
              )}
            </div>

            {desktopDevices.length === 0 ? (
              <p className="text-xs text-zinc-500 py-3 text-center">
                No Desktop Control Center applications currently linked. Launch the desktop app and select Sign In with Browser to link.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {desktopDevices.map((dev) => (
                  <div
                    key={dev.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      dev.isActive
                        ? "bg-violet-950/20 border-violet-700/40"
                        : "bg-zinc-950/60 border-zinc-800/80 opacity-60"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Laptop className={`w-4 h-4 shrink-0 ${dev.isActive ? "text-violet-400" : "text-zinc-500"}`} />
                      <div className="min-w-0 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-stone-900 dark:text-zinc-100 truncate">{dev.deviceLabel}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold border ${
                              dev.isActive
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                : "bg-zinc-800 text-zinc-500 border-zinc-700"
                            }`}
                          >
                            {dev.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-400 block mt-0.5">
                          v{dev.appVersion} on {dev.osVersion} • Device ID: {dev.clientDeviceId}
                        </span>
                        <span className="text-[10px] text-zinc-500 block">
                          Last seen: {new Date(dev.lastSeenAt).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {dev.isActive && (
                      <button
                        type="button"
                        onClick={() => handleOpenRevokeDesktopModal(dev, false)}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 dark:hover:border-rose-800/50 transition-colors cursor-pointer"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 30-Day Trusted Devices Panel */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>30-Day Trusted Browsers ({trustedDevices.length})</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Browsers where you opted to skip Two-Factor Authentication for 30 days.
              </p>
            </div>

            {trustedDevices.length > 0 && (
              <button
                type="button"
                onClick={handleRevokeAllTrustedDevices}
                disabled={isRevokingAllTrusted}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 dark:bg-zinc-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-300 border border-stone-200 dark:border-zinc-700 hover:border-rose-300 dark:hover:border-rose-800/60 text-stone-700 dark:text-zinc-300 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isRevokingAllTrusted ? "Revoking..." : "Revoke All Trusted Browsers"}
              </button>
            )}
          </div>

          {trustedDevices.length === 0 ? (
            <p className="text-xs text-zinc-500 py-3 text-center">
              No browsers currently trusted. You will be prompted for two-factor verification on every login.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {trustedDevices.map((dev) => (
                <div
                  key={dev.id}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                    dev.isCurrent
                      ? "bg-emerald-950/20 border-emerald-700/40"
                      : "bg-stone-50 dark:bg-zinc-950/60 border-stone-200 dark:border-zinc-800/80"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Laptop className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div className="min-w-0 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-stone-900 dark:text-zinc-100 truncate">{dev.deviceLabel}</span>
                        {dev.isCurrent && (
                          <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            CURRENT
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-zinc-400 block mt-0.5">
                        Trusted until: {new Date(dev.expiresAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRevokeTrustedDevice(dev.id)}
                    disabled={isRevokingTrusted === dev.id}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium text-stone-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-transparent hover:border-rose-200 dark:hover:border-rose-800/50 transition-colors cursor-pointer"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ================= SECTION 4: UNIFIED SESSIONS & ACCOUNT-WIDE SIGN OUT (Bug 7 / 8.7) ================= */}
        <div className="p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span>Account-Wide Security &amp; Emergency Sign-Out</span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Revoke all active access credentials across web browsers, desktop applications, and trusted devices simultaneously.
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenSignOutEverywhereModal}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-950/50 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out Everywhere</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 space-y-1">
              <span className="font-bold text-stone-900 dark:text-zinc-200 block">1. Web Browser Sessions</span>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Active Next.js browser sessions ({sessions.filter((s) => s.isActive !== false).length} active). Concurrency limited to {isStaffUser ? 5 : 2}.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 space-y-1">
              <span className="font-bold text-stone-900 dark:text-zinc-200 block">2. Desktop Applications</span>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Tauri v2 native control centers ({desktopDevices.filter((d) => d.isActive).length} linked). Native tokens terminate upon revocation.
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800 space-y-1">
              <span className="font-bold text-stone-900 dark:text-zinc-200 block">3. 30-Day Trusted Browsers</span>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Web-only MFA skip credentials ({trustedDevices.length} active). Invalidation forces 2FA on subsequent sign-ins.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* ================= MODAL 1: TOTP SETUP (Bug 5) ================= */}
      {isTotpModalOpen && (
        <Modal
          isOpen={isTotpModalOpen}
          onClose={handleCancelTotpSetup}
          title={
            totpStage === "STEP_UP"
              ? "Step-Up Verification Required"
              : mfaStatus?.mfaTotpEnabled
              ? "Replace Authenticator App (TOTP)"
              : "Configure Authenticator App (TOTP)"
          }
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            {totpStage === "STEP_UP" ? (
              <form onSubmit={handleTotpStepUpSubmit} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-violet-500/10 border border-violet-500/20 text-xs text-violet-300 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                  <p>
                    <strong>Security Verification:</strong> Enter the 6-digit verification code from your current Authenticator App (or Email OTP if active) to authorize replacing your authenticator device.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Current 6-Digit Verification Code:
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={totpStepUpCode}
                    onChange={(e) => setTotpStepUpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    required
                    className="w-full text-center tracking-[0.3em] font-mono font-extrabold text-xl py-2.5 bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl text-stone-900 dark:text-zinc-100"
                  />
                </div>

                {totpError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{totpError}</span>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={isSubmittingStepUp || totpStepUpCode.length !== 6}
                    className="flex-1 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-900/30 transition-all cursor-pointer"
                  >
                    {isSubmittingStepUp ? "Verifying..." : "Verify & Continue"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelTotpSetup}
                    className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Scan this QR code with Google Authenticator, Microsoft Authenticator, 1Password, or Apple Passwords:
                </p>

                {totpSetupData?.qrDataUrl ? (
                  <div className="flex flex-col items-center justify-center p-4 bg-zinc-950 rounded-2xl border border-zinc-800">
                    <div className="p-3 bg-white rounded-xl shadow-md">
                      <img
                        src={totpSetupData.qrDataUrl}
                        alt="Two-Factor Authentication QR Code"
                        className="w-44 h-44 object-contain"
                      />
                    </div>
                    <span className="text-[10px] text-zinc-500 font-mono mt-2">
                      RFC 6238 Standard Matrix
                    </span>
                  </div>
                ) : totpError ? (
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs space-y-3 text-center">
                    <div className="flex items-center justify-center gap-2 text-rose-300 font-semibold">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{totpError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => requestTotpSetupSecret(totpStepUpCode || undefined)}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-900/40 hover:bg-rose-800/60 text-rose-200 border border-rose-700/50 cursor-pointer"
                    >
                      Retry Setup
                    </button>
                  </div>
                ) : (
                  <div className="h-44 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-500 text-xs">
                    <RefreshCw className="w-5 h-5 animate-spin mr-2" />
                    Generating secure key...
                  </div>
                )}

                {totpSetupData?.secret && (
                  <div className="p-3 rounded-xl bg-stone-50 dark:bg-zinc-950/70 border border-stone-200 dark:border-zinc-800 text-center space-y-1.5">
                    <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                      Manual Entry Secret Key:
                    </span>
                    <div className="flex items-center justify-center gap-2">
                      <code className="text-xs font-mono font-bold text-amber-300 tracking-wider">
                        {totpSetupData.secret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(totpSetupData.secret);
                          setCopiedTotpSecret(true);
                          setTimeout(() => setCopiedTotpSecret(false), 2000);
                        }}
                        className="p-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded transition-colors cursor-pointer"
                        title="Copy Key"
                      >
                        {copiedTotpSecret ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleEnableTotp} className="space-y-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Enter the 6-digit verification code from your new app:
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="000000"
                      required
                      className="w-full text-center tracking-[0.3em] font-mono font-extrabold text-xl py-2.5 bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl text-stone-900 dark:text-zinc-100"
                    />
                  </div>

                  {totpError && totpSetupData && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{totpError}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={isEnablingTotp || totpCode.length !== 6}
                      className="flex-1 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-900/30 transition-all cursor-pointer"
                    >
                      {isEnablingTotp ? "Verifying..." : "Verify & Enable"}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelTotpSetup}
                      className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* ================= MODAL 2: EMAIL 2FA SETUP ================= */}
      {isEmailModalOpen && (
        <Modal
          isOpen={isEmailModalOpen}
          onClose={() => setIsEmailModalOpen(false)}
          title="Configure Email Two-Factor Authentication"
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-xs text-zinc-300 leading-relaxed">
              We will send single-use verification codes to: <strong>{user?.email}</strong>.
            </p>

            {emailSentNotice && (
              <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/30 text-violet-300 text-xs flex items-center gap-2">
                <Mail className="w-4 h-4 text-violet-400 shrink-0" />
                <span>{emailSentNotice}</span>
              </div>
            )}

            <div className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 text-xs">
              <span className="text-zinc-400">Need a verification code?</span>
              <button
                type="button"
                disabled={emailSending || emailCooldown > 0}
                onClick={dispatchSetupEmailOtp}
                className="text-violet-400 hover:text-violet-300 font-semibold disabled:opacity-50 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${emailSending ? "animate-spin" : ""}`} />
                <span>{emailCooldown > 0 ? `Resend (${emailCooldown}s)` : "Send Code"}</span>
              </button>
            </div>

            <form onSubmit={handleEnableEmailMfa} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Enter the 6-digit code sent to your email:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  required
                  className="w-full text-center tracking-[0.3em] font-mono font-extrabold text-xl py-2.5 bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl text-stone-900 dark:text-zinc-100"
                />
              </div>

              {emailMfaError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{emailMfaError}</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isEnablingEmail || emailCode.length !== 6}
                  className="flex-1 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-900/30 transition-all cursor-pointer"
                >
                  {isEnablingEmail ? "Verifying..." : "Verify & Enable Email 2FA"}
                </button>
                <button
                  type="button"
                  onClick={() => setIsEmailModalOpen(false)}
                  className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* ================= MODAL 3: RECOVERY CODES DISPLAY ================= */}
      {isRecoveryModalOpen && (
        <Modal
          isOpen={isRecoveryModalOpen}
          onClose={() => setIsRecoveryModalOpen(false)}
          title="Single-Use 64-Bit Recovery Codes"
          maxWidth="max-w-lg"
        >
          <div className="space-y-4">
            {!displayRecoveryCodes ? (
              /* Password Reauthentication Step */
              <form onSubmit={handleGenerateRecoveryCodes} className="space-y-4">
                <p className="text-xs text-zinc-300 leading-relaxed">
                  Generating new recovery codes will permanently invalidate any previously generated codes. Please enter your account password to confirm:
                </p>

                <input
                  type="password"
                  value={recoveryPassword}
                  onChange={(e) => setRecoveryPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 dark:text-zinc-100"
                />

                {recoveryError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{recoveryError}</span>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={isGeneratingRecovery || !recoveryPassword}
                    className="flex-1 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    {isGeneratingRecovery ? "Generating..." : "Generate 10 New Codes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRecoveryModalOpen(false)}
                    className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              /* Display 10 64-Bit Codes */
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p>
                    <strong>Save these codes now!</strong> You will not be able to view them again after closing this window. Each code can be used once to regain access if you lose your phone or email.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 p-3.5 bg-stone-50 dark:bg-zinc-950 rounded-xl border border-stone-200 dark:border-zinc-800">
                  {displayRecoveryCodes.map((c, i) => (
                    <div key={i} className="flex items-center gap-2 font-mono text-xs text-stone-900 dark:text-zinc-200 py-1 px-2 rounded bg-white dark:bg-zinc-900/60 border border-stone-100 dark:border-zinc-800">
                      <span className="text-zinc-500 text-[10px] w-4">{i + 1}.</span>
                      <span className="font-bold tracking-wider">{c}</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(displayRecoveryCodes.join("\n"));
                      setCopiedAllRecovery(true);
                      setTimeout(() => setCopiedAllRecovery(false), 2000);
                    }}
                    className="flex-1 py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedAllRecovery ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAllRecovery ? "Copied!" : "Copy All Codes"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={downloadRecoveryCodesTxt}
                    className="flex-1 py-2 px-3 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .txt</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDisplayRecoveryCodes(null);
                    setIsRecoveryModalOpen(false);
                  }}
                  className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  I Have Safely Saved These Codes
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* ================= MODAL 4: DISABLE MFA METHOD (Bug 6) ================= */}
      {isDisableModalOpen && (() => {
        const isStaff = Boolean(mfaStatus?.policy?.isStaff || isStaffUser);
        const activeCount = (mfaStatus?.mfaTotpEnabled ? 1 : 0) + (mfaStatus?.mfaEmailEnabled ? 1 : 0);
        const isOnlyActiveMethod = isStaff && activeCount <= 1;

        return (
          <Modal
            isOpen={isDisableModalOpen}
            onClose={() => setIsDisableModalOpen(false)}
            title={`Disable ${disableMethod === "TOTP" ? "Authenticator App" : disableMethod === "EMAIL" ? "Email 2FA" : "Two-Factor Authentication"}`}
            maxWidth="max-w-md"
          >
            <div className="space-y-4">
              {isOnlyActiveMethod ? (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-rose-200">
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>Mandatory Staff Security Policy</span>
                  </div>
                  <p className="leading-relaxed">
                    Staff accounts (Founders, Administrators, Support Specialists, and Moderators) are required to maintain at least one active Two-Factor Authentication method.
                  </p>
                  <p className="leading-relaxed text-zinc-300">
                    You cannot disable your only configured 2FA method ({disableMethod === "TOTP" ? "Authenticator App" : "Email 2FA"}). To change methods, configure an alternative method before disabling this one.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setIsDisableModalOpen(false)}
                      className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Understood &amp; Close
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleDisableMfa} className="space-y-4">
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <p>
                      {activeCount > 1
                        ? `Your account has multiple 2FA methods enabled. Disabling ${disableMethod === "TOTP" ? "Authenticator App" : "Email 2FA"} will leave your remaining method active.`
                        : "Disabling this method removes Two-Factor Authentication protection on login."}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Account Password:
                    </label>
                    <input
                      type="password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder="Enter password"
                      required
                      className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-600 transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Current 2FA Code (Authenticator or Email):
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={disableMfaCode}
                      onChange={(e) => setDisableMfaCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="000000"
                      className="w-full text-center tracking-widest font-mono font-bold bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100"
                    />
                  </div>

                  {disableError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{disableError}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={isDisabling || !disablePassword}
                      className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer"
                    >
                      {isDisabling ? "Disabling..." : "Confirm & Disable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDisableModalOpen(false)}
                      className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          </Modal>
        );
      })()}

      {/* ================= MODAL 5: REVOKE DESKTOP APPLICATION (Bug 7) ================= */}
      {isRevokeDesktopModalOpen && (
        <Modal
          isOpen={isRevokeDesktopModalOpen}
          onClose={() => setIsRevokeDesktopModalOpen(false)}
          title={isRevokingAllDesktop ? "Revoke All Desktop Control Centers" : `Revoke ${revokeTargetDevice?.deviceLabel || "Desktop Device"}`}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleConfirmDesktopRevocation} className="space-y-4">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <p>
                {isRevokingAllDesktop
                  ? "This will immediately revoke access for ALL linked Edclipse Desktop Control Centers. Active transcription and AI operations will terminate, and the desktop apps will lock."
                  : `This will immediately revoke access for ${revokeTargetDevice?.deviceLabel || "this desktop installation"}. The desktop app will lock and require re-authentication.`}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Account Password:
              </label>
              <input
                type="password"
                value={revokeDesktopPassword}
                onChange={(e) => setRevokeDesktopPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-600 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Current 2FA Code (Authenticator or Email):
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={revokeDesktopMfaCode}
                onChange={(e) => setRevokeDesktopMfaCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="w-full text-center tracking-widest font-mono font-bold bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100"
              />
            </div>

            {revokeDesktopError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{revokeDesktopError}</span>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={isSubmittingDesktopRevocation || (!revokeDesktopPassword && !revokeDesktopMfaCode)}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer"
              >
                {isSubmittingDesktopRevocation ? "Revoking..." : "Confirm Revocation"}
              </button>
              <button
                type="button"
                onClick={() => setIsRevokeDesktopModalOpen(false)}
                className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ================= MODAL 6: ACCOUNT-WIDE SIGN OUT EVERYWHERE (Bug 7 / 8.7) ================= */}
      {isSignOutEverywhereModalOpen && (
        <Modal
          isOpen={isSignOutEverywhereModalOpen}
          onClose={() => setIsSignOutEverywhereModalOpen(false)}
          title="Account-Wide Sign Out Everywhere"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleConfirmSignOutEverywhere} className="space-y-4">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <p>
                <strong>Emergency Account Lockdown:</strong> This will immediately sign out all other web browsers, revoke all linked Desktop Control Centers, and clear all 30-day trusted browsers. Only this current browser session will remain active.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Account Password:
              </label>
              <input
                type="password"
                value={signOutEverywherePassword}
                onChange={(e) => setSignOutEverywherePassword(e.target.value)}
                placeholder="Enter password"
                className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-600 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Current 2FA Code (Authenticator or Email):
              </label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={signOutEverywhereMfaCode}
                onChange={(e) => setSignOutEverywhereMfaCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className="w-full text-center tracking-widest font-mono font-bold bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-sm text-stone-900 dark:text-zinc-100"
              />
            </div>

            {signOutEverywhereError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{signOutEverywhereError}</span>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={isSigningOutEverywhere || (!signOutEverywherePassword && !signOutEverywhereMfaCode)}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer"
              >
                {isSigningOutEverywhere ? "Signing Out Everywhere..." : "Sign Out Everywhere"}
              </button>
              <button
                type="button"
                onClick={() => setIsSignOutEverywhereModalOpen(false)}
                className="py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
