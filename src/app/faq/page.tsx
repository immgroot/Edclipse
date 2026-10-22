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

// Categories without "ALL / All Questions" tab
const CATEGORY_MAP: Record<string, { label: string; icon: React.ElementType }> = {
  GETTING_STARTED: { label: "Getting Started", icon: Sparkles },
  FREE_TRIAL: { label: "Free Tier & Course Trial", icon: Clock },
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
  // Default to Getting Started
  const [activeCategory, setActiveCategory] = useState("GETTING_STARTED");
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
          // Default open the first two FAQs of the default category
          if (faqData.faqs?.length > 0) {
            const initialCategoryFaqs = faqData.faqs.filter(
              (f: FAQItem) => f.category === "GETTING_STARTED"
            );
            if (initialCategoryFaqs.length > 0) {
              setOpenIds(
                new Set(initialCategoryFaqs.slice(0, 2).map((f: FAQItem) => f.id))
              );
            } else {
              setOpenIds(new Set([faqData.faqs[0].id]));
            }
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

  // Global search: searches entire dataset regardless of category selection
  const filteredFaqs = useMemo(() => {
    const isSearching = Boolean(searchQuery.trim());
    if (isSearching) {
      const q = searchQuery.toLowerCase().trim();
      return faqs.filter((faq) => {
        return (
          faq.question.toLowerCase().includes(q) ||
          faq.answer.toLowerCase().includes(q) ||
          faq.category.toLowerCase().includes(q)
        );
      });
    }

    return faqs.filter((faq) => faq.category === activeCategory);
  }, [faqs, activeCategory, searchQuery]);

  const expandAll = () => {
    setOpenIds(new Set(filteredFaqs.map((f) => f.id)));
  };

  const collapseAll = () => {
    setOpenIds(new Set());
  };

  // Counts per category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const faq of faqs) {
      counts[faq.category] = (counts[faq.category] || 0) + 1;
    }
    return counts;
  }, [faqs]);

  const isGlobalSearch = Boolean(searchQuery.trim());

  return (
    <div className="min-h-screen bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 flex flex-col font-sans antialiased [scrollbar-gutter:stable]">
      <Navbar user={user} />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-12 space-y-10">
        {/* Header Hero */}
        <div className="text-center space-y-4 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>KNOWLEDGE BASE &amp; FAQ</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-stone-900 dark:text-zinc-100">
            Frequently Asked Questions
          </h1>
          <p className="text-sm text-stone-500 dark:text-zinc-400 leading-relaxed">
            Everything you need to know about Edclipse Free Tier, course trials, memberships, wallet billing, course allowances, and loyalty rewards.
          </p>

          {/* Search Input (Global search across all FAQ items) */}
          <div className="relative max-w-lg mx-auto pt-2">
            <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search all questions (e.g. trial, refund, wallet, password)..."
              className="w-full bg-white dark:bg-zinc-900/90 border border-stone-200 dark:border-zinc-800 rounded-2xl pl-11 pr-10 py-3 text-xs sm:text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 transition-colors shadow-sm"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 p-1"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Pills (Real categories only; "All Questions" removed) */}
        {!isGlobalSearch && (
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
                      ? "bg-violet-600 text-white shadow-md shadow-violet-600/30 border border-violet-500"
                      : "bg-white dark:bg-zinc-900/80 hover:bg-stone-50 dark:hover:bg-zinc-800 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 border border-stone-200 dark:border-zinc-800 shadow-xs"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{config.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      isActive ? "bg-white/20 text-white" : "bg-stone-100 dark:bg-zinc-800 text-stone-500 dark:text-zinc-400"
                    }`}
                  >
                    {isLoading ? "—" : count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Global Search Results Indicator */}
        {isGlobalSearch && (
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-violet-950/30 border border-violet-800/40 text-xs text-violet-300">
            <span>
              Searching all categories for: <strong>&ldquo;{searchQuery}&rdquo;</strong> ({filteredFaqs.length} results found)
            </span>
            <button
              onClick={() => setSearchQuery("")}
              className="text-violet-400 hover:text-violet-200 font-medium underline"
            >
              Back to category view
            </button>
          </div>
        )}

        {/* Expand / Collapse Controls */}
        <div className="flex items-center justify-between text-xs text-stone-500 dark:text-zinc-400 px-1">
          <div className="flex items-center gap-2 font-mono">
            <Layers className="w-3.5 h-3.5 text-violet-400" />
            <span>
              {isLoading
                ? "Loading questions..."
                : isGlobalSearch
                ? `Search results (${filteredFaqs.length})`
                : `${CATEGORY_MAP[activeCategory]?.label || "Category"} (${filteredFaqs.length})`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={expandAll}
              className="hover:text-zinc-200 transition-colors cursor-pointer"
            >
              Expand all
            </button>
            <span>•</span>
            <button
              onClick={collapseAll}
              className="hover:text-zinc-200 transition-colors cursor-pointer"
            >
              Collapse all
            </button>
          </div>
        </div>

        {/* FAQ Accordion List */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-16 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 animate-pulse"
              />
            ))}
          </div>
        ) : filteredFaqs.length === 0 ? (
          <div className="py-16 text-center space-y-3 bg-zinc-900/40 rounded-2xl border border-zinc-800/60">
            <HelpCircle className="w-8 h-8 text-zinc-600 mx-auto" />
            <h3 className="text-sm font-semibold text-zinc-300">No matching questions found</h3>
            <p className="text-xs text-zinc-500 max-w-sm mx-auto">
              {isGlobalSearch
                ? `No questions matched "${searchQuery}". Try different keywords or contact support.`
                : "No questions currently published in this category."}
            </p>
            {isGlobalSearch && (
              <button
                onClick={() => setSearchQuery("")}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 rounded-xl"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFaqs.map((faq) => {
              const isOpen = openIds.has(faq.id);
              const Icon = CATEGORY_MAP[faq.category]?.icon || HelpCircle;

              return (
                <div
                  key={faq.id}
                  className={`rounded-2xl border transition-all duration-200 overflow-hidden ${
                    isOpen
                      ? "bg-white dark:bg-[#12121a] border-violet-500/50 shadow-sm"
                      : "bg-white dark:bg-[#12121a] hover:bg-stone-50 dark:hover:bg-zinc-900/80 border-stone-200 dark:border-[#272732] shadow-xs"
                  }`}
                >
                  <button
                    onClick={() => toggleFAQ(faq.id)}
                    className="w-full px-5 py-4 flex items-center justify-between text-left gap-4 cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className={`p-2 rounded-xl shrink-0 transition-colors ${
                          isOpen
                            ? "bg-violet-600/20 text-violet-400"
                            : "bg-stone-100 dark:bg-zinc-800 text-stone-500 dark:text-zinc-400"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-sm font-semibold text-stone-900 dark:text-zinc-100">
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
                    <div className="px-5 pb-5 pt-1 text-xs text-stone-600 dark:text-zinc-300 leading-relaxed border-t border-stone-200 dark:border-zinc-800/60 mt-1">
                      <p className="whitespace-pre-line pl-10 text-stone-600 dark:text-zinc-300">
                        {faq.answer}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Support & Community Bottom CTA: [ Chat with Support ] [ Join Discord ] */}
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col sm:flex-row items-center justify-between gap-6 text-stone-900 dark:text-zinc-100">
          <div className="space-y-2 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <span className="p-1 rounded-md bg-indigo-500/20 text-indigo-400">
                <MessageSquare className="w-4 h-4" />
              </span>
              <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">
                Still have questions or need assistance?
              </h3>
            </div>
            <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
              {settings.supportOfflineMessage ||
                "Our team is available through the Support Desk for direct inquiries, or join our community Discord server."}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto shrink-0">
            <Link
              href="/support"
              className="px-5 py-3 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-violet-600/30 transition-all flex items-center justify-center gap-2 text-center"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Chat with Support</span>
            </Link>

            {settings.discordEnabled && settings.discordInviteUrl && (
              <a
                href={settings.discordInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2 text-center"
              >
                <span>{settings.discordButtonLabel || "Join Discord"}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
