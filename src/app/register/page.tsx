"use client";

import React, { useState, Suspense, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { EdclipseLogo } from "@/components/brand/EdclipseLogo";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  ShieldCheck,
  Gift,
  Check,
} from "lucide-react";

function getPasswordStrength(password: string): {
  score: number;
  label: string;
  colorClass: string;
} {
  if (!password) return { score: 0, label: "", colorClass: "text-zinc-500" };
  let score = 0;
  if (password.length >= 8) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score++;

  if (score <= 1) return { score: 1, label: "Weak", colorClass: "text-rose-500" };
  if (score === 2) return { score: 2, label: "Fair", colorClass: "text-amber-500" };
  if (score === 3) return { score: 3, label: "Good", colorClass: "text-emerald-500" };
  return {
    score: 4,
    label: "Sovereign Grade",
    colorClass: "text-emerald-600 dark:text-emerald-400 font-semibold",
  };
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialRef = (searchParams.get("ref") || "").trim().toUpperCase();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [referralCode, setReferralCode] = useState(initialRef);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const pwdStrength = useMemo(() => getPasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    if (!name.trim()) {
      setErrorMessage("Please enter your name.");
      return;
    }

    if (!email.trim() || !email.includes("@")) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    if (!termsAgreed) {
      setErrorMessage("Please agree to the Terms of Service and Honor Code to proceed.");
      return;
    }

    setIsLoading(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          confirmPassword,
          referralCode: referralCode.trim().toUpperCase() || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMessage(data.error || "Failed to submit registration.");
        setIsLoading(false);
        return;
      }

      // Registration successful -> Account created in UNVERIFIED status -> redirect to account-status
      router.push("/account-status");
    } catch {
      setErrorMessage("Unable to connect to server. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 relative overflow-hidden transition-colors">
      {/* Background ambient lighting */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[550px] h-[550px] bg-violet-600/10 dark:bg-violet-600/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md flex flex-col items-center relative z-10 animate-fade-in space-y-6">
        {/* Brand Logo & Title */}
        <div className="flex flex-col items-center text-center space-y-2">
          <EdclipseLogo size="lg" showTagline />
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-white pt-1">
            Create your Edclipse Account
          </h1>
          <p className="text-xs text-stone-600 dark:text-zinc-400 max-w-sm leading-relaxed">
            Request personal student access. Accounts require email verification followed by administrator review.
          </p>
        </div>

        {/* Informational Security Notice */}
        <div className="w-full p-3.5 rounded-2xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/40 text-xs text-violet-800 dark:text-violet-300 flex items-start gap-3 shadow-xs">
          <ShieldCheck className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">
            Private Cohort: After registering, verify your email address to submit your application for administrative admissions review.
          </span>
        </div>

        {/* Registration Card */}
        <div className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 shadow-xl dark:shadow-2xl space-y-5">
          {/* Invite / Referral Code Notice (if present) */}
          {referralCode ? (
            <div className="p-3 rounded-xl bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/60 flex items-start gap-2.5">
              <Gift className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold text-violet-900 dark:text-violet-300">
                  Referral Code Attached:{" "}
                  <span className="font-mono bg-violet-100 dark:bg-violet-900/60 px-1.5 py-0.5 rounded text-violet-700 dark:text-violet-200">
                    {referralCode}
                  </span>
                </p>
                <p className="text-violet-700 dark:text-violet-400 text-[11px] mt-0.5">
                  Your registration will be linked to your referrer upon account verification.
                </p>
              </div>
            </div>
          ) : null}

          {/* Registration Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Full Name */}
            <div>
              <label
                htmlFor="register-name"
                className="block text-xs font-semibold text-stone-700 dark:text-zinc-300 mb-1.5"
              >
                Full Name
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400 dark:text-zinc-500">
                  <User className="w-4 h-4" />
                </div>
                <input
                  id="register-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  placeholder="e.g. Tariq Khan"
                  autoFocus
                  required
                  disabled={isLoading}
                  className="w-full bg-stone-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] focus:border-violet-500 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-4 py-2.5 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 transition-all"
                />
              </div>
            </div>

            {/* Email Address */}
            <div>
              <label
                htmlFor="register-email"
                className="block text-xs font-semibold text-stone-700 dark:text-zinc-300 mb-1.5"
              >
                Student Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400 dark:text-zinc-500">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  placeholder="student@university.edu or name@email.com"
                  required
                  disabled={isLoading}
                  className="w-full bg-stone-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] focus:border-violet-500 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-4 py-2.5 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 transition-all"
                />
              </div>
            </div>

            {/* Password with Dynamic Strength Meter */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="register-password"
                  className="block text-xs font-semibold text-stone-700 dark:text-zinc-300"
                >
                  Password
                </label>
                {password && (
                  <span className={`text-[11px] font-mono ${pwdStrength.colorClass}`}>
                    {pwdStrength.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400 dark:text-zinc-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="register-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  placeholder="Password (min 8 characters)"
                  required
                  disabled={isLoading}
                  className="w-full bg-stone-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] focus:border-violet-500 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-10 py-2.5 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* 4-Stage Strength Bar */}
              {password && (
                <div className="grid grid-cols-4 gap-1.5 mt-2">
                  <div
                    className={`h-1.5 rounded-full transition-all ${
                      pwdStrength.score >= 1
                        ? pwdStrength.score === 1
                          ? "bg-rose-500"
                          : pwdStrength.score === 2
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                        : "bg-stone-200 dark:bg-zinc-800"
                    }`}
                  />
                  <div
                    className={`h-1.5 rounded-full transition-all ${
                      pwdStrength.score >= 2
                        ? pwdStrength.score === 2
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                        : "bg-stone-200 dark:bg-zinc-800"
                    }`}
                  />
                  <div
                    className={`h-1.5 rounded-full transition-all ${
                      pwdStrength.score >= 3
                        ? "bg-emerald-500"
                        : "bg-stone-200 dark:bg-zinc-800"
                    }`}
                  />
                  <div
                    className={`h-1.5 rounded-full transition-all ${
                      pwdStrength.score >= 4
                        ? "bg-emerald-500"
                        : "bg-stone-200 dark:bg-zinc-800"
                    }`}
                  />
                </div>
              )}
              <p className="text-[11px] text-stone-500 dark:text-zinc-500 mt-1.5">
                Minimum 8 characters. Numbers, mixed case, and symbols increase strength.
              </p>
            </div>

            {/* Confirm Password */}
            <div>
              <label
                htmlFor="register-confirm-password"
                className="block text-xs font-semibold text-stone-700 dark:text-zinc-300 mb-1.5"
              >
                Confirm Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-stone-400 dark:text-zinc-500">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  id="register-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (errorMessage) setErrorMessage("");
                  }}
                  placeholder="Confirm password"
                  required
                  disabled={isLoading}
                  className="w-full bg-stone-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] focus:border-violet-500 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-10 py-2.5 text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-stone-400 hover:text-stone-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors cursor-pointer"
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Referral Code (Optional) */}
            <div>
              <label
                htmlFor="register-referral"
                className="block text-xs font-semibold text-stone-700 dark:text-zinc-300 mb-1.5"
              >
                Referral Code (Optional)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-violet-500">
                  <Gift className="w-4 h-4" />
                </div>
                <input
                  id="register-referral"
                  name="referralCode"
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="e.g. ED-LAUNCH26"
                  disabled={isLoading}
                  className="w-full bg-stone-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] focus:border-violet-500 focus:ring-1 focus:ring-violet-500/40 rounded-xl pl-10 pr-4 py-2.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 uppercase font-mono tracking-wider transition-all"
                />
              </div>
            </div>

            {/* Terms Agreement Checkbox */}
            <div className="flex items-start gap-2.5 pt-1">
              <input
                id="register-terms"
                type="checkbox"
                checked={termsAgreed}
                onChange={(e) => setTermsAgreed(e.target.checked)}
                required
                className="mt-0.5 rounded border-stone-300 dark:border-zinc-700 text-violet-600 focus:ring-violet-500 cursor-pointer"
              />
              <label
                htmlFor="register-terms"
                className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed cursor-pointer"
              >
                I agree to the{" "}
                <Link
                  href="/terms"
                  className="text-violet-600 dark:text-violet-400 hover:underline font-medium"
                >
                  Terms of Service
                </Link>
                ,{" "}
                <span className="text-stone-700 dark:text-zinc-300 font-medium">
                  Single-Device Access Policy
                </span>
                , and{" "}
                <span className="text-stone-700 dark:text-zinc-300 font-medium">Honor Code</span>.
              </label>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2 animate-slide-down">
                <AlertCircle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={
                !name.trim() ||
                !email.trim() ||
                !password ||
                !confirmPassword ||
                !termsAgreed ||
                isLoading
              }
              className="btn-specular w-full py-3 px-4 bg-violet-600 hover:bg-violet-700 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              {isLoading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Submit Access Request</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Back to Login Link */}
          <div className="pt-2 text-center w-full border-t border-stone-100 dark:border-[#1f1f2e]">
            <Link
              href="/login"
              className="text-xs text-stone-600 dark:text-zinc-400 hover:text-violet-600 dark:hover:text-zinc-200 inline-flex items-center gap-1.5 transition-colors font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Already have an account? Sign in</span>
            </Link>
          </div>
        </div>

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

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen flex items-center justify-center p-4 bg-stone-50 dark:bg-[#09090d] text-zinc-400">
          <div className="w-6 h-6 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
        </main>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}
