"use client";

import React from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { Shield, FileText, Lock, AlertTriangle, CheckCircle2 } from "lucide-react";

export default function TermsOfServicePage() {
  const { settings } = useSiteSettings();
  const contactEmail = settings.contactEmail || settings.supportEmail || "support@edclipse.com";

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        {/* Header */}
        <div className="space-y-3 border-b border-stone-200 dark:border-[#272732] pb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-950/60 border border-violet-800/40 text-violet-300 text-xs font-mono">
            <FileText className="w-3.5 h-3.5" />
            <span>Legal Documentation</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-zinc-100 tracking-tight">
            Terms of Service
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400">
            Last Updated: January 2026 • Effective Immediately for All Registered Students
          </p>
        </div>

        {/* Content Body */}
        <div className="space-y-8 text-xs sm:text-sm text-stone-700 dark:text-zinc-300 leading-relaxed bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 shadow-sm">
          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">01.</span>
              <span>Acceptance &amp; Private Platform Nature</span>
            </h2>
            <p>
              By accessing, registering for, or using the <strong>Edclipse</strong> platform (&quot;Service&quot;, &quot;Platform&quot;, &quot;we&quot;, &quot;us&quot;, or &quot;our&quot;), you acknowledge that you have read, understood, and agree to be bound by these Terms of Service. Edclipse operates as a private, gated learning management system. Access is granted at our sole discretion and is contingent upon administrator review and approval.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">02.</span>
              <span>Account Registration, Approval &amp; Security</span>
            </h2>
            <p>
              To access course content, students must register with a valid email address and undergo verification. Accounts are initially created in a <code className="bg-stone-100 dark:bg-zinc-900 px-1.5 py-0.5 rounded text-violet-700 dark:text-violet-300 font-mono text-xs">PENDING</code> status and must be formally approved by an administrator before access to courses is enabled.
            </p>
            <p>
              You are strictly responsible for maintaining the confidentiality of your account credentials, sessions, and multi-factor authentication (MFA) tokens. You agree not to share, sell, transfer, or allow any third party to use your login credentials. Concurrent or suspicious sessions may trigger automated revocation or review.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">03.</span>
              <span>Forensic Watermarking &amp; Anti-Piracy Protection</span>
            </h2>
            <div className="p-4 rounded-xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800/40 space-y-2 text-stone-800 dark:text-zinc-200">
              <div className="flex items-center gap-2 text-violet-800 dark:text-violet-300 font-semibold text-xs sm:text-sm">
                <Shield className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span>Dynamic Identity Watermarking Notice</span>
              </div>
              <p className="text-xs text-stone-700 dark:text-zinc-300 leading-relaxed">
                All video streams on Edclipse feature dynamic, cryptographically verifiable watermarks displaying your registered username (e.g., <code className="bg-stone-100 dark:bg-zinc-900 px-1 rounded text-violet-700 dark:text-violet-300 font-mono text-xs">EDCLIPSE@username</code>). Any attempt to capture, screen-record, rip, re-encode, or distribute Edclipse course content is strictly prohibited and constitutes an immediate violation of civil and criminal copyright laws.
              </p>
            </div>
            <p>
              In the event that watermarked media linked to your account is identified outside the platform, your access will be permanently terminated without notice or refund, and you may be subject to legal liability.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">04.</span>
              <span>Memberships, Free Tier Allowances &amp; Wallets</span>
            </h2>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-stone-700 dark:text-zinc-300">
              <li>
                <strong>Free Tier &amp; One-Time Trial:</strong> Registered students may receive a one-time course trial and designated monthly free course slots at platform discretion.
              </li>
              <li>
                <strong>Subscriptions &amp; Time Passes:</strong> Active memberships grant access to designated course tiers for the duration of the purchased billing cycle or day pass.
              </li>
              <li>
                <strong>Wallet Top-Ups &amp; Non-Refundability:</strong> Funds credited to your Edclipse internal wallet are digital store credits for purchasing course enrollments and memberships. Wallet credits have no cash redemption value and are non-refundable once approved.
              </li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">05.</span>
              <span>Prohibited Activities</span>
            </h2>
            <p>You agree NOT to engage in any of the following activities:</p>
            <ul className="list-disc list-inside space-y-1 pl-2 text-stone-700 dark:text-zinc-300">
              <li>Circumventing video player security masks, reverse proxies, or tokenized embed URLs.</li>
              <li>Automated scraping, crawling, or downloading lecture media or attachments.</li>
              <li>Attempting to bypass administrator role invariants or authorization checks.</li>
              <li>Submitting fraudulent payment receipts or manipulating referral reward ledgers.</li>
              <li>Harassing support agents or fellow students in support desk channels or Discord.</li>
            </ul>
          </section>

          {/* Section 6 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">06.</span>
              <span>Account Termination &amp; Suspension</span>
            </h2>
            <p>
              We reserve the right to suspend or terminate your account, revoke course entitlements, or deny access to the Service at any time, with or without notice, for conduct that violates these Terms or harms the platform, instructors, or community.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">07.</span>
              <span>Questions &amp; Contact</span>
            </h2>
            <p>
              For any questions regarding these Terms of Service, please contact our administrative team at{" "}
              <a href={`mailto:${contactEmail}`} className="text-violet-400 hover:text-violet-300 underline font-mono">
                {contactEmail}
              </a>{" "}
              or via our{" "}
              <Link href="/contact" className="text-violet-400 hover:text-violet-300 underline">
                Contact Page
              </Link>.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
