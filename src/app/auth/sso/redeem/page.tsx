"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Loader2, AlertCircle } from "lucide-react";

export default function SsoRedeemPage() {
  const [status, setStatus] = useState<"processing" | "success" | "error">("processing");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    // 1. Frame-busting defense against clickjacking
    if (window.top !== window.self) {
      try {
        window.top!.location.href = window.self.location.href;
      } catch {
        // Fallback if cross-origin frame blocks location write
      }
      return;
    }

    // 2. Extract ticket strictly from URL fragment (#ticket=...)
    // Fragments are never transmitted in HTTP requests, keeping tickets completely out of server logs & referrers.
    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;

    const params = new URLSearchParams(hash);
    const ticket = params.get("ticket");

    // 3. Immediately scrub the fragment from the address bar and browser navigation history
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", window.location.pathname);
    }

    if (!ticket) {
      setStatus("error");
      setErrorMessage("No single-sign-on ticket was provided in the transition request.");
      const timer = setTimeout(() => {
        window.location.replace("/login?reason=SSO_FAILED&error=MISSING_TICKET");
      }, 1500);
      return () => clearTimeout(timer);
    }

    // 4. Secure POST redemption: Send ticket inside the request body, not in the URL
    fetch("/api/auth/sso", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ticket }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.success && data.destination) {
          setStatus("success");
          // Instant client navigation to authorized destination with active session cookie
          window.location.replace(data.destination);
        } else {
          setStatus("error");
          const errCode = data.error || "SSO_FAILED";
          setErrorMessage(data.message || `Redemption failed: ${errCode}`);
          setTimeout(() => {
            window.location.replace(`/login?reason=SSO_FAILED&error=${encodeURIComponent(errCode)}`);
          }, 1500);
        }
      })
      .catch((err) => {
        setStatus("error");
        setErrorMessage("Network error connecting to Edclipse authentication server.");
        setTimeout(() => {
          window.location.replace("/login?reason=SSO_FAILED&error=NETWORK_ERROR");
        }, 1500);
      });
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-zinc-900/80 border border-zinc-800 rounded-2xl p-8 text-center space-y-6 shadow-2xl backdrop-blur-md">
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
