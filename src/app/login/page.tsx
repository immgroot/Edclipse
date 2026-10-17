"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ArrowRight,
  UserPlus,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  RefreshCw,
  Smartphone,
  FileCode,
  ArrowLeft,
} from "lucide-react";

import { useSession } from "@/components/auth/SessionContext";

const REASON_MESSAGES: Record<string, string> = {
  forced_logout:
    "Your session was invalidated because another device logged in or an administrator ended your session.",
  suspended: "Your account has been suspended by an administrator.",
  rejected: "Your account application was reviewed and not approved.",
  membership_expired:
    "Your platform membership has expired. Please contact an administrator for renewal.",
  session_expired: "Your login session has expired. Please sign in again.",
  mfa_required:
    "Two-factor authentication is required to authorize this application. Please sign in to verify your identity.",
};

type MfaMethod = "TOTP" | "EMAIL" | "RECOVERY_CODE";

function LoginContent() {
  const router = useRouter();
  const { refreshSession } = useSession();
  const searchParams = useSearchParams();
  const reasonParam = searchParams.get("reason");
  const initialReason = reasonParam ? REASON_MESSAGES[reasonParam] || null : null;

  // Stage 1 State
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Stage 2 MFA Challenge State
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [allowedMethods, setAllowedMethods] = useState<MfaMethod[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<MfaMethod>("TOTP");
  const [maskedEmail, setMaskedEmail] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(false);
  const [isStaffUser, setIsStaffUser] = useState(false);

  // Email OTP Cooldown & Dispatch State
  const [emailDispatched, setEmailDispatched] = useState(false);
  const [emailSending, setEmailSending] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailSentNotice, setEmailSentNotice] = useState<string | null>(null);

  // General Status & Feedback
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialReason);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const passwordInputRef = React.useRef<HTMLInputElement>(null);

  // Email OTP countdown timer
  useEffect(() => {
    if (emailCooldown <= 0) return;
    const timer = setInterval(() => {
      setEmailCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [emailCooldown]);

  // Stage 1: Primary Password Submission
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMessage(null);
    setErrorStatus(null);
    setErrorCode(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        // Case A: Two-Stage MFA Challenge Required
        if (data.requiresMfa && data.mfaToken) {
          setRequiresMfa(true);
          setMfaToken(data.mfaToken);
          setIsStaffUser(Boolean(data.isStaff));
          setAllowedMethods(data.methods || ["TOTP"]);
          setMaskedEmail(data.maskedEmail || null);
          const initialMethod = (data.preferredMethod as MfaMethod) || (data.methods?.[0] as MfaMethod) || "TOTP";
          setSelectedMethod(initialMethod);
          setEmailDispatched(false);
          setIsLoading(false);
          return;
        }

        // Case B: Post-deadline Staff Mandatory MFA Setup Required
        if (data.requiresMfaSetup && data.setupToken) {
          sessionStorage.setItem("edclipse_mfa_setup_token", data.setupToken);
          router.push(data.redirectTo || "/auth/mfa/setup");
          return;
        }

        // Account status redirections
        if (
          data.status &&
          ["UNVERIFIED", "PENDING", "REJECTED", "SUSPENDED"].includes(data.status)
        ) {
          router.push(data.redirectTo || "/account-status");
          return;
        }

        setErrorStatus(data.status || null);
        setErrorCode(data.code || null);
        setErrorMessage(data.error || "Invalid email or password.");
        setIsLoading(false);
        return;
      }

      // Successful direct login (Students or grace-period staff without MFA)
      await finalizeLogin(data.redirectTo);
    } catch {
      setErrorMessage("Unable to connect to server. Please try again.");
      setIsLoading(false);
    }
  };

  // Stage 2: MFA Verification Submission
  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaToken || !mfaCode.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/auth/login/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mfaToken,
          method: selectedMethod,
          code: mfaCode.trim(),
          trustDevice,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.code === "MFA_TOKEN_EXPIRED") {
          setErrorMessage("Your two-factor verification session has expired. Please sign in again.");
          handleResetToPassword();
          return;
        }
        setErrorMessage(data.error || "Invalid verification code.");
        setIsLoading(false);
        return;
      }

      await finalizeLogin(data.redirectTo);
    } catch {
      setErrorMessage("Unable to verify two-factor authentication code. Please try again.");
      setIsLoading(false);
    }
  };

  const dispatchEmailOtp = async (tokenOverride?: string) => {
    const token = tokenOverride || mfaToken;
    if (!token || emailSending || emailCooldown > 0) return;

    setEmailSending(true);
    setEmailSentNotice(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/auth/mfa/send-email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mfaToken: token }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Failed to dispatch verification email.");
      } else {
        setEmailSentNotice(data.message || "A 6-digit verification code was sent to your email.");
        setEmailCooldown(data.cooldownSeconds || 60);
      }
    } catch {
      setErrorMessage("Network error while sending verification code.");
    } finally {
      setEmailSending(false);
    }
  };

  const handleResetToPassword = () => {
    setRequiresMfa(false);
    setMfaToken(null);
    setMfaCode("");
    setEmailSentNotice(null);
    setEmailDispatched(false);
    setIsLoading(false);
  };

  const finalizeLogin = async (defaultRedirect?: string) => {
    await refreshSession();
    const returnUrlParam = searchParams.get("returnUrl") || searchParams.get("from");
    const isSafeReturnUrl =
      returnUrlParam &&
      returnUrlParam.startsWith("/") &&
      !returnUrlParam.startsWith("//") &&
      !returnUrlParam.includes("://") &&
      !returnUrlParam.includes("\\");

    const destination = isSafeReturnUrl ? returnUrlParam : (defaultRedirect || "/");
    router.push(destination);
    router.refresh();
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 bg-zinc-950 relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-sm flex flex-col items-center relative z-10 animate-fade-in space-y-6">
        {/* Brand Logo & Title */}
        <div className="flex flex-col items-center text-center space-y-2">
          <EdclipseLogo size="lg" showTagline />
          <p className="text-xs text-zinc-400 max-w-[280px] leading-relaxed pt-1">
            {requiresMfa
              ? "Complete two-factor authentication to access your account."
              : "Sign in to access your course curriculum, lecture attachments, and personal learning progress."}
          </p>
        </div>

        {/* Feedback / Error Notice */}
        {errorMessage && (
          <div
            className={`w-full p-3.5 rounded-xl border text-xs flex items-start gap-2.5 animate-slide-down ${
              errorStatus === "UNVERIFIED"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1.5">
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          </div>
        )}

        {emailSentNotice && (
          <div className="w-full p-3 rounded-xl border border-violet-500/30 bg-violet-500/10 text-xs text-violet-300 flex items-center gap-2 animate-slide-down">
            <Mail className="w-4 h-4 shrink-0" />
            <span>{emailSentNotice}</span>
          </div>
        )}

        {/* Login Form */}
        {!requiresMfa ? (
          /* ================= STAGE 1: EMAIL & PASSWORD ================= */
          <form onSubmit={handlePasswordSubmit} className="w-full space-y-4">
            {/* Email input */}
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
                <Mail className="w-4 h-4" />
              </div>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Email address"
                autoFocus
                required
                disabled={isLoading}
                className="w-full bg-zinc-900/90 border border-zinc-800 focus:border-violet-500/80 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all"
              />
            </div>

            {/* Password input */}
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
                <Lock className="w-4 h-4" />
              </div>

              <input
                ref={passwordInputRef}
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Password"
                required
                disabled={isLoading}
                className="w-full bg-zinc-900/90 border border-zinc-800 focus:border-violet-500/80 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-10 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all"
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={!email.trim() || !password || isLoading}
              className="w-full py-3 px-4 bg-violet-600 hover:bg-violet-500 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          /* ================= STAGE 2: MFA CHALLENGE ================= */
          <form onSubmit={handleMfaSubmit} className="w-full space-y-4 animate-fade-in">
            {/* Method Switcher Header */}
            <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
              <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-violet-400" />
                <span>Verification Method</span>
              </span>
              <button
                type="button"
                onClick={handleResetToPassword}
                className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Back</span>
              </button>
            </div>

            {/* Method Tabs if multiple are available */}
            {allowedMethods.length > 1 && (
              <div className="grid grid-cols-3 gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800">
                {allowedMethods.includes("TOTP") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMethod("TOTP");
                      setMfaCode("");
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                      selectedMethod === "TOTP"
                        ? "bg-violet-600 text-white shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>App</span>
                  </button>
                )}

                {allowedMethods.includes("EMAIL") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMethod("EMAIL");
                      setMfaCode("");
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                      selectedMethod === "EMAIL"
                        ? "bg-violet-600 text-white shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedMethod("RECOVERY_CODE");
                    setMfaCode("");
                  }}
                  className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                    selectedMethod === "RECOVERY_CODE"
                      ? "bg-violet-600 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5" />
                  <span>Recovery</span>
                </button>
              </div>
            )}

            {/* Challenge Input Container */}
            <div className="p-4 rounded-xl bg-zinc-900/80 border border-violet-500/40 space-y-3">
              {selectedMethod === "TOTP" && (
                <>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Enter the 6-digit code from your authenticator app (Google Authenticator, Microsoft Authenticator, Authy):
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    autoFocus
                    required
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-violet-500 rounded-xl px-4 py-3 text-center text-xl font-mono tracking-widest text-zinc-100"
                  />
                </>
              )}

              {selectedMethod === "EMAIL" && (
                <div className="space-y-3">
                  {!emailDispatched ? (
                    <div className="space-y-3 py-1">
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        To sign in using Email OTP, click below to dispatch a single-use 6-digit verification code to:
                      </p>
                      <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs font-mono text-zinc-200 truncate">
                          <Mail className="w-4 h-4 text-violet-400 shrink-0" />
                          <span className="truncate">{maskedEmail || "your registered email"}</span>
                        </div>
                        <button
                          type="button"
                          disabled={emailSending}
                          onClick={async () => {
                            await dispatchEmailOtp();
                            setEmailDispatched(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold shadow-md shadow-violet-600/20 transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {emailSending ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Mail className="w-3.5 h-3.5" />
                          )}
                          <span>{emailSending ? "Sending..." : "Send Code"}</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-zinc-500 leading-relaxed">
                        No email is sent until you click <strong>Send Code</strong>. The code expires in 5 minutes.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300">
                          Code dispatched to: <strong>{maskedEmail || "your email"}</strong>
                        </span>
                        <button
                          type="button"
                          disabled={emailSending || emailCooldown > 0}
                          onClick={() => dispatchEmailOtp()}
                          className="text-violet-400 hover:text-violet-300 disabled:opacity-50 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${emailSending ? "animate-spin" : ""}`} />
                          <span>{emailCooldown > 0 ? `Resend (${emailCooldown}s)` : "Resend code"}</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={6}
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                        placeholder="000000"
                        autoFocus
                        required
                        className="w-full bg-zinc-950 border border-zinc-700 focus:border-violet-500 rounded-xl px-4 py-3 text-center text-xl font-mono tracking-widest text-zinc-100"
                      />
                    </>
                  )}
                </div>
              )}

              {selectedMethod === "RECOVERY_CODE" && (
                <>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Enter one of your 64-bit single-use recovery codes (format: XXXX-XXXX-XXXX-XXXX):
                  </p>
                  <input
                    type="text"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.toUpperCase())}
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    autoFocus
                    required
                    className="w-full bg-zinc-950 border border-zinc-700 focus:border-violet-500 rounded-xl px-4 py-3 text-center text-sm font-mono tracking-wider text-zinc-100"
                  />
                </>
              )}

              {/* 30-Day Device Trust Checkbox (Students Only; Staff Subject to Mandatory MFA) */}
              {!isStaffUser && (
                <label className="flex items-start gap-2.5 pt-2 text-xs text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={trustDevice}
                    onChange={(e) => setTrustDevice(e.target.checked)}
                    className="mt-0.5 rounded border-zinc-700 bg-zinc-950 text-violet-600 focus:ring-violet-500/40"
                  />
                  <div>
                    <span className="font-medium text-zinc-200">Trust this device for 30 days</span>
                    <p className="text-[11px] text-zinc-400 font-normal mt-0.5 leading-relaxed">
                      Skip two-factor verification on this browser for 30 days. You can revoke trusted devices anytime from Security Settings.
                    </p>
                  </div>
                </label>
              )}
            </div>

            {/* Verify & Sign In Button */}
            <button
              type="submit"
              disabled={
                !mfaCode.trim() ||
                isLoading ||
                (selectedMethod === "EMAIL" && !emailDispatched)
              }
              className="w-full py-3 px-4 bg-violet-600 hover:bg-violet-500 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>
                    {selectedMethod === "EMAIL" && !emailDispatched
                      ? "Send Code to Proceed"
                      : "Verify & Sign In"}
                  </span>
                  <ShieldCheck className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Register / Request Account Link */}
        <div className="text-center w-full space-y-2">
          <p className="text-xs text-zinc-400">
            Don&apos;t have an account?{" "}
            <Link
              href="/register"
              className="text-violet-400 hover:text-violet-300 font-medium inline-flex items-center gap-1 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Request Access</span>
            </Link>
          </p>

          <p className="text-[11px] text-zinc-500">
            Need to verify your email?{" "}
            <Link href="/verify-email" className="text-zinc-400 hover:text-zinc-300 underline">
              Verify address
            </Link>
          </p>
        </div>

        {/* Minimal Footer */}
        <div className="pt-6 text-center">
          <p className="text-[11px] font-mono tracking-widest uppercase text-zinc-600">
            Private • Secure • Personal
          </p>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-500 text-xs">
          Loading sign in...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
