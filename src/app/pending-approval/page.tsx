"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Clock, Layers, ArrowLeft, RefreshCw, CheckCircle2, ShieldAlert } from "lucide-react";

export default function PendingApprovalPage() {
  const [isChecking, setIsChecking] = useState(false);
  const [checkStatusMessage, setCheckStatusMessage] = useState<string | null>(null);

  const handleCheckStatus = async () => {
    setIsChecking(true);
    setCheckStatusMessage(null);

    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        if (data.user?.status === "ACTIVE") {
          window.location.href = "/";
          return;
        } else if (data.user?.status === "SUSPENDED") {
          setCheckStatusMessage("Your account is suspended. Please contact an administrator.");
        } else if (data.user?.status === "REJECTED") {
          setCheckStatusMessage("Your registration request was not approved.");
        } else {
          setCheckStatusMessage("Your account is still pending administrator approval.");
        }
      } else {
        setCheckStatusMessage("Please sign in to check your approval status.");
      }
    } catch {
      setCheckStatusMessage("Unable to verify status at this moment.");
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#09090b] relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md flex flex-col items-center relative z-10 animate-fade-in">
        {/* Brand Logo */}
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-700 flex items-center justify-center text-white shadow-xl shadow-amber-500/20 mb-4">
          <Clock className="w-6 h-6 animate-pulse" />
        </div>

        <h1 className="text-xl font-bold tracking-wider text-zinc-100 uppercase mb-1">
          VAULT LEARN
        </h1>

        <p className="text-sm font-medium text-amber-400 mb-6">
          Account Pending Approval
        </p>

        {/* Status Card */}
        <div className="w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-zinc-800/80">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
            <span className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
              Pending Administrator Review
            </span>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">
            Thank you for registering. Because VAULT LEARN is a private learning platform, accounts require manual approval by an administrator before access is granted.
          </p>

          <div className="bg-zinc-950/60 rounded-xl p-4 border border-zinc-800/60 space-y-2.5 text-xs text-zinc-400">
            <div className="font-semibold text-zinc-200">What happens next?</div>
            <div className="flex items-start gap-2">
              <span className="text-amber-400 font-mono font-bold">1.</span>
              <span>The administrator will review your account registration.</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-amber-400 font-mono font-bold">2.</span>
              <span>Your membership duration and course enrollment quota will be activated.</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="text-amber-400 font-mono font-bold">3.</span>
              <span>Once approved, you can log in with your credentials to start learning.</span>
            </div>
          </div>

          {checkStatusMessage && (
            <div className="p-3 rounded-xl bg-zinc-800/80 border border-zinc-700 text-xs text-zinc-200 text-center animate-fade-in">
              {checkStatusMessage}
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={isChecking}
              className="w-full py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold rounded-xl border border-zinc-700/60 transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? "animate-spin" : ""}`} />
              <span>{isChecking ? "Checking..." : "Check Status"}</span>
            </button>

            <Link
              href="/login"
              className="w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>

        {/* Minimal Footer */}
        <div className="mt-8 text-center">
          <p className="text-[11px] font-mono tracking-widest uppercase text-zinc-600">
            Private • Secure • Personal
          </p>
        </div>
      </div>
    </main>
  );
}
