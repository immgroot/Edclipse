"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  Monitor,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  X,
  Lock,
} from "lucide-react";

interface DesktopAuthorizeClientProps {
  user: {
    id: string;
    name: string;
    email: string | null;
    role: string;
  };
  params: {
    code_challenge: string;
    state: string;
    redirect_uri: string;
    client_device_id: string;
    device_label: string;
  };
}

export const DesktopAuthorizeClient: React.FC<DesktopAuthorizeClientProps> = ({
  user,
  params,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleApprove = async () => {
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/desktop/auth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code_challenge: params.code_challenge,
          state: params.state,
          redirect_uri: params.redirect_uri,
          client_device_id: params.client_device_id,
          device_label: params.device_label,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || data.error || "Failed to authorize desktop application.");
      }

      setIsSuccess(true);
      // Automatically redirect to the loopback callback
      setTimeout(() => {
        window.location.href = data.redirect_uri;
      }, 800);
    } catch (err: any) {
      setError(err?.message || "An error occurred during authorization.");
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    window.location.href = "/admin";
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-zinc-900/50 border border-zinc-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden">
        {/* Top Glow Accent */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-violet-600 via-indigo-500 to-amber-500" />

        {/* Header */}
        <div className="flex items-center gap-3.5 pb-4 border-b border-zinc-800/80">
          <div className="w-11 h-11 rounded-xl bg-violet-950/60 border border-violet-700/50 flex items-center justify-center text-violet-400 shrink-0 shadow-lg shadow-violet-950/40">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-base font-bold text-zinc-100 flex items-center gap-2">
              <span>Authorize Edclipse Desktop</span>
              <span className="px-2 py-0.5 rounded-full bg-violet-950 border border-violet-800 text-[10px] font-mono text-violet-300">
                Staff Control Center
              </span>
            </h1>
            <p className="text-xs text-zinc-400">
              A native desktop application is requesting permission to connect to your staff account.
            </p>
          </div>
        </div>

        {/* Error Notification */}
        {error && (
          <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-800/40 text-xs text-rose-300 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} className="text-zinc-500 hover:text-zinc-300">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Success State */}
        {isSuccess ? (
          <div className="py-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-950/60 border border-emerald-700/60 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="text-sm font-bold text-zinc-100">Connection Approved</h2>
            <p className="text-xs text-zinc-400">
              Returning authorization to Edclipse Desktop... You may close this tab shortly.
            </p>
          </div>
        ) : (
          <>
            {/* Authenticated Staff Identity Card */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-2">
              <span className="text-[10px] font-mono uppercase text-zinc-500 font-semibold">
                Signing In As
              </span>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-zinc-100">{user.name}</div>
                  <div className="text-[11px] text-zinc-400 font-mono">{user.email}</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-indigo-950/60 border border-indigo-800/60 text-[11px] font-mono text-indigo-300 font-semibold">
                  {user.role}
                </span>
              </div>
            </div>

            {/* Requesting Device Card */}
            <div className="p-4 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-2">
              <span className="text-[10px] font-mono uppercase text-zinc-500 font-semibold flex items-center gap-1.5">
                <Monitor className="w-3 h-3 text-amber-400" />
                <span>Requesting Device</span>
              </span>
              <div className="space-y-1 text-xs font-mono">
                <div className="text-zinc-200 font-semibold">{params.device_label || "Windows PC"}</div>
                <div className="text-[11px] text-zinc-500">
                  Client ID: {params.client_device_id ? `${params.client_device_id.slice(0, 18)}...` : "Unknown"}
                </div>
              </div>
            </div>

            {/* Permissions / Security Guarantees */}
            <div className="space-y-2 text-xs">
              <span className="text-[10px] font-mono uppercase text-zinc-500 font-semibold">
                Authorized Capabilities & Invariants
              </span>
              <ul className="space-y-1.5 text-zinc-300">
                <li className="flex items-start gap-2">
                  <span className="text-emerald-400 mt-0.5">✓</span>
                  <span>Access management tools governed strictly by your effective RBAC 4.0 permissions.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-400 mt-0.5">✓</span>
                  <span>Short-lived 15-minute access credentials with cryptographically rotating refresh tokens.</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-emerald-400 mt-0.5">✓</span>
                  <span>Device trust can be remotely revoked at any time via web security settings.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>Passwords and master secrets are never transmitted to or stored on the desktop.</span>
                </li>
              </ul>
            </div>

            {/* Actions */}
            <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                onClick={handleApprove}
                disabled={isSubmitting}
                className="w-full sm:w-2/3 py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-violet-950/40 transition-colors"
              >
                <span>{isSubmitting ? "Approving Connection..." : "Approve Connection"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={isSubmitting}
                className="w-full sm:w-1/3 py-2.5 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-xs font-semibold transition-colors"
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
