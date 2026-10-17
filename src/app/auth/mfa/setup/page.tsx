"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import {
  ShieldCheck,
  Smartphone,
  Mail,
  Copy,
  Check,
  Download,
  AlertCircle,
  RefreshCw,
  ArrowRight,
  Lock,
  KeyRound,
} from "lucide-react";

function MfaSetupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [setupToken, setSetupToken] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<"TOTP" | "EMAIL">("TOTP");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // TOTP State
  const [totpData, setTotpData] = useState<{
    secret: string;
    qrDataUrl: string;
    otpAuthUrl: string;
  } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [isVerifyingTotp, setIsVerifyingTotp] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Email State
  const [emailCode, setEmailCode] = useState("");
  const [emailSending, setEmailSending] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [isVerifyingEmail, setIsVerifyingEmail] = useState(false);

  // Completed State & Recovery Codes
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [confirmedBackup, setConfirmedBackup] = useState(false);

  // Cooldown timer
  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [emailCooldown]);

  // Resolve setup token on mount
  useEffect(() => {
    const tokenFromUrl = searchParams.get("token");
    const tokenFromStorage = typeof window !== "undefined" ? sessionStorage.getItem("edclipse_mfa_setup_token") : null;
    const token = tokenFromUrl || tokenFromStorage;

    if (!token) {
      setErrorMessage("No active MFA setup session found. Please sign in to verify your staff account.");
      setIsLoading(false);
      return;
    }

    setSetupToken(token);
    fetchTotpSetup(token);
  }, [searchParams]);

  const fetchTotpSetup = async (token: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/auth/mfa/setup", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Failed to initialize authenticator setup.");
        setIsLoading(false);
        return;
      }
      setTotpData(data);
    } catch {
      setErrorMessage("Network error while connecting to security service.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopySecret = async () => {
    if (!totpData?.secret) return;
    await navigator.clipboard.writeText(totpData.secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupToken || totpCode.trim().length !== 6 || isVerifyingTotp) return;

    setIsVerifyingTotp(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/auth/mfa/enable", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${setupToken}`,
        },
        body: JSON.stringify({
          code: totpCode.trim(),
          setupToken,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || "Invalid authenticator code. Please check your app and try again.");
        setIsVerifyingTotp(false);
        return;
      }

      if (data.recoveryCodes && Array.isArray(data.recoveryCodes)) {
        setRecoveryCodes(data.recoveryCodes);
      }
      setIsEnrolled(true);
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("edclipse_mfa_setup_token");
      }
    } catch {
      setErrorMessage("Network error verifying code. Please try again.");
    } finally {
      setIsVerifyingTotp(false);
    }
  };

  const handleSendEmailOtp = async () => {
    if (!setupToken || emailSending || emailCooldown > 0) return;

    setEmailSending(true);
    setErrorMessage(null);
    setEmailNotice(null);

    try {
      const res = await fetch("/api/auth/mfa/send-email-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${setupToken}`,
        },
        body: JSON.stringify({ setupToken }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || "Failed to dispatch verification email.");
        return;
      }

      setEmailNotice(`Verification code sent to your registered staff email address.`);
      setEmailCooldown(60);
    } catch {
      setErrorMessage("Network error while requesting verification email.");
    } finally {
      setEmailSending(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setupToken || emailCode.trim().length !== 6 || isVerifyingEmail) return;

    setIsVerifyingEmail(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/auth/mfa/email/enable", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${setupToken}`,
        },
        body: JSON.stringify({
          code: emailCode.trim(),
          setupToken,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.error || "Invalid verification code. Please check your email and try again.");
        setIsVerifyingEmail(false);
        return;
      }

      if (data.recoveryCodes && Array.isArray(data.recoveryCodes)) {
        setRecoveryCodes(data.recoveryCodes);
      }
      setIsEnrolled(true);
      if (typeof window !== "undefined") {
        sessionStorage.removeItem("edclipse_mfa_setup_token");
      }
    } catch {
      setErrorMessage("Network error verifying email code. Please try again.");
    } finally {
      setIsVerifyingEmail(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (recoveryCodes.length === 0) return;
    await navigator.clipboard.writeText(recoveryCodes.join("\n"));
    setCopiedRecovery(true);
    setTimeout(() => setCopiedRecovery(false), 2000);
  };

  const handleDownloadRecoveryCodes = () => {
    if (recoveryCodes.length === 0) return;
    const content = `EDCLIPSE TWO-FACTOR AUTHENTICATION RECOVERY CODES\nGenerated: ${new Date().toISOString()}\n\nKeep these codes safe and private. Each code can only be used once.\n\n` + recoveryCodes.join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "edclipse-mfa-recovery-codes.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // 1. Post-Enrollment Recovery Codes Screen
  if (isEnrolled) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 bg-emerald-950/70 border border-emerald-800/80 rounded-2xl flex items-center justify-center mx-auto text-emerald-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-zinc-100">MFA Setup Complete</h1>
            <p className="text-xs text-zinc-400">
              Two-Factor Authentication is now active on your staff account.
            </p>
          </div>

          {recoveryCodes.length > 0 && (
            <div className="space-y-4">
              <div className="p-3.5 bg-amber-950/40 border border-amber-800/50 rounded-xl space-y-1">
                <div className="flex items-center gap-1.5 text-amber-300 font-semibold text-xs">
                  <KeyRound className="w-4 h-4" />
                  <span>Important: Save Your 64-Bit Recovery Codes</span>
                </div>
                <p className="text-[11px] text-amber-200/80 leading-relaxed">
                  If you ever lose access to your authenticator or email, these codes are your only way back into the Control Center.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 p-3 bg-zinc-950 border border-zinc-800 rounded-xl font-mono text-xs text-zinc-300">
                {recoveryCodes.map((code, idx) => (
                  <div key={idx} className="p-1.5 bg-zinc-900/60 rounded border border-zinc-800/60 text-center font-bold">
                    {code}
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyRecoveryCodes}
                  className="flex-1 py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold rounded-xl text-zinc-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedRecovery ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedRecovery ? "Copied" : "Copy Codes"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRecoveryCodes}
                  className="flex-1 py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold rounded-xl text-zinc-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .txt</span>
                </button>
              </div>

              <label className="flex items-start gap-2 pt-2 text-xs text-zinc-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmedBackup}
                  onChange={(e) => setConfirmedBackup(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 bg-zinc-950 text-violet-600 focus:ring-violet-500"
                />
                <span>I have securely saved these recovery codes in a safe location.</span>
              </label>
            </div>
          )}

          <button
            type="button"
            disabled={recoveryCodes.length > 0 && !confirmedBackup}
            onClick={() => router.push("/admin")}
            className="w-full py-3 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold rounded-xl text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-violet-600/20"
          >
            <span>Proceed to Admin Console</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // 2. Setup Enrollment Screen
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-violet-950/70 border border-violet-800/80 rounded-2xl flex items-center justify-center mx-auto text-violet-400">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-zinc-100">Mandatory Staff MFA</h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Your staff grace period has ended. Configure two-factor authentication to unlock access to your Edclipse console.
          </p>
        </div>

        {errorMessage && (
          <div className="p-3 bg-rose-950/60 border border-rose-800/60 rounded-xl text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Method Switcher Tabs */}
        <div className="flex p-1 bg-zinc-950 border border-zinc-800 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setSelectedMethod("TOTP");
              setErrorMessage(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              selectedMethod === "TOTP"
                ? "bg-violet-600 text-white shadow"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Authenticator App</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedMethod("EMAIL");
              setErrorMessage(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              selectedMethod === "EMAIL"
                ? "bg-violet-600 text-white shadow"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Email Verification</span>
          </button>
        </div>

        {/* METHOD 1: AUTHENTICATOR APP */}
        {selectedMethod === "TOTP" && (
          <form onSubmit={handleVerifyTotp} className="space-y-4">
            {isLoading ? (
              <div className="py-8 text-center text-zinc-500 text-xs flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin" />
                <span>Generating secure authenticator key...</span>
              </div>
            ) : totpData ? (
              <>
                <div className="flex flex-col items-center space-y-3 p-3 bg-zinc-950 border border-zinc-800 rounded-xl">
                  {/* QR Code SVG / DataURL */}
                  {totpData.qrDataUrl && (
                    <img
                      src={totpData.qrDataUrl}
                      alt="Authenticator QR Code"
                      className="w-44 h-44 rounded-lg bg-white p-2"
                    />
                  )}
                  <div className="w-full text-center space-y-1">
                    <div className="text-[11px] text-zinc-400">Manual Entry Secret Key:</div>
                    <div className="flex items-center justify-center gap-1 font-mono text-xs text-violet-300 font-bold bg-zinc-900/80 p-1.5 rounded-lg border border-zinc-800">
                      <span>{totpData.secret}</span>
                      <button
                        type="button"
                        onClick={handleCopySecret}
                        className="p-1 hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">
                    Enter 6-Digit Code from Authenticator:
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    autoFocus
                    required
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-violet-500 rounded-xl px-4 py-2.5 text-center text-lg font-mono tracking-widest text-zinc-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={totpCode.trim().length !== 6 || isVerifyingTotp}
                  className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold rounded-xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-violet-600/20"
                >
                  {isVerifyingTotp ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>Verify & Activate Authenticator</span>
                </button>
              </>
            ) : null}
          </form>
        )}

        {/* METHOD 2: EMAIL VERIFICATION */}
        {selectedMethod === "EMAIL" && (
          <form onSubmit={handleVerifyEmail} className="space-y-4">
            <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-400 space-y-3">
              <p>
                A single-use 6-digit security code will be sent to your registered staff email address to verify ownership.
              </p>
              <button
                type="button"
                onClick={handleSendEmailOtp}
                disabled={emailSending || emailCooldown > 0}
                className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-semibold text-zinc-200 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${emailSending ? "animate-spin" : ""}`} />
                <span>
                  {emailSending
                    ? "Dispatching Email..."
                    : emailCooldown > 0
                    ? `Resend Code (${emailCooldown}s)`
                    : "Send Verification Email"}
                </span>
              </button>
            </div>

            {emailNotice && (
              <div className="p-2.5 bg-emerald-950/60 border border-emerald-800/60 rounded-xl text-xs text-emerald-300">
                {emailNotice}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300">
                Enter 6-Digit Code from Email:
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={emailCode}
                onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                required
                className="w-full bg-zinc-950 border border-zinc-700 focus:border-violet-500 rounded-xl px-4 py-2.5 text-center text-lg font-mono tracking-widest text-zinc-100"
              />
            </div>

            <button
              type="submit"
              disabled={emailCode.trim().length !== 6 || isVerifyingEmail}
              className="w-full py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold rounded-xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-violet-600/20"
            >
              {isVerifyingEmail ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Verify & Activate Email MFA</span>
            </button>
          </form>
        )}

        <div className="text-center pt-2">
          <Link
            href="/login"
            className="text-xs text-zinc-500 hover:text-zinc-400 transition-colors"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function MfaSetupPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-500 text-xs">
        Loading MFA Security Enrollment...
      </div>
    }>
      <MfaSetupContent />
    </Suspense>
  );
}
