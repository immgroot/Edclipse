"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

const PUBLIC_ROUTES = [
  "/login",
  "/register",
  "/pending-approval",
  "/verify-email",
  "/account-status",
];

export function SessionMonitor() {
  const pathname = usePathname();
  const router = useRouter();
  const isCheckingRef = useRef(false);
  const lastCheckTimeRef = useRef(Date.now());

  useEffect(() => {
    // Skip session monitoring on public unauthenticated screens
    const isPublic = PUBLIC_ROUTES.some((route) => pathname.startsWith(route));
    if (isPublic) return;

    const checkSession = async () => {
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;

      try {
        const res = await fetch("/api/auth/session-status", {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });

        if (res.ok) {
          const data = await res.json();
          if (!data.authenticated && data.reason && data.reason !== "unauthenticated") {
            // Store details safely in sessionStorage if user-visible reason exists
            if (data.details) {
              try {
                sessionStorage.setItem("edclipse_status_reason", String(data.details));
              } catch {}
            }

            const safeReason = encodeURIComponent(data.reason);
            router.push(`/login?reason=${safeReason}`);
          }
        }
      } catch (err) {
        // Suppress transient network offline blips
      } finally {
        isCheckingRef.current = false;
        lastCheckTimeRef.current = Date.now();
      }
    };

    // 1. Check on mount / navigation (throttled to at most once every 10 seconds)
    if (Date.now() - lastCheckTimeRef.current > 10000) {
      checkSession();
    }

    // 2. Periodic background check every 50 seconds
    const interval = setInterval(checkSession, 50000);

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
    };
  }, [pathname, router]);

  return null;
}
