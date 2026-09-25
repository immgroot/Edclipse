"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import {
  CheckCircle2,
  AlertCircle,
  Mail,
  ArrowRight,
  RefreshCw,
  Clock,
  ShieldCheck,
} from "lucide-react";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [state, setState] = useState<"loading" | "success" | "error" | "idle">(
    token ? "loading" : "idle"
  );
  const [message, setMessage] = useState("");
  const [resendEmail, setResendEmail] = useState("");
  const [isResending, setIsResending] = useState(false);
  const [resendStatus, setResendStatus] = useState<{
    type: "success" | "error" | null;
    message: string;
  }>({ type: null, message: "" });

  useEffect(() => {
    if (!token) return;

    let isMounted = true;

    async function verify() {
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });

        const data = await res.json();

        if (!isMounted) return;

        if (res.ok && data.success) {
          setState("success");
          setMessage(
            data.message ||
              "Your email has been verified. Your application is now in the administrator review queue."
          );
        } else {
          setState("error");
          setMessage(
            data.message ||
              "This verification link is invalid or has expired. Please request a new link below."
          );
        }
      } catch {
        if (!isMounted) return;
        setState("error");
        setMessage("A network error occurred while verifying your email. Please try again.");
      }
    }

    verify();

    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resendEmail.trim() || isResending) return;

    setIsResending(true);
    setResendStatus({ type: null, message: "" });

    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resendEmail.trim() }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setResendStatus({
          type: "success",
          message: data.message || "A new verification link has been sent to your email.",
        });
        setResendEmail("");
      } else {
        setResendStatus({
          type: "error",
          message: data.message || data.error || "Failed to resend verification email.",
        });
      }
    } catch {
      setResendStatus({
        type: "error",
        message: "Network error. Please try again.",
      });
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden">
      {/* Background radial glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10 space-y-6">
        {/* Brand header */}
        <div className="text-center space-y-2">
          <div className="inline-flex justify-center">
            <EdclipseLogo size="lg" showTagline />
          </div>
          <p className="text-xs text-zinc-400">
            Private Course Platform
          </p>
        </div>

        {/* Card */}
        <div className="p-8 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-2xl backdrop-blur-sm space-y-6">
          {/* 1. Loading State */}
          {state === "loading" && (
            <div className="text-center py-6 space-y-4">
              <div className="inline-flex p-3 rounded-2xl bg-violet-950/60 border border-violet-800/40 text-violet-400 animate-spin">
                <RefreshCw className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-zinc-100">
                  Verifying Your Email...
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Validating your cryptographic security token.
                </p>
              </div>
            </div>
          )}

          {/* 2. Success State */}
          {state === "success" && (
            <div className="text-center py-4 space-y-5 animate-fade-in">
              <div className="inline-flex p-3 rounded-2xl bg-emerald-950/60 border border-emerald-800/40 text-emerald-400">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div className="space-y-2">
                <h2 className="text-lg font-bold text-zinc-100">
                  Email Verified!
                </h2>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {message}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 text-left space-y-2">
                <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>Next Step: Administrator Review</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  To protect course integrity, all new accounts are individually reviewed by platform administrators. Once approved, your 45-day membership begins and you will receive a confirmation email.
                </p>
              </div>

              <div className="pt-2">
                <Link
                  href="/login"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-violet-900/30 transition-all"
                >
                  <span>Go to Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}

          {/* 3. Error / Expired State */}
          {state === "error" && (
            <div className="space-y-5 animate-fade-in">
              <div className="text-center space-y-2">
                <div className="inline-flex p-3 rounded-2xl bg-rose-950/60 border border-rose-800/40 text-rose-400">
                  <AlertCircle className="w-8 h-8" />
                </div>
                <h2 className="text-lg font-bold text-zinc-100">
                  Verification Failed
                </h2>
                <p className="text-xs text-rose-300 leading-relaxed">
                  {message}
                </p>
              </div>

              {/* Resend box */}
              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-3">
                <h3 className="text-xs font-semibold text-zinc-200">
                  Request a New Verification Link
                </h3>
                <form onSubmit={handleResend} className="space-y-2">
                  <input
                    type="email"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="Enter your registered email"
                    required
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-violet-500 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={isResending}
                    className="w-full py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{isResending ? "Sending..." : "Resend Link"}</span>
                  </button>
                </form>

                {resendStatus.message && (
                  <p
                    className={`text-[11px] ${
                      resendStatus.type === "success" ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {resendStatus.message}
                  </p>
                )}
              </div>

              <div className="text-center pt-2">
                <Link
                  href="/login"
                  className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  Return to Sign In
                </Link>
              </div>
            </div>
          )}

          {/* 4. Idle Landing State (User directed here after registering) */}
          {state === "idle" && (
            <div className="space-y-5 animate-fade-in text-center">
              <div className="inline-flex p-3 rounded-2xl bg-violet-950/60 border border-violet-800/40 text-violet-400">
                <Mail className="w-10 h-10" />
              </div>

              <div className="space-y-2">
                <h2 className="text-lg font-bold text-zinc-100">
                  Check Your Inbox
                </h2>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  We have sent a verification link to your registered email address. Please click the link inside the email to verify your ownership.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 text-left space-y-2">
                <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Why verify?</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Edclipse is an invite-only private course community. Verifying your email ensures genuine student registration and prevents unauthorized access requests.
                </p>
              </div>

              {/* Resend form */}
              <div className="pt-2 text-left border-t border-zinc-800/60">
                <p className="text-[11px] text-zinc-400 mb-2">
                  Didn&apos;t receive the email? Check spam or resend:
                </p>
                <form onSubmit={handleResend} className="space-y-2">
                  <input
                    type="email"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="Enter your registered email"
                    required
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={isResending}
                    className="w-full py-2 px-3 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{isResending ? "Sending..." : "Resend Verification Link"}</span>
                  </button>
                </form>

                {resendStatus.message && (
                  <p
                    className={`text-[11px] mt-2 ${
                      resendStatus.type === "success" ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {resendStatus.message}
                  </p>
                )}
              </div>

              <div className="pt-2">
                <Link
                  href="/login"
                  className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  Already verified? Sign In
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-400 text-xs">
          Loading verification...
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
