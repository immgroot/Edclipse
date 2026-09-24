"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Layers, ArrowRight } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim() || isLoading) return;

    setIsLoading(true);
    setErrorMessage("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMessage(data.error || "Incorrect passcode.");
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

          <p className="text-xs text-zinc-400 max-w-[260px] leading-relaxed">
            Access your courses and continue where you left off.
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="w-full space-y-4">
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
              <Lock className="w-4 h-4" />
            </div>

            <input
              type={showPasscode ? "text" : "password"}
              value={passcode}
              onChange={(e) => {
                setPasscode(e.target.value);
                if (errorMessage) setErrorMessage("");
              }}
              placeholder="Enter your passcode"
              autoFocus
              disabled={isLoading}
              className={`w-full bg-zinc-900/90 border rounded-xl pl-10 pr-10 py-3 text-sm text-zinc-100 placeholder:text-zinc-500 transition-all ${
                errorMessage
                  ? "border-rose-500/60 focus:border-rose-500"
                  : "border-zinc-800 focus:border-violet-500/80 focus:ring-1 focus:ring-violet-500/40"
              }`}
            />

            <button
              type="button"
              onClick={() => setShowPasscode(!showPasscode)}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-500 hover:text-zinc-300 transition-colors"
              aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
            >
              {showPasscode ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Clean Error Message */}
          {errorMessage && (
            <div className="text-center text-xs text-rose-400 font-medium py-1 animate-slide-down">
              {errorMessage}
            </div>
          )}

          {/* Continue Button */}
          <button
            type="submit"
            disabled={!passcode.trim() || isLoading}
            className="w-full py-3 px-4 bg-violet-600 hover:bg-violet-500 active:scale-[0.99] disabled:opacity-50 text-white text-sm font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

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
