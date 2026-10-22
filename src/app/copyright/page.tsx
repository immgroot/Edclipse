"use client";

import React from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { ShieldAlert, FileText, Lock, AlertCircle, Mail, CheckCircle } from "lucide-react";

export default function CopyrightPolicyPage() {
  const { settings } = useSiteSettings();
  const contactEmail = settings.contactEmail || settings.supportEmail || "support@edclipse.com";

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        {/* Header */}
        <div className="space-y-3 border-b border-stone-200 dark:border-[#272732] pb-8">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-950/60 border border-violet-800/40 text-violet-300 text-xs font-mono">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Intellectual Property</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-zinc-100 tracking-tight">
            Copyright &amp; DMCA Policy
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400">
            Last Updated: January 2026 • Course Material Protection &amp; Infringement Reporting
          </p>
        </div>

        {/* Content Body */}
        <div className="space-y-8 text-xs sm:text-sm text-stone-700 dark:text-zinc-300 leading-relaxed bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 sm:p-8 shadow-sm">
          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">01.</span>
              <span>Proprietary Course Content</span>
            </h2>
            <p>
              All materials hosted, published, streamed, or displayed on <strong>Edclipse</strong>—including without limitation video lectures, audio recordings, curriculum syllabi, code samples, lab diagrams, downloadable attachments, quizzes, and text explanations—are the proprietary intellectual property of Edclipse and its authorized instructors. All rights are reserved worldwide under international copyright treaties.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">02.</span>
              <span>Forensic Watermarking &amp; Traceability</span>
            </h2>
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/30 space-y-2 text-stone-800 dark:text-zinc-200">
              <div className="flex items-center gap-2 text-rose-300 font-semibold text-xs sm:text-sm">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Zero Tolerance for Content Leaks</span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Video playback sessions on Edclipse are dynamically watermarked with your registered username and account identifiers. These watermarks are forensically linked to your specific student account. Recording, screen-capturing, downloading, or re-uploading Edclipse videos to unauthorized channels (including Telegram, Discord, forums, or torrent trackers) is actively tracked and investigated.
              </p>
            </div>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">03.</span>
              <span>Prohibition of Circumvention</span>
            </h2>
            <p>
              Under Section 1201 of the Digital Millennium Copyright Act (DMCA) and equivalent international laws, it is illegal to circumvent, bypass, decrypt, deactivate, or impair technological measures implemented to control access to copyrighted works. Any student detected using automated scrapers, download plugins, proxy ripping tools, or stream extractors will face immediate account termination and potential civil litigation.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">04.</span>
              <span>Filing a DMCA Infringement Notice</span>
            </h2>
            <p>
              If you believe in good faith that any content hosted on Edclipse infringes your copyright, you or your authorized agent may submit a formal notification under the DMCA to our designated copyright agent containing the following details:
            </p>
            <ul className="list-disc list-inside space-y-1.5 pl-2 text-zinc-300">
              <li>A physical or electronic signature of a person authorized to act on behalf of the copyright owner.</li>
              <li>Identification of the copyrighted work claimed to have been infringed.</li>
              <li>Identification of the material claimed to be infringing and its specific location on the platform (e.g. course URL, lecture title).</li>
              <li>Your contact information, including your full legal name, physical address, telephone number, and email address.</li>
              <li>A statement that you have a good faith belief that the use of the material is not authorized by the copyright owner, its agent, or the law.</li>
              <li>A statement under penalty of perjury that the information in the notification is accurate and that you are authorized to act on behalf of the owner.</li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">05.</span>
              <span>Designated Copyright Agent Contact</span>
            </h2>
            <div className="p-4 rounded-xl bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 space-y-2 text-stone-800 dark:text-zinc-200">
              <p className="text-xs text-zinc-300">
                Please transmit formal DMCA notifications and copyright claims to our designated legal inbox:
              </p>
              <div className="flex items-center gap-2 text-xs font-mono text-violet-300 pt-1">
                <Mail className="w-4 h-4 text-violet-400 shrink-0" />
                <a href={`mailto:${contactEmail}`} className="underline">
                  {contactEmail}
                </a>
              </div>
              <p className="text-[11px] text-zinc-500">
                Subject line format: <strong>&quot;DMCA Copyright Infringement Notice — Edclipse&quot;</strong>
              </p>
            </div>
          </section>

          {/* Section 6 */}
          <section className="space-y-3">
            <h2 className="text-base sm:text-lg font-bold text-stone-900 dark:text-zinc-100 flex items-center gap-2">
              <span className="text-violet-400 font-mono text-sm">06.</span>
              <span>Repeat Infringer Policy</span>
            </h2>
            <p>
              In accordance with the DMCA and platform rules, Edclipse maintains a strict repeat infringer policy. Accounts determined to be repeat infringers of intellectual property will have their access terminated immediately and permanently without refund or right of re-registration.
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
