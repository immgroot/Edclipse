"use client";

import React from "react";
import Link from "next/link";
import {
  ShieldCheck,
  ExternalLink,
  BookOpen,
  HelpCircle,
  Mail,
  Lock,
  Sparkles,
} from "lucide-react";
import { useSiteSettings } from "@/hooks/useSiteSettings";

export function Footer() {
  const { settings, isLoading } = useSiteSettings();

  if (!isLoading && settings.footerEnabled === false) {
    return null;
  }

  const currentYear = new Date().getFullYear();
  const copyright = settings.copyrightText
    ? settings.copyrightText.replace("{year}", currentYear.toString())
    : `© ${currentYear} Edclipse. All rights reserved.`;

  return (
    <footer className="w-full bg-zinc-950 border-t border-zinc-800/80 text-zinc-400 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-12">
          {/* Brand & Platform Identity */}
          <div className="lg:col-span-2 space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="w-8 h-8 rounded-lg bg-violet-600 flex items-center justify-center text-white font-bold text-base shadow-md shadow-violet-600/30 group-hover:scale-105 transition-transform">
                E
              </div>
              <span className="font-bold text-lg text-zinc-100 tracking-tight">
                EDCLIPSE
              </span>
            </Link>

            <p className="text-xs sm:text-sm text-zinc-400 max-w-sm leading-relaxed">
              {settings.tagline ||
                "Advanced Private Security & Technical Education Platform with cloud-optimized streaming and verified certificates."}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Private LMS</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-300">
                <Lock className="w-3 h-3 text-violet-400" />
                <span>Encrypted &amp; Watermarked</span>
              </div>
            </div>
          </div>

          {/* Learn & Academy */}
          <div className="space-y-3">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-200">
              Academy
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link
                  href="/"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  My Learning
                </Link>
              </li>
              <li>
                <Link
                  href="/subscribe"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Membership &amp; Passes
                </Link>
              </li>
              <li>
                <Link
                  href="/rewards"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Loyalty &amp; Rewards
                </Link>
              </li>
              <li>
                <Link
                  href="/account"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Account &amp; Billing
                </Link>
              </li>
            </ul>
          </div>

          {/* Support & Community */}
          <div className="space-y-3">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-200">
              Support
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link
                  href="/support"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Support Desk
                </Link>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Help Center &amp; FAQ
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Contact Us
                </Link>
              </li>
              {settings.discordEnabled && settings.discordInviteUrl && (
                <li>
                  <a
                    href={settings.discordInviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-400 hover:text-indigo-300 transition-colors inline-flex items-center gap-1 py-0.5"
                  >
                    <span>{settings.discordButtonLabel || "Join Official Discord"}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
              )}
            </ul>
          </div>

          {/* Legal & Compliance */}
          <div className="space-y-3">
            <h4 className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-200">
              Legal
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link
                  href="/terms"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link
                  href="/copyright"
                  className="hover:text-zinc-100 transition-colors inline-block py-0.5"
                >
                  Copyright Policy
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright & Security Note */}
        <div className="mt-12 pt-8 border-t border-zinc-800/60 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <p>{copyright}</p>
          <div className="flex items-center gap-4 text-zinc-400">
            <span className="flex items-center gap-1 font-mono text-[11px]">
              <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />
              <span>TLS 1.3 Certified</span>
            </span>
            <span>•</span>
            <Link href="/contact" className="hover:text-zinc-200 transition-colors">
              {settings.contactEmail || "support@edclipse.com"}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
