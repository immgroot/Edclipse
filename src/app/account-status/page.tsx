"use client";

import React, { useState, useEffect, Suspense, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import {
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
  RefreshCw,
  Mail,
  ArrowRight,
  ExternalLink,
  ShieldAlert,
  Lock,
  UserX,
  KeyRound,
  MessageSquare,
} from "lucide-react";
import { useSiteSettings } from "@/hooks/useSiteSettings";

type AccountStatus =
  | "UNVERIFIED"
  | "PENDING"
  | "ACTIVE"
  | "REJECTED"
  | "SUSPENDED"
  | "DELETED"
  | "UNAUTHENTICATED"
  | "UNKNOWN";

function AccountStatusContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings } = useSiteSettings();
  const tokenFromUrl = searchParams.get("token");
  const emailParam = searchParams.get("email");

  const [status, setStatus] = useState<AccountStatus>("UNKNOWN");
  const [maskedEmail, setMaskedEmail] = useState<string>(emailParam || "");
  const [userName, setUserName] = useState<string>("");
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [suspensionReason, setSuspensionReason] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [isVerifyingToken, setIsVerifyingToken] = useState<boolean>(!!tokenFromUrl);
  const [tokenVerifiedSuccess, setTokenVerifiedSuccess] = useState<boolean>(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  // Resend state
  const [resendEmailInput, setResendEmailInput] = useState<string>("");
  const [isResending, setIsResending] = useState<boolean>(false);
  const [resendFeedback, setResendFeedback] = useState<{
    type: "success" | "error" | null;
    message: string;
  }>({ type: null, message: "" });
  const [resendCooldown, setResendCooldown] = useState<number>(0);

  // Manual sign-in check state (if no cookie present)
  const [signInEmail, setSignInEmail] = useState<string>("");
  const [signInPassword, setSignInPassword] = useState<string>("");
  const [signInError, setSignInError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);

  const tokenProcessedRef = useRef(false);

  // Cooldown timer for resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  // Fetch Authoritative Server State
  const fetchStatus = useCallback(async (isManual = false) => {
    if (isManual) setIsChecking(true);
    try {
      const res = await fetch("/api/auth/account-status", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setStatus(data.status as AccountStatus);
        setIsAuthenticated(Boolean(data.authenticated));
        if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
        if (data.name) setUserName(data.name);
        if (data.rejectionReason) setRejectionReason(data.rejectionReason);
        if (data.suspensionReason) setSuspensionReason(data.suspensionReason);
      } else {
        setStatus(data.status ? (data.status as AccountStatus) : "UNAUTHENTICATED");
        setIsAuthenticated(false);
      }
    } catch {
      // In case of network error, do not overwrite if we already have a status
      setStatus((prev) => (!prev || prev === "UNKNOWN" ? "UNAUTHENTICATED" : prev));
    } finally {
      setIsLoading(false);
      if (isManual) setIsChecking(false);
    }
  }, []);

  // Initial token verification or status check
  useEffect(() => {
    let isMounted = true;

    async function initialize() {
      // 1. If a token was provided in the query string, verify it once!
      if (tokenFromUrl && !tokenProcessedRef.current) {
        tokenProcessedRef.current = true;
        try {
          const verifyRes = await fetch("/api/auth/verify-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: tokenFromUrl }),
          });
          const verifyData = await verifyRes.json();

          if (!isMounted) return;

          // Strip token from browser address bar immediately to prevent re-runs
          if (typeof window !== "undefined") {
            window.history.replaceState(null, "", "/account-status");
          }

          if (verifyRes.ok && verifyData.success) {
            setTokenVerifiedSuccess(true);
            const serverStatus = (verifyData.status as AccountStatus) || "PENDING";
            setStatus(serverStatus);
            if (verifyData.maskedEmail) setMaskedEmail(verifyData.maskedEmail);
          } else {
            // Invalid / expired token
            setStatus("UNVERIFIED");
            setResendFeedback({
              type: "error",
              message:
                verifyData.message ||
                "Verification token is invalid or expired. You can request a new one below.",
            });
          }
        } catch {
          if (!isMounted) return;
          setStatus("UNVERIFIED");
        } finally {
          setIsVerifyingToken(false);
          setIsLoading(false);
        }
        return;
      }

      // 2. No token in query -> fetch authoritative status from server
      await fetchStatus();
    }

    initialize();

    return () => {
      isMounted = false;
    };
  }, [tokenFromUrl, fetchStatus]);

  // Live auto-revalidation when status is PENDING (5s bounded polling + focus catch-up)
  useEffect(() => {
    if (status !== "PENDING") return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchStatus(false);
      }
    }, 5000);

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        fetchStatus(false);
      }
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("visibilitychange", handleFocus);
    window.addEventListener("online", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("visibilitychange", handleFocus);
      window.removeEventListener("online", handleFocus);
    };
  }, [status, fetchStatus]);

  // Handle Resend Verification Email
  const handleResendVerification = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (resendCooldown > 0 || isResending) return;

    const emailToSend = resendEmailInput.trim() || undefined;

    setIsResending(true);
    setResendFeedback({ type: null, message: "" });

    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailToSend }),
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setResendFeedback({
          type: "success",
          message: data.message || "Verification email sent. Check your inbox.",
        });
        setResendCooldown(60); // 60s cooldown to prevent spam
      } else {
        setResendFeedback({
          type: "error",
          message: data.message || data.error || "Failed to resend verification email.",
        });
      }
    } catch {
      setResendFeedback({
        type: "error",
        message: "Network error. Please try again in a few moments.",
      });
    } finally {
      setIsResending(false);
    }
  };

  // Handle Manual Sign-In to Check Status
  const handleManualSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signInEmail.trim() || !signInPassword || isSigningIn) return;

    setIsSigningIn(true);
    setSignInError(null);

    try {
      const res = await fetch("/api/auth/account-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: signInEmail.trim(),
          password: signInPassword,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setStatus(data.status as AccountStatus);
        if (data.maskedEmail) setMaskedEmail(data.maskedEmail);
        if (data.name) setUserName(data.name);
        if (data.rejectionReason) setRejectionReason(data.rejectionReason);
        if (data.suspensionReason) setSuspensionReason(data.suspensionReason);
      } else {
        setSignInError(data.error || "Invalid email or password.");
      }
    } catch {
      setSignInError("Unable to verify credentials. Please try again.");
    } finally {
      setIsSigningIn(false);
    }
  };

  // Stepper lifecycle calculation
  const getLifecycleSteps = () => {
    const isAccountCreated = status !== "UNAUTHENTICATED" && status !== "DELETED";
    const isEmailVerified =
      status === "PENDING" || status === "ACTIVE" || status === "SUSPENDED" || tokenVerifiedSuccess;
    const isAdminApproved = status === "ACTIVE";
    const isDeclined = status === "REJECTED";

    return [
      {
        id: 1,
        label: "Account Created",
        status: isAccountCreated ? "completed" : "pending",
        badge: "✓",
      },
      {
        id: 2,
        label: "Email Verification",
        status: isEmailVerified ? "completed" : status === "UNVERIFIED" ? "required" : "idle",
        badge: isEmailVerified ? "✓" : "Required",
      },
      {
        id: 3,
        label: "Admin Review",
        status: isAdminApproved
          ? "completed"
          : isDeclined
          ? "declined"
          : isEmailVerified
          ? "pending"
          : "idle",
        badge: isAdminApproved
          ? "✓"
          : isDeclined
          ? "Declined"
          : isEmailVerified
          ? "Pending"
          : "—",
      },
      {
        id: 4,
        label: "Platform Access",
        status: isAdminApproved ? "ready" : "locked",
        badge: isAdminApproved ? "Ready" : "Locked",
      },
    ];
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 relative overflow-hidden transition-colors">
      {/* Background ambient lighting */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-violet-600/10 dark:bg-violet-600/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md flex flex-col items-center relative z-10 animate-fade-in space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-1">
          <EdclipseLogo size="lg" showTagline />
          <p className="text-[11px] text-stone-500 dark:text-zinc-500 font-mono tracking-wider uppercase pt-1">
            Access Verification &amp; Account Status
          </p>
        </div>

        {/* Loading Spinner */}
        {isLoading && (
          <div className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-8 flex flex-col items-center justify-center space-y-3 shadow-xl">
            <RefreshCw className="w-7 h-7 text-violet-600 dark:text-violet-400 animate-spin" />
            <p className="text-xs text-stone-600 dark:text-zinc-400 font-medium">
              Checking authoritative account status...
            </p>
          </div>
        )}

        {!isLoading && (
          <>
            {/* Step Progress / Lifecycle Indicator */}
            {status !== "UNAUTHENTICATED" && (
              <div className="w-full p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm">
                <div className="grid grid-cols-4 gap-2 text-center">
                  {getLifecycleSteps().map((step) => {
                    let badgeColor =
                      "bg-stone-100 dark:bg-zinc-800 text-stone-500 dark:text-zinc-400 border-stone-200 dark:border-zinc-700";
                    let labelColor = "text-stone-500 dark:text-zinc-500";

                    if (step.status === "completed" || step.status === "ready") {
                      badgeColor =
                        "bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800/60";
                      labelColor = "text-stone-800 dark:text-zinc-300 font-semibold";
                    } else if (step.status === "required" || step.status === "pending") {
                      badgeColor =
                        "bg-amber-50 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800/60 animate-pulse";
                      labelColor = "text-amber-700 dark:text-amber-300 font-semibold";
                    } else if (step.status === "declined") {
                      badgeColor =
                        "bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800/60";
                      labelColor = "text-rose-700 dark:text-rose-300 font-semibold";
                    }

                    return (
                      <div key={step.id} className="flex flex-col items-center gap-1.5">
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${badgeColor}`}
                        >
                          {step.badge}
                        </span>
                        <span className={`text-[10px] leading-tight ${labelColor}`}>
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 1. UNVERIFIED STATE */}
            {status === "UNVERIFIED" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Check your email
                    </h2>
                    <p className="text-[11px] text-stone-500 dark:text-zinc-400">
                      Email verification required
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed">
                  <p>We&apos;ve sent a verification link to:</p>
                  <p className="font-mono text-sm font-bold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 p-2.5 rounded-xl border border-violet-200 dark:border-violet-800/40 text-center tracking-wide">
                    {maskedEmail || "Your registered email"}
                  </p>
                  <p className="text-stone-500 dark:text-zinc-400 text-[11px] pt-1">
                    Click the link in your email to confirm ownership and send your account for administrator approval.
                  </p>
                </div>

                {/* Resend Feedback */}
                {resendFeedback.message && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                      resendFeedback.type === "success"
                        ? "bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300"
                    }`}
                  >
                    {resendFeedback.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{resendFeedback.message}</span>
                  </div>
                )}

                {/* Resend verification & Check Status Buttons */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleResendVerification()}
                    disabled={isResending || resendCooldown > 0}
                    className="w-full py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 text-xs font-semibold rounded-xl border border-stone-200 dark:border-zinc-700/60 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>
                      {isResending
                        ? "Sending link..."
                        : resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : "Resend verification email"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fetchStatus(true)}
                    disabled={isChecking}
                    className="btn-specular w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
                    <span>{isChecking ? "Checking Status..." : "Check Status"}</span>
                  </button>
                </div>

                <div className="pt-2 text-center border-t border-stone-100 dark:border-[#1f1f2e]">
                  <p className="text-xs text-stone-500 dark:text-zinc-400">
                    Already verified?{" "}
                    <Link
                      href="/login"
                      className="text-violet-600 dark:text-violet-400 hover:underline font-semibold"
                    >
                      Continue to Login
                    </Link>
                  </p>
                </div>
              </div>
            )}

            {/* 2. PENDING ADMIN APPROVAL STATE */}
            {status === "PENDING" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                {tokenVerifiedSuccess ? (
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-300 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-sm text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Email confirmed ✓</span>
                    </div>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400/90">
                      Your email address has been verified successfully. Your Edclipse access request is now waiting for administrator approval.
                    </p>
                  </div>
                ) : null}

                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <Clock className="w-4 h-4 animate-pulse" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Access pending
                    </h2>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      ✓ Email verified
                    </p>
                  </div>
                </div>

                <div className="space-y-3 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed">
                  <p className="font-semibold text-stone-900 dark:text-zinc-200">
                    Your Edclipse account is waiting for approval.
                  </p>
                  <p className="text-stone-500 dark:text-zinc-400 text-[11px] leading-relaxed">
                    Edclipse is currently an invite-based private learning platform. Admissions staff evaluate applications periodically to ensure personalized student support and single-seat integrity.
                  </p>
                </div>

                {settings.discordEnabled && settings.discordInviteUrl ? (
                  <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-300">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Fast-Track Review via Discord</span>
                      </div>
                      <p className="text-[11px] text-indigo-700 dark:text-zinc-400 leading-relaxed">
                        Open an admissions ticket in our Discord server with your registered email to expedite review.
                      </p>
                    </div>

                    <a
                      href={settings.discordInviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>{settings.discordButtonLabel || "Join Official Discord"}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800/60 text-[11px] text-stone-600 dark:text-zinc-400 space-y-1">
                    <div className="font-semibold text-stone-800 dark:text-zinc-300">
                      Admissions Review:
                    </div>
                    <p>
                      Administrators review pending accounts periodically. You will receive access once approved.
                    </p>
                  </div>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => fetchStatus(true)}
                    disabled={isChecking}
                    className="btn-specular w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
                    <span>{isChecking ? "Checking Status..." : "Check Status"}</span>
                  </button>

                  <Link
                    href="/login"
                    className="w-full py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-300 text-xs font-semibold rounded-xl border border-stone-200 dark:border-zinc-700/60 transition-colors flex items-center justify-center gap-2"
                  >
                    <span>Continue to Login</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}

            {/* 3. ACTIVE STATE */}
            {status === "ACTIVE" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-emerald-300 dark:border-emerald-900/40 rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Access approved ✓
                    </h2>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      Ready to learn
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed">
                  <p className="font-semibold text-stone-900 dark:text-zinc-100">
                    Your Edclipse account is ready.
                  </p>
                  <p>
                    Your access request has been approved. You can now access your enrolled courses, syllabus, video lectures, and learning notes.
                  </p>
                </div>

                <div className="pt-2">
                  <Link
                    href={isAuthenticated ? "/" : "/login"}
                    className="btn-specular w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>{isAuthenticated ? "Continue to Dashboard" : "Continue to Login"}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            )}

            {/* 4. REJECTED STATE */}
            {status === "REJECTED" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-rose-300 dark:border-rose-900/40 rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Access request declined
                    </h2>
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      Application not approved
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed">
                  <p>Your Edclipse access request was not approved.</p>
                  {rejectionReason && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-zinc-950/80 border border-rose-200 dark:border-zinc-800 text-[11px] text-stone-700 dark:text-zinc-400 space-y-1">
                      <span className="font-semibold text-rose-900 dark:text-zinc-300">Reason:</span>
                      <p className="text-rose-700 dark:text-rose-300">{rejectionReason}</p>
                    </div>
                  )}
                  <p className="text-[11px] text-stone-500 dark:text-zinc-500 pt-1">
                    If an administrator re-evaluates and approves your request, your status will update automatically upon checking.
                  </p>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => fetchStatus(true)}
                    disabled={isChecking}
                    className="w-full py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 text-xs font-semibold rounded-xl border border-stone-200 dark:border-zinc-700/60 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
                    <span>{isChecking ? "Checking Status..." : "Check Status"}</span>
                  </button>

                  <Link
                    href="/login"
                    className="w-full py-2.5 px-4 bg-white dark:bg-zinc-900 hover:bg-stone-50 dark:hover:bg-zinc-800 text-stone-600 dark:text-zinc-400 text-xs font-medium rounded-xl border border-stone-200 dark:border-zinc-800 text-center block transition-colors"
                  >
                    Return to Login
                  </Link>
                </div>
              </div>
            )}

            {/* 5. SUSPENDED STATE */}
            {status === "SUSPENDED" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-amber-300 dark:border-amber-900/40 rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Account suspended
                    </h2>
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">Access disabled</p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-stone-700 dark:text-zinc-300 leading-relaxed">
                  <p>Your Edclipse account has been suspended.</p>
                  {suspensionReason && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-zinc-950/80 border border-amber-200 dark:border-zinc-800 text-[11px] text-stone-700 dark:text-zinc-400 space-y-1">
                      <span className="font-semibold text-amber-900 dark:text-zinc-300">Reason:</span>
                      <p className="text-amber-800 dark:text-amber-300">{suspensionReason}</p>
                    </div>
                  )}
                  <p className="text-[11px] text-stone-500 dark:text-zinc-400 pt-1">
                    If you believe this is an error, contact the platform administrator.
                  </p>
                </div>

                <div className="pt-2">
                  <Link
                    href="/login"
                    className="w-full py-2.5 px-4 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-300 text-xs font-semibold rounded-xl border border-stone-200 dark:border-zinc-700/60 text-center block transition-colors"
                  >
                    Return to Login
                  </Link>
                </div>
              </div>
            )}

            {/* 6. DELETED STATE */}
            {status === "DELETED" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-zinc-800 flex items-center justify-center text-stone-500 dark:text-zinc-400">
                    <UserX className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Account Removed
                    </h2>
                    <p className="text-[11px] text-stone-500 dark:text-zinc-400">No active record</p>
                  </div>
                </div>

                <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                  This user account was permanently removed or does not exist. If you wish to join Edclipse, you can submit a new access request.
                </p>

                <div className="pt-2">
                  <Link
                    href="/register"
                    className="btn-specular w-full py-3 px-4 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl text-center block transition-colors"
                  >
                    Register New Account
                  </Link>
                </div>
              </div>
            )}

            {/* 7. UNAUTHENTICATED / LOOKUP FORM */}
            {status === "UNAUTHENTICATED" && (
              <div className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-7 shadow-xl dark:shadow-2xl space-y-5 animate-fade-in">
                <div className="flex items-center gap-3 pb-3 border-b border-stone-100 dark:border-[#1f1f2e]">
                  <div className="w-9 h-9 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center text-violet-600 dark:text-violet-400">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
                      Check Account Status
                    </h2>
                    <p className="text-[11px] text-stone-500 dark:text-zinc-400">Private verification</p>
                  </div>
                </div>

                <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
                  Sign in with your registered credentials to check the authoritative status of your access request.
                </p>

                <form onSubmit={handleManualSignIn} className="space-y-3">
                  <input
                    type="email"
                    value={signInEmail}
                    onChange={(e) => setSignInEmail(e.target.value)}
                    placeholder="Registered email"
                    required
                    className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
                  />

                  <input
                    type="password"
                    value={signInPassword}
                    onChange={(e) => setSignInPassword(e.target.value)}
                    placeholder="Password"
                    required
                    className="w-full bg-stone-50 dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500"
                  />

                  {signInError && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
                      {signInError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSigningIn}
                    className="btn-specular w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSigningIn ? "Verifying..." : "Check Status"}
                  </button>
                </form>

                <div className="pt-2 text-center border-t border-stone-100 dark:border-[#1f1f2e]">
                  <Link
                    href="/login"
                    className="text-xs text-stone-500 dark:text-zinc-400 hover:text-stone-800 dark:hover:text-zinc-200 transition-colors font-medium"
                  >
                    Return to Sign In
                  </Link>
                </div>
              </div>
            )}
          </>
        )}

        {/* Minimal Footer */}
        <div className="pt-2 text-center">
          <p className="text-[11px] font-mono tracking-widest uppercase text-stone-400 dark:text-zinc-600">
            Private • Secure • Personal
          </p>
        </div>
      </div>
    </main>
  );
}

export default function AccountStatusPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-stone-50 dark:bg-[#09090d] flex items-center justify-center text-stone-500 dark:text-zinc-400 text-xs">
          Loading account status...
        </div>
      }
    >
      <AccountStatusContent />
    </Suspense>
  );
}
