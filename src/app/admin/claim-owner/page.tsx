"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  KeyRound,
  Mail,
  Lock,
  QrCode,
  CheckCircle2,
  Copy,
  Download,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { LockedPageShell } from "@/components/admin/LockedControl";

export default function ClaimOwnerPage() {
  const router = useRouter();
  const { hasCapability } = useAdminPermissions();

  const [loading, setLoading] = useState(true);
  const [alreadyClaimed, setAlreadyClaimed] = useState(false);
  const [claimedAt, setClaimedAt] = useState<string | null>(null);

  // Wizard state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form values
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mfaSecret, setMfaSecret] = useState("");
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");

  // Recovery codes
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedCodes, setCopiedCodes] = useState(false);

  useEffect(() => {
    fetch("/api/admin/owner-claim/status")
      .then((res) => res.json())
      .then((data) => {
        if (data.claimed) {
          setAlreadyClaimed(true);
          setClaimedAt(data.claimedAt);
        } else if (data.pendingEmail) {
          setEmail(data.pendingEmail);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  // Step 1: Start claim (send 6-digit email code)
  const handleStartClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (alreadyClaimed && !hasCapability("security.founder.transfer.verify_mfa")) {
      setError("Unauthorized to verify transfer MFA challenge.");
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/owner-claim/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to start claim");
      }

      setSuccessMsg(data.message || "Verification code dispatched to your email.");

      // Now fetch MFA QR code
      const mfaRes = await fetch("/api/admin/owner-claim/mfa-init", {
        method: "POST",
      });
      const mfaData = await mfaRes.json();
      if (mfaRes.ok) {
        setMfaSecret(mfaData.secret);
        setQrSvg(mfaData.qrSvg);
        setQrDataUrl(mfaData.qrDataUrl);
      }

      setStep(2);
    } catch (err: any) {
      setError(err.message || "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  // Step 2: Complete claim
  const handleCompleteClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (alreadyClaimed && !hasCapability("security.founder.transfer.complete")) {
      setError("Unauthorized to complete ownership transfer.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!totpCode || totpCode.trim().length !== 6) {
      setError("Please enter the 6-digit code from your authenticator app.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/owner-claim/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          verificationCode: code,
          newPassword: password,
          mfaSecret,
          totpCode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to complete owner claim");
      }

      setRecoveryCodes(data.plainRecoveryCodes || []);
      setStep(3);
    } catch (err: any) {
      setError(err.message || "An error occurred.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyAllCodes = () => {
    navigator.clipboard.writeText(recoveryCodes.join("\n"));
    setCopiedCodes(true);
    setTimeout(() => setCopiedCodes(false), 2500);
  };

  const downloadCodes = () => {
    const element = document.createElement("a");
    const file = new Blob(
      [
        `EDCLIPSE PLATFORM SUPER ADMIN RECOVERY CODES\nGenerated: ${new Date().toISOString()}\nAccount: ${email}\n\nKEEP THESE CODES SECURE. EACH CODE CAN BE USED ONCE IF YOU LOSE ACCESS TO YOUR AUTHENTICATOR APP.\n\n` +
          recoveryCodes.map((c, i) => `${i + 1}. ${c}`).join("\n"),
      ],
      { type: "text/plain" }
    );
    element.href = URL.createObjectURL(file);
    element.download = `edclipse-superadmin-recovery-codes-${Date.now()}.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  if (loading) {
    return (
      <div className="min-h-screen dark:bg-[#181824] bg-stone-50 flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-stone-500 dark:text-stone-400">
          <RefreshCw className="w-5 h-5 animate-spin text-purple-400" />
          <span>Verifying platform owner status...</span>
        </div>
      </div>
    );
  }

  if (alreadyClaimed && !hasCapability("security.founder.enter")) {
    return (
      <LockedPageShell
        title="Advanced Security & Founder Invariants"
        section="Audit & Security"
        requiredCapability="security.founder.enter"
      />
    );
  }

  if (alreadyClaimed) {
    return (
      <div className="min-h-screen dark:bg-[#181824] bg-stone-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 sm:p-8 text-center shadow-2xl backdrop-blur-xl">
          <div className="w-14 h-14 bg-emerald-950/60 border border-emerald-500/30 rounded-2xl flex items-center justify-center mx-auto mb-4 text-emerald-400">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-white mb-2">Platform Owner Established</h1>
          <p className="text-sm text-stone-500 dark:text-stone-400 mb-6">
            The single Super Admin account has already been claimed and initialized.
            {claimedAt && hasCapability("security.founder.status.view") && (
              <span className="block mt-2 text-xs text-stone-400 dark:text-stone-500">
                Claimed on: {new Date(claimedAt).toLocaleDateString()}
              </span>
            )}
          </p>
          <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-4 text-left mb-6 text-xs text-stone-500 dark:text-stone-400 space-y-1.5">
            <div className="text-stone-700 dark:text-stone-300 font-semibold mb-1">Security Enforcement Active:</div>
            <div>• Database partial unique index active (Exactly one SUPER_ADMIN).</div>
            <div>• Legacy admin passcodes permanently retired.</div>
            <div>• Time-based MFA & single-use recovery codes active.</div>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center justify-center w-full py-3 px-4 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-xl text-sm transition-colors shadow-lg shadow-purple-900/30"
          >
            Return to Admin Console
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen dark:bg-[#181824] bg-stone-50 flex items-center justify-center p-4">
      <div className="w-full max-w-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-purple-950/60 border border-purple-500/30 rounded-xl flex items-center justify-center text-purple-400 flex-shrink-0">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Super Admin Owner Claim</h1>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              One-time root ownership setup for the Edclipse platform
            </p>
          </div>
        </div>

        {/* Step indicator */}
        <div className="flex items-center justify-between mb-8 px-2">
          <div className="flex items-center gap-2">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                step >= 1
                  ? "bg-purple-600 text-white"
                  : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
              }`}
            >
              1
            </div>
            <span className="text-xs text-stone-700 dark:text-stone-300 font-medium">Verify Email</span>
          </div>
          <div className="flex-1 h-0.5 mx-3 dark:bg-[#181824] bg-stone-100">
            <div
              className={`h-full bg-purple-600 transition-all ${
                step === 1 ? "w-0" : step === 2 ? "w-1/2" : "w-full"
              }`}
            />
          </div>
          <div className="flex items-center gap-2">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                step >= 2
                  ? "bg-purple-600 text-white"
                  : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
              }`}
            >
              2
            </div>
            <span className="text-xs text-stone-700 dark:text-stone-300 font-medium">Password & MFA</span>
          </div>
          <div className="flex-1 h-0.5 mx-3 dark:bg-[#181824] bg-stone-100">
            <div
              className={`h-full bg-purple-600 transition-all ${
                step === 3 ? "w-full" : "w-0"
              }`}
            />
          </div>
          <div className="flex items-center gap-2">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                step === 3
                  ? "bg-purple-600 text-white"
                  : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
              }`}
            >
              3
            </div>
            <span className="text-xs text-stone-700 dark:text-stone-300 font-medium">Recovery Codes</span>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-950/40 border border-red-800/50 flex items-start gap-3 text-red-300 text-xs">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-6 p-4 rounded-xl bg-purple-950/40 border border-purple-800/50 flex items-start gap-3 text-purple-200 text-xs">
            <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-purple-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* STEP 1: Email Form */}
        {step === 1 && (
          <form onSubmit={handleStartClaim} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                Super Admin Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-400 dark:text-stone-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourdomain.com"
                  className="w-full pl-10 pr-4 py-2.5 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                />
              </div>
              <p className="mt-2 text-xs text-stone-400 dark:text-stone-500">
                A 6-digit confirmation code will be dispatched to this address to verify mailbox ownership.
              </p>
            </div>

            <div className="dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl p-4 text-xs text-stone-500 dark:text-stone-400 space-y-2">
              <div className="font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
                One-Time Owner Initialization Guarantee
              </div>
              <p>
                This action binds root authority to your individual credentials. Once completed,
                all legacy bootstrap passcodes are permanently disabled.
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-purple-900/30"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Sending Verification Code...</span>
                </>
              ) : (
                <>
                  <span>Send Verification Code</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* STEP 2: Password, MFA & Email Code */}
        {step === 2 && (
          <form onSubmit={handleCompleteClaim} className="space-y-5">
            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                Email Verification Code (6 digits)
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                className="w-full px-4 py-2.5 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-center font-mono text-lg tracking-widest focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-700"
              />
              <p className="mt-1.5 text-xs text-stone-400 dark:text-stone-500">
                Sent to <span className="text-stone-700 dark:text-stone-300">{email}</span>
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                  New Strong Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-400 dark:text-stone-500" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-400 dark:text-stone-500" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-900 dark:text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                  />
                </div>
              </div>
            </div>

            {/* TOTP Setup */}
            <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                <QrCode className="w-4 h-4 text-purple-400" />
                Scan Authenticator QR Code
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
                {qrDataUrl ? (
                  <div className="p-2 bg-white rounded-lg flex-shrink-0">
                    <img
                      src={qrDataUrl}
                      alt="Super Admin MFA QR Code"
                      className="w-32 h-32"
                    />
                  </div>
                ) : (
                  <div className="w-32 h-32 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg flex items-center justify-center text-xs text-stone-400 dark:text-stone-500">
                    Loading QR...
                  </div>
                )}

                <div className="space-y-2 text-xs text-stone-500 dark:text-stone-400 flex-1">
                  <p>
                    Scan with Google Authenticator, 1Password, or Authy.
                  </p>
                  <div>
                    <div className="text-[10px] text-stone-400 dark:text-stone-500 uppercase tracking-wider mb-1">
                      Manual Secret Key:
                    </div>
                    <code className="text-xs dark:bg-[#12121a] bg-stone-50 px-2 py-1 rounded text-purple-300 font-mono select-all break-all">
                      {mfaSecret}
                    </code>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                  Enter 6-Digit Authenticator Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000"
                  className="w-full px-4 py-2.5 dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl text-white text-center font-mono text-lg tracking-widest focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="py-3 px-4 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 font-medium rounded-xl text-sm transition-colors"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-3 px-4 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-purple-900/30"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Finalizing Root Ownership...</span>
                  </>
                ) : (
                  <>
                    <span>Complete Super Admin Claim</span>
                    <ShieldCheck className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: Recovery Codes */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="text-center">
              <div className="w-12 h-12 bg-emerald-950/60 border border-emerald-500/30 rounded-2xl flex items-center justify-center mx-auto mb-3 text-emerald-400">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-white">Super Admin Established!</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto mt-1">
                Your owner identity has been locked in. Save these 10 one-time recovery codes
                in a password manager or safe vault.
              </p>
            </div>

            <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-4">
              <div className="grid grid-cols-2 gap-2 text-center font-mono text-xs text-purple-300">
                {recoveryCodes.map((c, i) => (
                  <div
                    key={i}
                    className="p-2 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-lg select-all"
                  >
                    {c}
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                onClick={copyAllCodes}
                className="w-full sm:w-1/2 py-2.5 px-4 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                <Copy className="w-4 h-4" />
                <span>{copiedCodes ? "Codes Copied!" : "Copy All Codes"}</span>
              </button>
              <button
                type="button"
                onClick={downloadCodes}
                className="w-full sm:w-1/2 py-2.5 px-4 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download as .TXT</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => router.push("/admin")}
              className="w-full py-3 px-4 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2 shadow-lg shadow-purple-900/30"
            >
              <span>Proceed to Platform Admin</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
