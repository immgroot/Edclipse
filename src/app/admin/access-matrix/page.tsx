"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Layers,
  Save,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowLeft,
  Sliders,
  Check,
  X,
  HelpCircle,
  Lock,
  Coins,
  Info,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { formatMoney } from "@/lib/payments/regional";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface CourseRow {
  id: string;
  title: string;
  slug: string;
  status: string;
  priceMinor: number;
  currency: string;
  pricePKRMinor?: number | null;
  priceINRMinor?: number | null;
}

interface TierCol {
  id: string;
  name: string;
  slug: string;
  accessMode: string; // "SELECTED_COURSE_RULES" | "ALL_PUBLISHED_COURSES_INCLUDED" | "UNLIMITED_ALLOWANCE"
  courseAllowance: number;
  isUnlimited: boolean;
  priceMinor: number;
  currency: string;
}

interface RuleData {
  courseId: string;
  tierId: string | null;
  isIncluded: boolean;
  isAllowanceEligible: boolean;
  allowanceCost: number;
  isPurchasable: boolean;
  isTrialEligible: boolean;
}

export default function AccessMatrixPage() {
  const { success, error } = useToast();
  const { hasCapability } = useAdminPermissions();
  const canManage = hasCapability("commerce.matrix.toggle_access");
  const canView = hasCapability("commerce.matrix.view") || hasCapability("commerce.matrix.enter") || canManage;

  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [tiers, setTiers] = useState<TierCol[]>([]);
  const [rules, setRules] = useState<Record<string, RuleData>>({});
  const [initialRules, setInitialRules] = useState<Record<string, RuleData>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PUBLISHED" | "DRAFT">("ALL");
  const [bulkModal, setBulkModal] = useState<{
    isOpen: boolean;
    tierId: string | null;
    tierName: string;
    preset: "ALL_INCLUDED" | "ALL_ALLOWANCE" | "CLEAR_ALL";
  } | null>(null);

  const buildRuleKey = (courseId: string, tierId: string | null) => `${courseId}__${tierId || "FREE"}`;

  const loadData = async () => {
    try {
      setIsLoading(true);
      const res = await fetch("/api/admin/access-matrix");
      if (!res.ok) throw new Error("Failed to load access matrix");
      const data = await res.json();

      setCourses(data.courses || []);
      setTiers(data.tiers || []);

      const ruleMap: Record<string, RuleData> = {};
      if (Array.isArray(data.rules)) {
        for (const r of data.rules) {
          const key = buildRuleKey(r.courseId, r.tierId);
          ruleMap[key] = {
            courseId: r.courseId,
            tierId: r.tierId,
            isIncluded: Boolean(r.isIncluded),
            isAllowanceEligible: Boolean(r.isAllowanceEligible),
            allowanceCost: Math.max(1, Number(r.allowanceCost) || 1),
            isPurchasable: r.isPurchasable ?? true,
            isTrialEligible: r.isTrialEligible ?? true,
          };
        }
      }

      // Ensure every course x tier combination has an entry in ruleMap (default fail-closed)
      for (const c of data.courses || []) {
        // Free tier
        const freeKey = buildRuleKey(c.id, null);
        if (!ruleMap[freeKey]) {
          ruleMap[freeKey] = {
            courseId: c.id,
            tierId: null,
            isIncluded: false,
            isAllowanceEligible: false,
            allowanceCost: 1,
            isPurchasable: true,
            isTrialEligible: true,
          };
        }
        // Membership tiers
        for (const t of data.tiers || []) {
          const tierKey = buildRuleKey(c.id, t.id);
          if (!ruleMap[tierKey]) {
            ruleMap[tierKey] = {
              courseId: c.id,
              tierId: t.id,
              isIncluded: false,
              isAllowanceEligible: false,
              allowanceCost: 1,
              isPurchasable: true,
              isTrialEligible: true,
            };
          }
        }
      }

      setRules(ruleMap);
      setInitialRules(JSON.parse(JSON.stringify(ruleMap)));
    } catch (err: any) {
      error(err.message || "Failed to load access matrix data");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const getRule = (courseId: string, tierId: string | null): RuleData => {
    const key = buildRuleKey(courseId, tierId);
    return (
      rules[key] || {
        courseId,
        tierId,
        isIncluded: false,
        isAllowanceEligible: false,
        allowanceCost: 1,
        isPurchasable: true,
        isTrialEligible: true,
      }
    );
  };

  const updateRuleField = (
    courseId: string,
    tierId: string | null,
    field: keyof RuleData,
    value: any
  ) => {
    if (!canManage) return;
    const key = buildRuleKey(courseId, tierId);
    setRules((prev) => {
      const current = prev[key] || {
        courseId,
        tierId,
        isIncluded: false,
        isAllowanceEligible: false,
        allowanceCost: 1,
        isPurchasable: true,
        isTrialEligible: true,
      };
      return {
        ...prev,
        [key]: {
          ...current,
          [field]: value,
        },
      };
    });
  };

  // Preset: open bulk confirmation modal before applying changes
  const openBulkModal = (
    tierId: string | null,
    tierName: string,
    preset: "ALL_INCLUDED" | "ALL_ALLOWANCE" | "CLEAR_ALL"
  ) => {
    if (!canManage) return;
    setBulkModal({
      isOpen: true,
      tierId,
      tierName,
      preset,
    });
  };

  const handleConfirmBulk = () => {
    if (!canManage || !bulkModal) return;
    const { tierId, preset, tierName } = bulkModal;
    setRules((prev) => {
      const next = { ...prev };
      for (const c of filteredCourses) {
        const key = buildRuleKey(c.id, tierId);
        const current = next[key] || {
          courseId: c.id,
          tierId,
          isIncluded: false,
          isAllowanceEligible: false,
          allowanceCost: 1,
          isPurchasable: true,
          isTrialEligible: true,
        };

        if (preset === "ALL_INCLUDED") {
          next[key] = { ...current, isIncluded: true };
        } else if (preset === "ALL_ALLOWANCE") {
          next[key] = { ...current, isAllowanceEligible: true, allowanceCost: 1 };
        } else if (preset === "CLEAR_ALL") {
          next[key] = { ...current, isIncluded: false, isAllowanceEligible: false };
        }
      }
      return next;
    });
    success(`Applied ${preset.replace("_", " ")} to ${filteredCourses.length} courses for "${tierName}".`);
    setBulkModal(null);
  };

  // Check dirty state
  const isDirty = useMemo(() => {
    return JSON.stringify(rules) !== JSON.stringify(initialRules);
  }, [rules, initialRules]);

  const handleSave = async () => {
    if (!canManage || !isDirty || isSaving) return;

    try {
      setIsSaving(true);
      const updatesList: RuleData[] = Object.values(rules);

      const res = await fetch("/api/admin/access-matrix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates: updatesList }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save matrix changes");

      setInitialRules(JSON.parse(JSON.stringify(rules)));
      success(data.message || "Access matrix saved successfully!");
    } catch (err: any) {
      error(err.message || "Failed to save access matrix changes");
    } finally {
      setIsSaving(false);
    }
  };

  // Filtered courses
  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      if (statusFilter === "PUBLISHED" && c.status !== "PUBLISHED") return false;
      if (statusFilter === "DRAFT" && c.status !== "DRAFT") return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return c.title.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);
      }
      return true;
    });
  }, [courses, statusFilter, searchQuery]);

  if (!isLoading && !canView) {
    return (
      <div className="p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mx-auto text-rose-400">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-white">Access Denied</h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          You do not have permission to view or manage the Course Access Matrix (<code className="text-rose-300">commerce.matrix.view</code> required).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[1700px] mx-auto p-4 sm:p-6 lg:p-8">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link
              href="/admin/courses"
              className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Courses</span>
            </Link>
            <span className="text-zinc-600">/</span>
            <span className="text-xs text-violet-400 font-mono">Central Access Authority</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-violet-400" />
            <span>Course × Membership Access Matrix</span>
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-3xl leading-relaxed">
            Configure direct tier inclusion, fail-closed allowance eligibility, and credit costs across every course and membership tier.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!canManage && (
            <span className="px-2.5 py-1 rounded-full dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 text-xs font-mono border dark:border-[#272732] border-stone-300">
              Read-Only
            </span>
          )}

          <button
            onClick={loadData}
            disabled={isLoading || isSaving}
            className="p-2.5 dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 rounded-xl border dark:border-[#272732] border-stone-200 transition-colors cursor-pointer"
            title="Reload Matrix"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          {canManage && (
            <button
              onClick={handleSave}
              disabled={!isDirty || isSaving}
              className={`px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-lg transition-all cursor-pointer ${
                isDirty
                  ? "bg-violet-600 hover:bg-violet-500 text-white shadow-violet-600/30 active:scale-95"
                  : "dark:bg-[#181824] bg-stone-100 text-stone-400 dark:text-stone-500 cursor-not-allowed border dark:border-[#272732] border-stone-300"
              }`}
            >
              {isSaving ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{isDirty ? "Save Changes" : "Up to Date"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Visible Guide Banner */}
      <div className="p-4 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-stone-800 dark:text-stone-200">
          <Info className="w-4 h-4 text-violet-400" />
          <span>Matrix Structure &amp; Rule Priority Guide (Rows = Courses, Columns = Membership Tiers, Cells = Access Rules)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-lg dark:bg-[#181824] bg-stone-100 border border-emerald-500/30 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Direct Included</span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
              Instant curriculum access for tier subscribers without spending credits or fees.
            </p>
          </div>

          <div className="p-3 rounded-lg dark:bg-[#181824] bg-stone-100 border border-indigo-500/30 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-indigo-400">
              <Coins className="w-3.5 h-3.5" />
              <span>Allowance Eligible</span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
              Subscribers can redeem 1 of their monthly credits to unlock this course.
            </p>
          </div>

          <div className="p-3 rounded-lg dark:bg-[#181824] bg-stone-100 border border-amber-500/30 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-amber-400">
              <Lock className="w-3.5 h-3.5" />
              <span>Purchase Only</span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
              Not covered by membership credits. Students must purchase the course individually.
            </p>
          </div>

          <div className="p-3 rounded-lg dark:bg-[#181824] bg-stone-100 border border-rose-500/30 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-rose-400">
              <X className="w-3.5 h-3.5" />
              <span>Excluded</span>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
              Explicitly excluded from this tier. Students on this plan cannot access this course.
            </p>
          </div>
        </div>
      </div>

      {/* Filter / Search Rail */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 dark:bg-[#12121a] bg-white p-3.5 rounded-xl border dark:border-[#272732] border-stone-200">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-stone-500" />
            <input
              type="text"
              placeholder="Filter courses..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg pl-8 pr-3 py-1.5 text-xs text-stone-800 dark:text-stone-200 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="flex items-center gap-1 dark:bg-[#181824] bg-stone-50 p-1 rounded-lg border dark:border-[#272732] border-stone-200 text-xs">
            {(["ALL", "PUBLISHED", "DRAFT"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  statusFilter === s
                    ? "bg-violet-600 text-white font-semibold"
                    : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-stone-500 dark:text-stone-400 font-mono">
          Showing {filteredCourses.length} of {courses.length} courses × {tiers.length} tiers
        </div>
      </div>

      {/* High-Density 2D Matrix Table */}
      {isLoading ? (
        <div className="p-16 text-center text-stone-400 dark:text-stone-500 text-xs space-y-3 dark:bg-[#12121a] bg-white rounded-2xl border dark:border-[#272732] border-stone-200 animate-pulse">
          <Layers className="w-8 h-8 mx-auto text-zinc-600 animate-spin" />
          <p>Loading course access matrix...</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50 shadow-2xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="dark:bg-[#12121a] bg-white border-b dark:border-[#272732] border-stone-200 divide-x dark:divide-[#272732] divide-stone-200">
                <th className="p-3.5 font-bold text-stone-800 dark:text-stone-200 sticky left-0 z-20 dark:bg-[#12121a] bg-stone-50 w-80 shadow-md">
                  Course / Curriculum
                </th>
                {tiers.map((t) => (
                  <th key={t.id} className="p-3.5 font-bold text-stone-800 dark:text-stone-200 min-w-[220px]">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{t.name}</span>
                        {t.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED" ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shrink-0">
                            ALL INCLUDED
                          </span>
                        ) : t.accessMode === "UNLIMITED_ALLOWANCE" ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/30 shrink-0">
                            UNLIMITED CREDITS
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono text-stone-500 dark:text-stone-400 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 shrink-0">
                            RULE-BASED
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-normal text-stone-500 dark:text-stone-400 flex items-center justify-between">
                        <span>{t.courseAllowance} monthly credits</span>
                        {canManage && t.accessMode === "SELECTED_COURSE_RULES" && (
                          <div className="flex items-center gap-1 text-[9px] text-violet-400">
                            <button
                              onClick={() => openBulkModal(t.id, t.name, "ALL_INCLUDED")}
                              className="hover:underline cursor-pointer"
                              title="Set all courses to Direct Included for this tier"
                            >
                              All Inc
                            </button>
                            <span>•</span>
                            <button
                              onClick={() => openBulkModal(t.id, t.name, "ALL_ALLOWANCE")}
                              className="hover:underline cursor-pointer"
                              title="Set all courses to Allowance Eligible for this tier"
                            >
                              All Allow
                            </button>
                            <span>•</span>
                            <button
                              onClick={() => openBulkModal(t.id, t.name, "CLEAR_ALL")}
                              className="hover:underline text-rose-400 cursor-pointer"
                              title="Exclude all courses from this tier"
                            >
                              Clear
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
              {filteredCourses.map((c) => (
                <tr
                  key={c.id}
                  className="hover:bg-stone-100 dark:hover:bg-[#12121a] transition-colors divide-x dark:divide-[#272732] divide-stone-200/40"
                >
                  {/* Course Column (Sticky) */}
                  <td className="p-3 sticky left-0 z-10 dark:bg-[#181824] bg-stone-50/95 border-r dark:border-[#272732] border-stone-200 shadow-md">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            c.status === "PUBLISHED" ? "bg-emerald-400" : "bg-amber-400"
                          }`}
                        />
                        <Link
                          href={`/courses/${c.slug}`}
                          target="_blank"
                          className="font-medium text-stone-900 dark:text-stone-100 hover:text-violet-400 truncate block transition-colors"
                        >
                          {c.title}
                        </Link>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-stone-400 dark:text-stone-500 font-mono">
                        <span>{formatMoney({ amountMinor: c.priceMinor || 0, currency: c.currency || "USD" })}</span>
                        {c.pricePKRMinor ? <span>• {formatMoney({ amountMinor: c.pricePKRMinor, currency: "PKR" })}</span> : null}
                        {c.priceINRMinor ? <span>• {formatMoney({ amountMinor: c.priceINRMinor, currency: "INR" })}</span> : null}
                      </div>
                    </div>
                  </td>

                  {/* Tier Columns */}
                  {tiers.map((t) => {
                    const rule = getRule(c.id, t.id);
                    const isAllIncludedMode = t.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED";
                    const isCreditBasedMode = t.accessMode === "UNLIMITED_ALLOWANCE";
                    const isFreeCourse = c.priceMinor === 0;

                    return (
                      <td key={t.id} className="p-2.5">
                        {isFreeCourse ? (
                          <div className="p-2.5 rounded-lg bg-emerald-950/20 border border-emerald-500/30 text-center space-y-1">
                            <div className="text-[11px] font-mono font-bold text-emerald-400 flex items-center justify-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Public Free Course</span>
                            </div>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 block">No credits or fees required</span>
                            <div className="pt-1 border-t border-emerald-500/20 text-[10px] text-emerald-300 font-mono">
                              <span>Student sees: </span>
                              <span className="font-bold underline">[ Enroll Free ]</span>
                            </div>
                          </div>
                        ) : isAllIncludedMode ? (
                          <div className="p-2.5 rounded-lg bg-emerald-950/20 border border-emerald-500/30 text-center space-y-1">
                            <div className="text-[11px] font-mono font-bold text-emerald-400 flex items-center justify-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                              <span>Direct Access Unlocked</span>
                            </div>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 block">All-Access Pass policy override</span>
                            <div className="pt-1 border-t border-emerald-500/20 text-[10px] text-emerald-300 font-mono">
                              <span>Student sees: </span>
                              <span className="font-bold underline">[ Watch Now ]</span>
                            </div>
                          </div>
                        ) : isCreditBasedMode ? (
                          <div className="p-2.5 rounded-lg bg-violet-950/20 border border-violet-500/30 text-center space-y-1">
                            <div className="text-[11px] font-mono font-bold text-violet-400 flex items-center justify-center gap-1">
                              <Coins className="w-3.5 h-3.5" />
                              <span>Catalog Allowance Eligible</span>
                            </div>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 block">Mode 3: Any course costs 1 credit</span>
                            <div className="pt-1 border-t border-violet-500/20 text-[10px] text-violet-300 font-mono">
                              <span>Student sees: </span>
                              <span className="font-bold underline">[ Use 1 Credit ]</span>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2 dark:bg-[#12121a] bg-white p-2 rounded-lg border dark:border-[#272732] border-stone-200">
                            {/* Toggle 1: Direct Included */}
                            <label className={`flex items-center gap-2 select-none ${canManage ? "cursor-pointer" : "cursor-not-allowed"}`}>
                              <input
                                type="checkbox"
                                disabled={!canManage}
                                checked={rule.isIncluded}
                                onChange={(e) =>
                                  updateRuleField(c.id, t.id, "isIncluded", e.target.checked)
                                }
                                className="w-3.5 h-3.5 rounded dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-300 text-violet-600 focus:ring-0 focus:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                              />
                              <span
                                className={`text-[11px] ${
                                  rule.isIncluded ? "text-emerald-400 font-semibold" : "text-stone-500 dark:text-stone-400"
                                }`}
                              >
                                Direct Included
                              </span>
                            </label>

                            {/* Toggle 2: Allowance Eligible (Fail-Closed) */}
                            <div className="flex items-center justify-between gap-2 pt-1 border-t dark:border-[#272732] border-stone-200">
                              <label className={`flex items-center gap-2 select-none ${canManage ? "cursor-pointer" : "cursor-not-allowed"}`}>
                                <input
                                  type="checkbox"
                                  disabled={!canManage}
                                  checked={rule.isAllowanceEligible}
                                  onChange={(e) =>
                                    updateRuleField(c.id, t.id, "isAllowanceEligible", e.target.checked)
                                  }
                                  className="w-3.5 h-3.5 rounded dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-300 text-violet-600 focus:ring-0 focus:ring-offset-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                />
                                <span
                                  className={`text-[11px] ${
                                    rule.isAllowanceEligible
                                      ? "text-indigo-400 font-semibold"
                                      : "text-stone-400 dark:text-stone-500"
                                  }`}
                                >
                                  Allowance Eligible
                                </span>
                              </label>

                              {rule.isAllowanceEligible && (
                                <div className="flex items-center gap-1 text-[10px]">
                                  <span className="text-stone-400 dark:text-stone-500 font-mono">Cost:</span>
                                  <input
                                    type="number"
                                    disabled={!canManage}
                                    min={1}
                                    max={10}
                                    value={rule.allowanceCost}
                                    onChange={(e) =>
                                      updateRuleField(
                                        c.id,
                                        t.id,
                                        "allowanceCost",
                                        Math.max(1, parseInt(e.target.value) || 1)
                                      )
                                    }
                                    className="w-12 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded px-1.5 py-0.5 text-center font-mono text-xs text-stone-900 dark:text-stone-100 disabled:opacity-50 disabled:cursor-not-allowed"
                                  />
                                </div>
                              )}
                            </div>

                            {/* Student Impact Preview */}
                            <div className="pt-1.5 border-t dark:border-[#272732] border-stone-200 flex items-center justify-between text-[10px]">
                              <span className="text-stone-400 dark:text-stone-500">Student sees:</span>
                              <span
                                className={`font-mono font-semibold px-1.5 py-0.5 rounded ${
                                  rule.isIncluded
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                    : rule.isAllowanceEligible
                                    ? "bg-violet-500/10 text-violet-400 border border-violet-500/20"
                                    : "dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300"
                                }`}
                              >
                                {rule.isIncluded
                                  ? "[ Watch Now ]"
                                  : rule.isAllowanceEligible
                                  ? `[ Use ${rule.allowanceCost || 1} Credit${(rule.allowanceCost || 1) > 1 ? "s" : ""} ]`
                                  : `[ Buy ${formatMoney({ amountMinor: c.priceMinor, currency: c.currency || "USD" })} ]`}
                              </span>
                            </div>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Bulk Operation Confirmation Modal */}
      {bulkModal && (
        <Modal
          isOpen={bulkModal.isOpen}
          onClose={() => setBulkModal(null)}
          title={`Confirm Bulk Update: ${bulkModal.tierName}`}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 space-y-1">
              <span className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-400" />
                <span>Bulk Action Warning</span>
              </span>
              <p className="text-[11px] leading-relaxed text-amber-200/90">
                You are about to apply the{" "}
                <strong className="text-white uppercase font-mono">
                  {bulkModal.preset.replace("_", " ")}
                </strong>{" "}
                preset across all <strong className="text-white font-mono">{filteredCourses.length}</strong> currently visible courses for the tier{" "}
                <strong className="text-white">&ldquo;{bulkModal.tierName}&rdquo;</strong>.
              </p>
            </div>

            <p className="text-stone-500 dark:text-stone-400 text-xs">
              This updates the local draft state. Remember to click &ldquo;Save Changes&rdquo; on the matrix page to persist these rules to the database.
            </p>

            <div className="flex justify-end gap-2.5 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setBulkModal(null)}
                className="px-4 py-2 rounded-xl dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBulk}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold cursor-pointer shadow-md shadow-violet-950/40"
              >
                Apply to {filteredCourses.length} Courses
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
