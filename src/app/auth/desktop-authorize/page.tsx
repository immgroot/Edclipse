import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireActiveUser, SESSION_COOKIE_NAME } from "@/lib/auth-server";
import { checkStaffEligibility } from "@/lib/desktop-auth";
import { DesktopAuthorizeClient } from "./DesktopAuthorizeClient";
import { ShieldAlert } from "lucide-react";

interface PageProps {
  searchParams: Promise<{
    code_challenge?: string;
    state?: string;
    redirect_uri?: string;
    client_device_id?: string;
    device_label?: string;
  }>;
}

export default async function DesktopAuthorizePage({ searchParams }: PageProps) {
  const params = await searchParams;

  // 1. Validate required PKCE parameters and loopback redirect URI first
  const { isValidLoopbackRedirectUri } = await import("@/lib/desktop-auth");
  const isPkceValid = Boolean(
    params.code_challenge &&
    params.code_challenge.length >= 40 &&
    params.state &&
    params.state.length >= 16 &&
    params.redirect_uri &&
    isValidLoopbackRedirectUri(params.redirect_uri)
  );

  if (!isPkceValid) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-zinc-900/60 border border-amber-900/50 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-amber-950/60 border border-amber-800/60 flex items-center justify-center mx-auto text-amber-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-zinc-100">Invalid Desktop Authorization Request</h1>
            <p className="text-xs text-zinc-400">
              This authorization endpoint requires cryptographic PKCE parameters and a valid local loopback callback initiated by the Edclipse Desktop Control Center application.
            </p>
          </div>
          <div className="pt-2">
            <a
              href="/admin"
              className="inline-block w-full py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 transition-colors"
            >
              Go to Admin Console
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Build validated return URL query
  const sp = new URLSearchParams();
  if (params.code_challenge) sp.set("code_challenge", params.code_challenge);
  if (params.state) sp.set("state", params.state);
  if (params.redirect_uri) sp.set("redirect_uri", params.redirect_uri);
  if (params.client_device_id) sp.set("client_device_id", params.client_device_id);
  if (params.device_label) sp.set("device_label", params.device_label);
  const qs = sp.toString();
  const returnUrl = encodeURIComponent(`/auth/desktop-authorize${qs ? `?${qs}` : ""}`);

  // 2. Validate current session and user status
  const { user, error } = await requireActiveUser();

  // If unauthenticated, expired, or revoked, cleanly flush dead cookie and redirect to login
  if (error || !user) {
    try {
      const cookieStore = await cookies();
      cookieStore.set(SESSION_COOKIE_NAME, "", {
        path: "/",
        maxAge: 0,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
      });
    } catch {
      // Ignore in non-cookie context
    }

    const reasonCode = error === "SESSION_REVOKED" ? "session_revoked" : "session_expired";
    redirect(`/login?returnUrl=${returnUrl}&reason=${reasonCode}&reauth=1`);
  }

  // 3. Enforce MFA Assurance: If account has MFA configured or is under mandatory enforcement,
  // ensure the browser session has completed Two-Factor Authentication
  const { getSession } = await import("@/lib/auth-server");
  const { getUserMfaPolicy } = await import("@/lib/mfa-policy");
  const session = await getSession();
  const policy = getUserMfaPolicy(user);

  if (policy.status === "ENFORCED" || (policy.mfaConfigured && !session?.mfaVerified)) {
    redirect(`/login?returnUrl=${returnUrl}&reason=mfa_required&reauth=1`);
  }

  // Check staff eligibility server-side
  const eligibility = await checkStaffEligibility(user.id);

  if (!eligibility.eligible || !eligibility.user) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-zinc-900/60 border border-rose-900/50 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-rose-950/60 border border-rose-800/60 flex items-center justify-center mx-auto text-rose-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-zinc-100">Staff Authorization Required</h1>
            <p className="text-xs text-zinc-400">
              Only authorized Edclipse staff accounts (Founders, Administrators, Support Agents, Moderators) are permitted to connect the Desktop Control Center.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-left text-xs font-mono space-y-1">
            <div className="text-zinc-500">Authenticated Account:</div>
            <div className="text-zinc-200 font-semibold">{user.email || user.id}</div>
            <div className="text-amber-400">Role: {user.role} (Ineligible for Desktop Staff Console)</div>
          </div>
          <div className="pt-2">
            <a
              href="/"
              className="inline-block w-full py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 transition-colors"
            >
              Return to Student Dashboard
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <DesktopAuthorizeClient
      user={{
        id: eligibility.user.id,
        name: eligibility.user.name || "Staff Member",
        email: eligibility.user.email,
        role: eligibility.user.role,
      }}
      params={{
        code_challenge: params.code_challenge || "",
        state: params.state || "",
        redirect_uri: params.redirect_uri || "",
        client_device_id: params.client_device_id || "",
        device_label: params.device_label || "Windows Workstation",
      }}
    />
  );
}
