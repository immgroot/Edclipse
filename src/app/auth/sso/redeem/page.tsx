"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ShieldCheck,
  Loader2,
  AlertCircle,
  ArrowRightLeft,
  KeyRound,
} from "lucide-react";

interface AccountInfo {
  userId: string;
  email: string | null;
  name: string | null;
  role: string;
}

interface MfaChallengeInfo {
  mfaToken: string;
  methods: string[];
  preferredMethod: string;
  maskedEmail?: string;
  destination: string;
}

export default function SsoRedeemPage() {
  const [status, setStatus] = useState<
    "processing" | "confirm_switch" | "mfa_challenge" | "success" | "error"
  >("processing");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rawTicket, setRawTicket] = useState<string | null>(null);

  // Cross-account conflict state
  const [conflictData, setConflictData] = useState<{
    currentAccount: AccountInfo;
    incomingAccount: AccountInfo;
    destination: string;
  } | null>(null);

  // MFA Challenge state
  const [mfaData, setMfaData] = useState<MfaChallengeInfo | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);

  const executeRedeem = useCallback(
    async (ticket: string, confirmSwitch = false) => {
      try {
        setStatus("processing");
        setErrorMessage(null);

        const res = await fetch("/api/auth/sso", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ticket, confirmSwitch }),
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok && data.success) {
          // Case 1: MFA Verification Challenge Required
          if (data.requiresMfa && data.mfaToken) {
            setMfaData({
              mfaToken: data.mfaToken,
              methods: data.methods || ["TOTP"],
              preferredMethod: data.preferredMethod || "TOTP",
              maskedEmail: data.maskedEmail,
              destination: data.destination || "/admin",
            });
            setStatus("mfa_challenge");
            return;
          }

          // Case 2: Mandatory MFA Setup Required
          if (data.requiresMfaSetup && data.redirectTo) {
            setStatus("success");
            window.location.replace(data.redirectTo);
            return;
          }

          // Case 3: Direct verified session established
          if (data.destination) {
            setStatus("success");
            window.location.replace(data.destination);
            return;
          }
        }

        // Case 4: Cross-Account Conflict Confirmation Required
        if (data.requiresConfirmation && data.currentAccount && data.incomingAccount) {
          setConflictData({
            currentAccount: data.currentAccount,
            incomingAccount: data.incomingAccount,
            destination: data.destination || "/admin",
          });
          setStatus("confirm_switch");
          return;
        }

        // Case 5: Error condition
        setStatus("error");
        const errCode = data.error || "SSO_FAILED";
        setErrorMessage(data.message || `Redemption failed: ${errCode}`);
        setTimeout(() => {
          window.location.replace(`/login?reason=SSO_FAILED&error=${encodeURIComponent(errCode)}`);
        }, 2000);
      } catch {
        setStatus("error");
        setErrorMessage("Network error connecting to Edclipse authentication server.");
        setTimeout(() => {
          window.location.replace("/login?reason=SSO_FAILED&error=NETWORK_ERROR");
        }, 2000);
      }
    },
    []
  );

  useEffect(() => {
    // 1. Frame-busting defense against clickjacking
    if (window.top !== window.self) {
      try {
        window.top!.location.href = window.self.location.href;
      } catch {
        // Fallback
      }
      return;
    }

    // 2. Extract ticket strictly from URL fragment (#ticket=...)
    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;

    const params = new URLSearchParams(hash);
    const ticket = params.get("ticket");

    // 3. Immediately scrub the fragment from address bar and navigation history
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname);
    }

    if (!ticket) {
      setStatus("error");
      setErrorMessage("No single-sign-on authorization ticket was provided.");
      const timer = setTimeout(() => {
        window.location.replace("/login?reason=SSO_FAILED&error=MISSING_TICKET");
      }, 1500);
      return () => clearTimeout(timer);
    }

    setRawTicket(ticket);
    executeRedeem(ticket, false);
  }, [executeRedeem]);

  // Submit MFA Code to existing /api/auth/login/mfa
  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaData || !mfaCode.trim() || mfaSubmitting) return;

    setMfaSubmitting(true);
    setMfaError(null);

    try {
      const res = await fetch("/api/auth/login/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mfaToken: mfaData.mfaToken,
          code: mfaCode.trim(),
          method: mfaData.preferredMethod,
        }),
      });

      const result = await res.json().catch(() => ({}));
      if (res.ok && result.success) {
        setStatus("success");
        window.location.replace(mfaData.destination || result.redirectTo || "/admin");
      } else {
        setMfaError(result.error || "Invalid verification code. Please check and try again.");
        setMfaSubmitting(false);
      }
    } catch {
      setMfaError("Network error during verification. Please try again.");
      setMfaSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl p-8 text-center space-y-6 shadow-2xl backdrop-blur-md">
        {/* State: Processing */}
        {status === "processing" && (
          <>
            <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-indigo-500/10 animate-ping" />
              <div className="relative w-14 h-14 rounded-full bg-indigo-950/60 border border-indigo-700/60 flex items-center justify-center text-indigo-400">
                <Loader2 className="w-7 h-7 animate-spin" />
              </div>
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-zinc-100 tracking-tight">Securing Admin Session</h1>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Verifying authenticated desktop staff credentials and establishing encrypted browser session...
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-500 font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              <span>Zero-Trust Handoff Active</span>
            </div>
          </>
        )}

        {/* State: Cross-Account Conflict Confirmation */}
        {status === "confirm_switch" && conflictData && (
          <div className="space-y-5 text-left">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <ArrowRightLeft className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-zinc-100">Switch Account?</h1>
                <p className="text-xs text-zinc-400">An active session for a different user exists in this browser.</p>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 text-xs space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Current Browser Session</div>
                <div className="font-semibold text-zinc-200">{conflictData.currentAccount.name || conflictData.currentAccount.email}</div>
                <div className="text-zinc-400 text-[11px] font-mono">{conflictData.currentAccount.email} • {conflictData.currentAccount.role}</div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-800/40 text-xs space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-400">Incoming Desktop Account</div>
                <div className="font-semibold text-zinc-100">{conflictData.incomingAccount.name || conflictData.incomingAccount.email}</div>
                <div className="text-indigo-300 text-[11px] font-mono">{conflictData.incomingAccount.email} • {conflictData.incomingAccount.role}</div>
              </div>
            </div>

            <div className="text-[11px] text-zinc-400 leading-relaxed">
              Target Portal: <code className="text-indigo-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">{conflictData.destination}</code>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => rawTicket && executeRedeem(rawTicket, true)}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white transition-colors flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
              >
                <span>Switch Account & Continue</span>
              </button>
              <button
                type="button"
                onClick={() => window.location.replace("/admin")}
                className="w-full py-2 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-300 transition-colors"
              >
                Cancel & Stay Logged In
              </button>
            </div>
          </div>
        )}

        {/* State: Two-Factor Authentication Challenge */}
        {status === "mfa_challenge" && mfaData && (
          <form onSubmit={handleMfaSubmit} className="space-y-5 text-left">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold text-zinc-100">Two-Factor Authentication</h1>
                <p className="text-xs text-zinc-400">
                  {mfaData.preferredMethod === "EMAIL"
                    ? `Enter the code sent to ${mfaData.maskedEmail || "your email"}`
                    : "Enter the 6-digit code from your authenticator app"}
                </p>
              </div>
            </div>

            {mfaError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/50 flex items-start gap-2 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{mfaError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="mfa-code" className="block text-xs font-medium text-zinc-300">
                Verification Code
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                autoFocus
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\s+/g, ""))}
                placeholder="123456"
                className="w-full px-4 py-3 rounded-xl bg-zinc-950 border border-zinc-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 text-center font-mono text-lg tracking-widest text-zinc-100 placeholder:text-zinc-600"
              />
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="submit"
                disabled={mfaSubmitting || !mfaCode.trim()}
                className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20"
              >
                {mfaSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>Verify & Open Admin Portal</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.location.replace("/login")}
                className="w-full py-2 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-300 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* State: Success */}
        {status === "success" && (
          <>
            <div className="w-14 h-14 rounded-full bg-emerald-950/60 border border-emerald-700/60 flex items-center justify-center mx-auto text-emerald-400">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-zinc-100">Session Verified</h1>
              <p className="text-xs text-zinc-400">Redirecting to requested administration portal...</p>
            </div>
          </>
        )}

        {/* State: Error */}
        {status === "error" && (
          <>
            <div className="w-14 h-14 rounded-full bg-rose-950/60 border border-rose-700/60 flex items-center justify-center mx-auto text-rose-400">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-bold text-zinc-100">Access Denied</h1>
              <p className="text-xs text-rose-400/90">{errorMessage || "Invalid or expired authorization ticket."}</p>
              <p className="text-[11px] text-zinc-500">Redirecting to login...</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
