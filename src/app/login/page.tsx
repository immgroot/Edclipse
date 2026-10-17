"use client";

import React, { useState, Suspense } from "react";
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
};

function LoginContent() {
  const router = useRouter();
  const { refreshSession } = useSession();
  const searchParams = useSearchParams();
  const reasonParam = searchParams.get("reason");
  const initialReason = reasonParam ? REASON_MESSAGES[reasonParam] || null : null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(false);
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialReason);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const passwordInputRef = React.useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!email.trim() && !password.trim()) || isLoading) return;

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
          totpCode: requiresMfa ? totpCode.trim() : undefined,
          trustDevice: requiresMfa ? trustDevice : false,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.requiresMfa) {
          setRequiresMfa(true);
          setErrorMessage("Please enter the 6-digit code from your authenticator app.");
          setIsLoading(false);
          return;
        }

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

      // Successful login -> Refresh session and redirect
      await refreshSession();
      const returnUrlParam = searchParams.get("returnUrl") || searchParams.get("from");
      const isSafeReturnUrl =
        returnUrlParam &&
        returnUrlParam.startsWith("/") &&
        !returnUrlParam.startsWith("//") &&
        !returnUrlParam.includes("://") &&
        !returnUrlParam.includes("\\");

      const destination = isSafeReturnUrl ? returnUrlParam : (data.redirectTo || "/");
      router.push(destination);
      router.refresh();
    } catch {
      setErrorMessage("Unable to connect to server. Please try again.");
      setIsLoading(false);
    }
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
            Sign in to access your course curriculum, lecture attachments, and personal learning progress.
          </p>
        </div>

        {/* Reason / Security Notification Banner */}
        {/* Reason / Security Notification Banner */}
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

              {/* Special action for UNVERIFIED email */}
              {errorStatus === "UNVERIFIED" && (
                <div>
                  <Link
                    href="/verify-email"
                    className="inline-flex items-center gap-1 font-semibold text-amber-400 hover:text-amber-300 underline"
                  >
                    <span>Go to Email Verification</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              )}

              {/* Special action for ACCOUNT_NOT_FOUND */}
              {errorCode === "ACCOUNT_NOT_FOUND" && (
                <div className="pt-1">
                  <Link
                    href="/register"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white font-medium rounded-lg text-[11px] shadow-sm transition-all"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Request Access</span>
                  </Link>
                </div>
              )}

              {/* Special action for INVALID_PASSWORD */}
              {errorCode === "INVALID_PASSWORD" && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPassword("");
                      setErrorMessage(null);
                      setErrorCode(null);
                      passwordInputRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium rounded-lg text-[11px] transition-colors cursor-pointer"
                  >
                    <span>Try Again</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="w-full space-y-3.5">
          {!requiresMfa ? (
            <>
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
                    if (errorMessage) {
                      setErrorMessage(null);
                      setErrorCode(null);
                    }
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
                    if (errorMessage) {
                      setErrorMessage(null);
                      setErrorCode(null);
                    }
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
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </>
          ) : (
            /* MFA TOTP code step */
            <div className="space-y-2 p-4 rounded-xl bg-zinc-900/80 border border-violet-500/40 animate-fade-in">
              <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold">
                <KeyRound className="w-4 h-4" />
                <span>Two-Factor Authentication</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Enter the 6-digit code from your authenticator app (Google Authenticator, Authy, etc.):
              </p>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                autoFocus
                required
                className="w-full bg-zinc-950 border border-zinc-700 focus:border-violet-500 rounded-xl px-4 py-3 text-center text-lg font-mono tracking-widest text-zinc-100"
              />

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
            </div>
          )}

          {/* Continue Button */}
          <button
            type="submit"
            disabled={!email.trim() || !password || isLoading || (requiresMfa && totpCode.length < 6)}
            className="w-full py-3 px-4 bg-violet-600 hover:bg-violet-500 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading ? (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>{requiresMfa ? "Verify & Sign In" : "Sign In"}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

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
            <Link
              href="/verify-email"
              className="text-zinc-400 hover:text-zinc-300 underline"
            >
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
