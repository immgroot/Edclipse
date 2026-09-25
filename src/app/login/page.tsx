"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Lock, Mail, Layers, ArrowRight, UserPlus, AlertCircle } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isPendingApproval, setIsPendingApproval] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!email.trim() && !password.trim()) || isLoading) return;

    setIsLoading(true);
    setErrorMessage("");
    setIsPendingApproval(false);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password: password,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.status === "PENDING" || data.error?.toLowerCase().includes("pending")) {
          setIsPendingApproval(true);
          setErrorMessage(data.error || "Your account is pending administrator approval.");
        } else {
          setErrorMessage(data.error || "Invalid email or password.");
        }
        setIsLoading(false);
        return;
      }

      // Successful login -> Redirect to role target
      router.push(data.redirectTo || "/");
      router.refresh();
    } catch {
      setErrorMessage("Unable to connect to server. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 bg-[#09090b] relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-violet-600/5 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-sm flex flex-col items-center relative z-10 animate-fade-in">
        {/* Brand Logo & Title */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-500 flex items-center justify-center text-white shadow-xl shadow-violet-500/20 mb-4">
            <Layers className="w-6 h-6" />
          </div>

          <h1 className="text-xl font-bold tracking-wider text-zinc-100 uppercase mb-1">
            VAULT LEARN
          </h1>

          <p className="text-sm font-medium text-violet-400 mb-2">
            Private Learning Space
          </p>

          <p className="text-xs text-zinc-400 max-w-[280px] leading-relaxed">
            Sign in with your approved account to access your courses and continue learning.
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="w-full space-y-3.5">
          {/* Email input */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
              <Mail className="w-4 h-4" />
            </div>

            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage("");
              }}
              placeholder="Email address"
              autoFocus
              required
              disabled={isLoading}
              className={`w-full bg-zinc-900/90 border rounded-xl pl-10 pr-4 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all ${
                errorMessage
                  ? "border-rose-500/60 focus:border-rose-500"
                  : "border-zinc-800 focus:border-violet-500/80 focus:ring-1 focus:ring-violet-500/40"
              }`}
            />
          </div>

          {/* Password input */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
              <Lock className="w-4 h-4" />
            </div>

            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMessage) setErrorMessage("");
              }}
              placeholder="Password"
              required
              disabled={isLoading}
              className={`w-full bg-zinc-900/90 border rounded-xl pl-10 pr-10 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all ${
                errorMessage
                  ? "border-rose-500/60 focus:border-rose-500"
                  : "border-zinc-800 focus:border-violet-500/80 focus:ring-1 focus:ring-violet-500/40"
              }`}
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-500 hover:text-zinc-300 transition-colors"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Clean Error Message */}
          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2 animate-slide-down">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span>{errorMessage}</span>
                {isPendingApproval && (
                  <div className="mt-1.5">
                    <Link
                      href="/pending-approval"
                      className="text-violet-400 hover:text-violet-300 underline font-medium"
                    >
                      View pending approval details &rarr;
                    </Link>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Continue Button */}
          <button
            type="submit"
            disabled={!email.trim() || !password || isLoading}
            className="w-full py-3 px-4 bg-violet-600 hover:bg-violet-500 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            {isLoading ? (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Register / Request Account Link */}
        <div className="mt-6 text-center w-full">
          <p className="text-xs text-zinc-400">
            Don&apos;t have an account?{" "}
            <Link
              href="/register"
              className="text-violet-400 hover:text-violet-300 font-medium inline-flex items-center gap-1 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Request Access</span>
            </Link>
          </p>
        </div>

        {/* Minimal Footer */}
        <div className="mt-12 text-center">
          <p className="text-[11px] font-mono tracking-widest uppercase text-zinc-600">
            Private • Secure • Personal
          </p>
        </div>
      </div>
    </main>
  );
}
