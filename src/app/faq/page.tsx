"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import {
  HelpCircle,
  Search,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  ExternalLink,
  Sparkles,
  BookOpen,
  Clock,
  Wallet,
  Shield,
  Gift,
  Award,
  Zap,
  X,
  Layers,
} from "lucide-react";

import { SessionUser } from "@/lib/types";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";

interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  displayOrder: number;
}

const CATEGORY_MAP: Record<string, { label: string; icon: React.ElementType }> = {
  ALL: { label: "All Questions", icon: HelpCircle },
  GETTING_STARTED: { label: "Getting Started", icon: Sparkles },
  FREE_TRIAL: { label: "Free Tier & 24h Trial", icon: Clock },
  MEMBERSHIPS: { label: "Memberships & Access", icon: Zap },
  COURSES: { label: "Courses & Allowances", icon: BookOpen },
  WALLET_AND_PAYMENTS: { label: "Wallet & Payments", icon: Wallet },
  LOYALTY_AND_REFERRALS: { label: "Loyalty & Referrals", icon: Gift },
  ACCOUNT_AND_SECURITY: { label: "Security & Anti-Piracy", icon: Shield },
  SUPPORT: { label: "Discord & Support", icon: MessageSquare },
};

export default function FAQPage() {
  const { settings } = useSiteSettings();
  const [faqs, setFaqs] = useState<FAQItem[]>([]);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        const [faqRes, authRes] = await Promise.all([
          fetch("/api/faq", { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }).catch(() => null),
        ]);

        if (faqRes.ok) {
          const faqData = await faqRes.json();
          setFaqs(faqData.faqs || []);
          // Default open the first two FAQs
          if (faqData.faqs?.length > 0) {
            setOpenIds(new Set([faqData.faqs[0].id, faqData.faqs[1].id]));
          }
        }

        if (authRes && authRes.ok) {
          const authData = await authRes.json();
          if (authData?.user) {
            setUser({
              userId: authData.user.id,
              email: authData.user.email,
              name: authData.user.name,
              role: authData.user.role,
              status: authData.user.status as any,
              sessionVersion: 1,
            });
          }
        }
      } catch (err) {
        console.error("Failed to load FAQ data:", err);
      } finally {
        setIsLoading(false);
      }
    }

    loadData();
  }, []);

  const toggleFAQ = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const expandAll = () => {
    setOpenIds(new Set(filteredFaqs.map((f) => f.id)));
  };

  const collapseAll = () => {
    setOpenIds(new Set());
  };

  const filteredFaqs = useMemo(() => {
    return faqs.filter((faq) => {
      const matchesCategory = activeCategory === "ALL" || faq.category === activeCategory;
      if (!matchesCategory) return false;

      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        faq.question.toLowerCase().includes(q) ||
        faq.answer.toLowerCase().includes(q)
      );
    });
  }, [faqs, activeCategory, searchQuery]);

  // Counts per category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: faqs.length };
    for (const faq of faqs) {
      counts[faq.category] = (counts[faq.category] || 0) + 1;
    }
    return counts;
  }, [faqs]);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Navbar user={user} />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-12 space-y-10">
        {/* Header Hero */}
        <div className="text-center space-y-4 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>KNOWLEDGE BASE &amp; FAQ</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-zinc-100">
            Frequently Asked Questions
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Everything you need to know about Edclipse Free Tier, the 24-hour trial, memberships, wallet billing, course allowances, and loyalty rewards.
          </p>

          {/* Search Input */}
          <div className="relative max-w-lg mx-auto pt-2">
            <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by keywords (e.g. trial, wallet, discount, refund)..."
              className="w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl pl-11 pr-10 py-3 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 transition-colors shadow-xl"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {Object.entries(CATEGORY_MAP).map(([catKey, config]) => {
            const Icon = config.icon;
            const count = categoryCounts[catKey] || 0;
            const isActive = activeCategory === catKey;

            return (
              <button
                key={catKey}
                onClick={() => setActiveCategory(catKey)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all cursor-pointer ${
                  isActive
                    ? "bg-violet-600 text-white shadow-md shadow-violet-600/30"
                    : "bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{config.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    isActive ? "bg-white/20 text-white" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Expand / Collapse Controls */}
        <div className="flex items-center justify-between text-xs text-zinc-400 pt-2 border-b border-zinc-800/80 pb-3">
          <span>
            Showing <strong className="text-zinc-200">{filteredFaqs.length}</strong> question{filteredFaqs.length === 1 ? "" : "s"}
          </span>

          <div className="flex items-center gap-3">
            <button
              onClick={expandAll}
              className="hover:text-zinc-200 transition-colors cursor-pointer text-[11px]"
            >
              Expand All
            </button>
            <span className="text-zinc-700">•</span>
            <button
              onClick={collapseAll}
              className="hover:text-zinc-200 transition-colors cursor-pointer text-[11px]"
            >
              Collapse All
            </button>
          </div>
        </div>

        {/* FAQ Accordion List */}
        {isLoading ? (
          <div className="space-y-4 py-8">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-16 rounded-2xl bg-zinc-900/60 border border-zinc-800 animate-pulse"
              />
            ))}
          </div>
        ) : filteredFaqs.length === 0 ? (
          <div className="p-12 text-center rounded-2xl bg-zinc-900/40 border border-zinc-800 space-y-3">
            <HelpCircle className="w-8 h-8 text-zinc-500 mx-auto" />
            <h3 className="text-sm font-bold text-zinc-200">No matching questions found</h3>
            <p className="text-xs text-zinc-400 max-w-sm mx-auto">
              We couldn&apos;t find any FAQs matching &quot;{searchQuery}&quot;. Try searching with different terms or check our Discord support.
            </p>
            <button
              onClick={() => {
                setSearchQuery("");
                setActiveCategory("ALL");
              }}
              className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-xl font-medium"
            >
              Clear Search &amp; Filters
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFaqs.map((faq) => {
              const isOpen = openIds.has(faq.id);
              const catConfig = CATEGORY_MAP[faq.category] || CATEGORY_MAP.ALL;
              const Icon = catConfig.icon;

              return (
                <div
                  key={faq.id}
                  className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                    isOpen
                      ? "bg-zinc-900/90 border-zinc-700/80 shadow-lg shadow-black/40"
                      : "bg-zinc-900/40 hover:bg-zinc-900/70 border-zinc-800/80"
                  }`}
                >
                  <button
                    onClick={() => toggleFAQ(faq.id)}
                    className="w-full text-left p-5 flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          isOpen
                            ? "bg-violet-500/20 text-violet-300"
                            : "bg-zinc-800/80 text-zinc-400"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-sm font-semibold text-zinc-100">
                        {faq.question}
                      </span>
                    </div>

                    <div className="shrink-0 text-zinc-400">
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-violet-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-1 text-xs text-zinc-300 leading-relaxed border-t border-zinc-800/60 mt-1">
                      <p className="whitespace-pre-line pl-10 text-zinc-300">
                        {faq.answer}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Discord Support Desk Banner */}
        {settings.discordEnabled && settings.discordInviteUrl && (
          <div className="p-8 rounded-2xl bg-gradient-to-r from-indigo-950/40 via-violet-950/30 to-zinc-950 border border-indigo-800/40 shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="space-y-2 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <span className="p-1 rounded-md bg-indigo-500/20 text-indigo-400">
                  <MessageSquare className="w-4 h-4" />
                </span>
                <h3 className="text-base font-bold text-zinc-100">
                  Still have a question or need payment verification?
                </h3>
              </div>
              <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
                {settings.supportOfflineMessage ||
                  "Our support team is available on Discord to handle quick payment verification, custom membership inquiries, course access questions, and technical help."}
              </p>
            </div>

            <a
              href={settings.discordInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all flex items-center gap-2.5 shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span>{settings.discordButtonLabel || "Open Edclipse Discord"}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
