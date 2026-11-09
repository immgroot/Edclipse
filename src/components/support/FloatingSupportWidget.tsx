"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  HelpCircle,
  X,
  MessageSquare,
  ExternalLink,
  BookOpen,
  Mail,
  Headphones,
} from "lucide-react";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useSession } from "@/components/auth/SessionContext";

export function FloatingSupportWidget() {
  const pathname = usePathname();
  const { settings, isLoading } = useSiteSettings();
  const { user } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [hasUnreadReply, setHasUnreadReply] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Poll for active ticket status to alert student if staff replied
  useEffect(() => {
    if (!user) {
      setHasUnreadReply(false);
      return;
    }

    let active = true;
    const checkSupportStatus = async () => {
      try {
        const res = await fetch("/api/support", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (active && data.hasActiveTicket) {
            const status = data.activeTicket?.status;
            if (status === "WAITING_FOR_USER" || status === "STAFF_REPLIED") {
              setHasUnreadReply(true);
            } else {
              setHasUnreadReply(false);
            }
          } else if (active) {
            setHasUnreadReply(false);
          }
        }
      } catch {
        // silent
      }
    };
    checkSupportStatus();
    const interval = setInterval(checkSupportStatus, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [pathname, user]);

  // Close widget when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  // Close on route change
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  // Completely suppress on video player pages to prevent obstructing video controls
  if (pathname.startsWith("/learn")) {
    return null;
  }

  // If support is disabled in site settings, do not render
  if (!isLoading && settings.supportEnabled === false) {
    return null;
  }

  return (
    <div ref={panelRef} className="fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-40 select-none">
      {/* Quick Action Panel */}
      {isOpen && (
        <div className="absolute bottom-14 right-0 w-[310px] sm:w-[340px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/80 rounded-2xl shadow-2xl overflow-hidden animate-fade-in divide-y divide-zinc-100 dark:divide-zinc-800">
          {/* Header */}
          <div className="p-4 bg-gradient-to-r from-violet-50 to-white dark:from-violet-950/60 dark:to-zinc-900 flex items-center justify-between border-b border-zinc-100 dark:border-transparent">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-violet-100 border border-violet-200 dark:bg-violet-600/20 dark:border-violet-500/30 flex items-center justify-center text-violet-700 dark:text-violet-400">
                <Headphones className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  {settings.supportDisplayName || "Edclipse Support"}
                </h4>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Student Help Desk</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              title="Close"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Honest Availability Notice */}
          <div className="p-3 bg-zinc-50 dark:bg-zinc-950/50">
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed bg-white dark:bg-zinc-900/80 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800/80 shadow-xs">
              {settings.supportOfflineMessage || "Our support team will reply when available."}
            </p>
          </div>

          {/* Quick Actions List */}
          <div className="p-2 space-y-1 bg-white dark:bg-zinc-900">
            {/* 1. Chat with Support */}
            <Link
              href="/support"
              prefetch={Boolean(user)}
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-violet-100 border border-violet-200 text-violet-700 dark:bg-violet-950/60 dark:border-violet-800/50 dark:text-violet-400 flex items-center justify-center group-hover:bg-violet-600 group-hover:text-white transition-colors">
                  <MessageSquare className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-semibold text-zinc-900 group-hover:text-violet-700 dark:text-zinc-200 dark:group-hover:text-white">
                      Chat with Support
                    </p>
                    {hasUnreadReply && (
                      <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] font-bold animate-pulse">
                        Reply
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    {hasUnreadReply ? "Staff has replied to your ticket" : "Open our platform ticket desk"}
                  </p>
                </div>
              </div>
              <span className="text-xs text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300">→</span>
            </Link>

            {/* 2. Join Discord (if configured & enabled) */}
            {settings.discordEnabled && settings.discordInviteUrl && (
              <a
                href={settings.discordInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setIsOpen(false)}
                className="flex items-center justify-between p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-lg bg-indigo-100 border border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800/50 dark:text-indigo-400 flex items-center justify-center group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-zinc-900 group-hover:text-indigo-700 dark:text-zinc-200 dark:group-hover:text-white">
                      {settings.discordButtonLabel || "Join Official Discord"}
                    </p>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      Community discussions &amp; help
                    </p>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300" />
              </a>
            )}

            {/* 3. Help & FAQ */}
            <Link
              href="/faq"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300 flex items-center justify-center group-hover:bg-zinc-200 dark:group-hover:bg-zinc-700 transition-colors">
                  <BookOpen className="w-3.5 h-3.5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-zinc-900 group-hover:text-zinc-950 dark:text-zinc-200 dark:group-hover:text-white">
                    Help &amp; FAQ
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    Frequently asked questions
                  </p>
                </div>
              </div>
              <span className="text-xs text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300">→</span>
            </Link>

            {/* 4. Contact Us */}
            <Link
              href="/contact"
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300 flex items-center justify-center group-hover:bg-zinc-200 dark:group-hover:bg-zinc-700 transition-colors">
                  <Mail className="w-3.5 h-3.5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-zinc-900 group-hover:text-zinc-950 dark:text-zinc-200 dark:group-hover:text-white">
                    Contact Us
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    {settings.contactEmail || "Email direct support"}
                  </p>
                </div>
              </div>
              <span className="text-xs text-zinc-400 group-hover:text-zinc-600 dark:text-zinc-500 dark:group-hover:text-zinc-300">→</span>
            </Link>
          </div>
        </div>
      )}

      {/* Floating Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="relative w-12 h-12 rounded-full bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shadow-xl shadow-violet-600/30 transition-all transform hover:scale-105 active:scale-95 cursor-pointer border border-violet-400/40"
        title={isOpen ? "Close Support" : "Open Support"}
        aria-label="Support Assistant"
      >
        {hasUnreadReply && !isOpen && (
          <span className="absolute -top-1 -right-1 flex h-4 w-4">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500 text-[9px] font-bold text-white items-center justify-center border-2 border-zinc-950">
              !
            </span>
          </span>
        )}
        {isOpen ? (
          <X className="w-5 h-5" />
        ) : (
          <HelpCircle className="w-5 h-5" />
        )}
      </button>
    </div>
  );
}
