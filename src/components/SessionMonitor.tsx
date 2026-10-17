"use client";

import React, { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert, LogIn, Laptop, Globe } from "lucide-react";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";

const PUBLIC_ROUTES = [
  "/login",
  "/register",
  "/pending-approval",
  "/verify-email",
  "/account-status",
  "/auth/desktop-authorize",
];

interface SessionEndedData {
  reason: "session_replaced" | "session_revoked" | "session_expired" | "forced_logout" | "suspended" | "rejected" | string;
  context?: {
    browserFamily?: string | null;
    osFamily?: string | null;
    countryName?: string | null;
  } | null;
  message?: string;
}

export function SessionMonitor() {
  const pathname = usePathname();
  const router = useRouter();
  const isCheckingRef = useRef(false);
  const lastCheckTimeRef = useRef(Date.now());
  const [sessionEnded, setSessionEnded] = useState<SessionEndedData | null>(null);

  useEffect(() => {
    // Listen for custom session-ended events dispatched by API fetch helpers
    const handleCustomSessionEnded = (e: Event) => {
      const customEvent = e as CustomEvent<SessionEndedData>;
      if (customEvent.detail) {
        setSessionEnded(customEvent.detail);
      }
    };
    window.addEventListener("edclipse:session-ended", handleCustomSessionEnded);

    // Skip periodic polling on public authentication screens
    const isPublic = PUBLIC_ROUTES.some((route) => pathname.startsWith(route));
    if (isPublic) {
      return () => {
        window.removeEventListener("edclipse:session-ended", handleCustomSessionEnded);
      };
    }

    const checkSession = async () => {
      if (isCheckingRef.current || sessionEnded) return;
      isCheckingRef.current = true;

      try {
        const res = await fetch("/api/auth/session-status", {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });

        if (res.ok) {
          const data = await res.json();
          if (!data.authenticated && data.reason && data.reason !== "unauthenticated") {
            // Immediate transition to Session Ended UX (prevents half-authenticated state)
            setSessionEnded({
              reason: data.reason,
              context: data.newSignInContext || null,
              message: data.details || null,
            });

            // Cleanly flush stale cookie in background
            fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
          }
        }
      } catch {
        // Suppress transient offline network interruptions
      } finally {
        isCheckingRef.current = false;
        lastCheckTimeRef.current = Date.now();
      }
    };

    // 1. Initial check (throttled)
    if (Date.now() - lastCheckTimeRef.current > 10000) {
      checkSession();
    }

    // 2. Periodic background check every 40 seconds
    const interval = setInterval(checkSession, 40000);

    // 3. Check on window focus (when student returns to tab)
    const handleFocus = () => {
      if (Date.now() - lastCheckTimeRef.current > 15000) {
        checkSession();
      }
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("edclipse:session-ended", handleCustomSessionEnded);
    };
  }, [pathname, sessionEnded]);

  const handleSignInAgain = () => {
    setSessionEnded(null);
    const reasonParam = sessionEnded?.reason ? `?reason=${encodeURIComponent(sessionEnded.reason)}` : "";
    router.push(`/login${reasonParam}`);
    router.refresh();
  };

  if (!sessionEnded) return null;

  const isReplaced = sessionEnded.reason === "session_replaced";
  const isRevoked = sessionEnded.reason === "session_revoked";
  const isSuspended = sessionEnded.reason === "suspended";

  return (
    <div className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 select-none animate-fade-in">
      <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6 text-center">
        {/* Brand Header */}
        <div className="flex justify-center">
          <EdclipseLogo size="sm" showTagline={false} />
        </div>

        {/* Icon & Title */}
        <div className="space-y-2">
          <div className="mx-auto w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-zinc-100 tracking-tight">
            {isSuspended ? "ACCOUNT SUSPENDED" : "SESSION ENDED"}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed max-w-sm mx-auto">
            {isReplaced
              ? "Your account was signed in on another device, so this session has been signed out."
              : isRevoked
              ? "This session was signed out remotely from another device or settings."
              : isSuspended
              ? sessionEnded.message || "Your account access has been suspended by an administrator."
              : "Your login session has expired or another device signed in. Please sign in again."}
          </p>
        </div>

        {/* Safe Context Info (New sign-in: Chrome • Windows • Pakistan) */}
        {isReplaced && sessionEnded.context && (
          <div className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 text-xs text-zinc-300 space-y-1 font-mono">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">
              New Sign-in Detected
            </div>
            <div className="flex items-center justify-center gap-2 text-zinc-300">
              <Laptop className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>
                {[
                  sessionEnded.context.browserFamily,
                  sessionEnded.context.osFamily,
                ]
                  .filter(Boolean)
                  .join(" • ") || "Unknown device"}
              </span>
              {sessionEnded.context.countryName && (
                <>
                  <span className="text-zinc-600">•</span>
                  <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{sessionEnded.context.countryName}</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Action Button */}
        <div>
          <button
            onClick={handleSignInAgain}
            className="w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In Again</span>
          </button>
        </div>
      </div>
    </div>
  );
}
