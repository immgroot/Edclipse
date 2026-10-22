"use client";

import React from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { ShieldCheck, Lock, Database, Eye, Server, UserCheck } from "lucide-react";

export default function PrivacyPolicyPage() {
  const { settings } = useSiteSettings();
  const contactEmail = settings.contactEmail || settings.supportEmail || "support@edclipse.com";

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        {/* Header */}
        <div className="space-y-3 border-b border-stone-200 dark:border-[#272732] pb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-950/60 border border-violet-800/40 text-violet-300 text-xs font-mono">
            <Lock className="w-3.5 h-3.5" />
            <span>Data Protection &amp; Privacy</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-zinc-100 tracking-tight">
            Privacy Policy
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400">
            Last Updated: January 2026 • Transparency in Data Collection, Security &amp; Streaming
          </p>
        </div>

        {/* Content Body */}
        <div className="space-y-8 text-xs sm:text-sm text-stone-700 dark:text-zinc-300 leading-relaxed bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 shadow-sm">
          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">01.</span>
              <span>Overview &amp; Commitment</span>
            </h2>
            <p>
              At <strong>Edclipse</strong>, we respect your privacy and are committed to safeguarding your personal data. This Privacy Policy details how we collect, store, process, and protect your information when you register an account, enroll in courses, interact with video streams, or communicate with our support desk.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">02.</span>
              <span>Information We Collect</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 space-y-2 text-stone-800 dark:text-zinc-200">
                <div className="flex items-center gap-2 text-stone-900 dark:text-zinc-100 font-semibold text-xs">
                  <UserCheck className="w-4 h-4 text-violet-400" />
                  <span>Account &amp; Profile Data</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Full name, verified email address, bcrypt-hashed passwords, role assignments, and manual account approval statuses.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 space-y-2 text-stone-800 dark:text-zinc-200">
                <div className="flex items-center gap-2 text-stone-900 dark:text-zinc-100 font-semibold text-xs">
                  <Database className="w-4 h-4 text-emerald-400" />
                  <span>Learning &amp; Progress Records</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Lecture completion timestamps, exact playback position for video resumption, personal lecture notes, and bookmarks.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 space-y-2 text-stone-800 dark:text-zinc-200">
                <div className="flex items-center gap-2 text-stone-900 dark:text-zinc-100 font-semibold text-xs">
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>Security &amp; Device Sessions</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Client IP addresses, browser user-agent signatures, active session revocation tokens, and multi-factor authentication (MFA) settings.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 space-y-2 text-stone-800 dark:text-zinc-200">
                <div className="flex items-center gap-2 text-stone-900 dark:text-zinc-100 font-semibold text-xs">
                  <Server className="w-4 h-4 text-indigo-400" />
                  <span>Financial &amp; Wallet Ledgers</span>
                </div>
                <p className="text-xs text-stone-600 dark:text-zinc-400">
                  Internal wallet balance ledgers, top-up request proofs, course purchase histories, and subscription status durations.
                </p>
              </div>
            </div>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">03.</span>
              <span>How We Process Your Information</span>
            </h2>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-stone-700 dark:text-zinc-300">
              <li>
                <strong>Access Control:</strong> Verifying enrollment entitlements and providing private, encrypted course access.
              </li>
              <li>
                <strong>Video Security &amp; Watermarking:</strong> Embedding your registered username dynamically onto secure video streams for anti-piracy deterrence.
              </li>
              <li>
                <strong>Session Protection:</strong> Monitoring session concurrency, detecting suspicious login anomalies, and enforcing trusted device MFA.
              </li>
              <li>
                <strong>Customer Support:</strong> Managing student ticket conversations, resolving technical playback issues, and verifying manual payments.
              </li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">04.</span>
              <span>Third-Party Sub-Processors</span>
            </h2>
            <p>
              Edclipse utilizes specialized infrastructure providers to deliver high-performance streaming and secure data persistence:
            </p>
            <ul className="list-disc list-inside space-y-1 pl-2 text-stone-700 dark:text-zinc-300">
              <li><strong>Bunny Stream:</strong> Cloud-transcoded global video delivery and private streaming tokens.</li>
              <li><strong>Neon Database:</strong> Serverless PostgreSQL storage with encryption at rest and in transit.</li>
              <li><strong>Resend:</strong> Secure transactional email dispatch for verification codes and security alerts.</li>
              <li><strong>Cloudflare:</strong> Edge network protection, DDoS mitigation, and TLS 1.3 encryption.</li>
            </ul>
            <p className="pt-1">
              We do NOT sell, rent, or monetize your personal data with third-party advertisers or data brokers under any circumstances.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">05.</span>
              <span>Data Retention &amp; Student Rights</span>
            </h2>
            <p>
              We retain account and progress records as long as your account remains active. You may request data export or complete account deletion by contacting our administrative desk. Upon verified deletion, personal identifiers are removed from our operational database, subject to legally required financial audit retention.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">06.</span>
              <span>Contact Privacy Officer</span>
            </h2>
            <p>
              If you have any questions or data requests regarding this Privacy Policy, please reach out to our team at{" "}
              <a href={`mailto:${contactEmail}`} className="text-violet-400 hover:text-violet-300 underline font-mono">
                {contactEmail}
              </a>.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
