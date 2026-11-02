"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Building2,
  Upload,
  Layers,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  FileCheck,
  TrendingUp,
  AlertCircle,
  ShieldCheck,
  Filter,
  DollarSign,
  FileText,
} from "lucide-react";
import { Button, Badge, Card, Skeleton } from "@/components/ui";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { formatMoney } from "@/lib/payments/regional";
import { ReconciliationBatchSummaryDTO } from "@edclipse/contracts";

export default function ReconciliationOverviewPage() {
  const { hasCapability, isSuperAdmin } = useAdminPermissions();
  const canView = isSuperAdmin || hasCapability("commerce.payments.view") || hasCapability("commerce.payments.enter");
  const canVerify = isSuperAdmin || hasCapability("commerce.payments.verify");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [batches, setBatches] = useState<ReconciliationBatchSummaryDTO[]>([]);
  const [totalBatchesCount, setTotalBatchesCount] = useState(0);

  const loadOverviewData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/payments/reconciliation/batches?page=1&limit=10");
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch batches (${res.status})`);
      }
      const data = await res.json();
      setBatches(data.batches || []);
      setTotalBatchesCount(data.pagination?.total || 0);
    } catch (err: any) {
      setError(err.message || "Failed to load reconciliation overview data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canView) {
      loadOverviewData();
    }
  }, [canView, loadOverviewData]);

  if (!canView) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-zinc-100">Access Restricted</h1>
        <p className="text-sm text-zinc-400">
          Your staff account does not have sufficient capabilities to view commercial bank reconciliation.
          Required capability: <code className="text-brand-300 font-mono">commerce.payments.view</code>.
        </p>
      </div>
    );
  }

  // Aggregate metrics
  const creditsByCurrency: Record<string, number> = {};
  const debitsByCurrency: Record<string, number> = {};
  for (const b of batches) {
    const cur = (b.currency || "PKR").toUpperCase();
    creditsByCurrency[cur] = (creditsByCurrency[cur] || 0) + Number(b.totalCreditsMinor || 0);
    debitsByCurrency[cur] = (debitsByCurrency[cur] || 0) + Number(b.totalDebitsMinor || 0);
  }
  const totalCreditsMinor = batches.reduce((sum, b) => sum + Number(b.totalCreditsMinor || 0), 0);
  const totalDebitsMinor = batches.reduce((sum, b) => sum + Number(b.totalDebitsMinor || 0), 0);
  const totalSuggestedMatches = batches.reduce((sum, b) => sum + (b.matchedCount || 0), 0);
  const totalSettledCount = batches.reduce((sum, b) => sum + (b.settledCount || 0), 0);
  const totalUnmatchedCount = batches.reduce((sum, b) => sum + (b.unmatchedCount || 0), 0);
  const totalDuplicatesCount = batches.reduce((sum, b) => sum + (b.duplicateLinesCount || 0), 0);
  const pendingBatchesCount = batches.filter((b) => b.unmatchedCount > 0 || b.status === "PROCESSING").length;

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto">
      {/* Header & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-brand-500/10 border border-brand-500/20 text-brand-300">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
                Commercial Bank Reconciliation
              </h1>
              <p className="text-sm text-zinc-400">
                Phase 4.2 Automated Statement Ingestion, Duplicate Detection & Advisory Settlement Console
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={loadOverviewData}
            disabled={loading}
            className="border-zinc-700 hover:bg-zinc-800 text-zinc-300"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Link href="/admin/payments/reconciliation/batches">
            <Button variant="outline" size="sm" className="border-zinc-700 hover:bg-zinc-800 text-zinc-300">
              <Layers className="w-4 h-4 mr-2" />
              Batch Explorer
            </Button>
          </Link>

          {canVerify && (
            <Link href="/admin/payments/reconciliation/upload">
              <Button size="sm" className="bg-brand-600 hover:bg-brand-500 text-white shadow-lg shadow-brand-900/30">
                <Upload className="w-4 h-4 mr-2" />
                Upload Statement
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Advisory & Invariant Alert Banner */}
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-200/90 leading-relaxed space-y-1">
          <p className="font-semibold text-amber-300">
            Strict Advisory Settlement Invariant: Automated matching is strictly advisory.
          </p>
          <p>
            Confidence scores indicate heuristic similarity only. Automated ingestion never auto-settles bank transfers,
            deducts funds, or activates student course access. Explicit authorized staff review (
            <span className="font-mono text-amber-200">commerce.payments.verify</span>) is mandatory before any order is
            marked paid or fulfilled.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadOverviewData} className="text-rose-300 border-rose-500/30">
            Retry
          </Button>
        </div>
      )}

      {/* Metrics Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Batches */}
        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Statement Batches</span>
            <FileText className="w-4 h-4 text-brand-400" />
          </div>
          {loading ? (
            <Skeleton className="h-8 w-24 bg-zinc-800" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-zinc-100">{totalBatchesCount}</span>
              <span className="text-xs text-zinc-400">total imported</span>
            </div>
          )}
          <div className="text-[11px] text-zinc-500">
            {pendingBatchesCount} batch{pendingBatchesCount !== 1 ? "es" : ""} require reconciliation review
          </div>
        </Card>

        {/* Suggested Matches */}
        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Advisory Matches</span>
            <TrendingUp className="w-4 h-4 text-blue-400" />
          </div>
          {loading ? (
            <Skeleton className="h-8 w-24 bg-zinc-800" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-blue-400">{totalSuggestedMatches}</span>
              <span className="text-xs text-zinc-400">candidate orders</span>
            </div>
          )}
          <div className="text-[11px] text-zinc-500">
            High confidence candidates ready for human staff approval
          </div>
        </Card>

        {/* Confirmed Settlements */}
        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Confirmed Settlements</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          {loading ? (
            <Skeleton className="h-8 w-24 bg-zinc-800" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-emerald-400">{totalSettledCount}</span>
              <span className="text-xs text-zinc-400">lines settled</span>
            </div>
          )}
          <div className="text-[11px] text-zinc-500">
            Authoritatively approved via single settlement workflow
          </div>
        </Card>

        {/* Unmatched / Review Backlog */}
        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Unmatched Backlog</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          {loading ? (
            <Skeleton className="h-8 w-24 bg-zinc-800" />
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-amber-400">{totalUnmatchedCount}</span>
              <span className="text-xs text-zinc-400">lines</span>
            </div>
          )}
          <div className="text-[11px] text-zinc-500">
            {totalDuplicatesCount} detected statement duplicate{totalDuplicatesCount !== 1 ? "s" : ""}
          </div>
        </Card>
      </div>

      {/* Statement Financial Movement Note */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-4 border-zinc-800/80 bg-zinc-900/40 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs text-zinc-400 font-medium">Recent Imported Statement Credits</div>
            <div className="text-lg font-mono font-bold text-emerald-400">
              {Object.entries(creditsByCurrency).map(([cur, amount]) => formatMoney(amount, cur)).join(" | ") || formatMoney(0, "PKR")}
            </div>
          </div>
          <Badge variant="neutral" className="text-emerald-400 border-emerald-500/20 bg-emerald-500/5 text-[11px]">
            Inflow Lines
          </Badge>
        </Card>

        <Card className="p-4 border-zinc-800/80 bg-zinc-900/40 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-xs text-zinc-400 font-medium">Recent Imported Statement Debits / Fees</div>
            <div className="text-lg font-mono font-bold text-zinc-300">
              {Object.entries(debitsByCurrency).map(([cur, amount]) => formatMoney(amount, cur)).join(" | ") || formatMoney(0, "PKR")}
            </div>
          </div>
          <Badge variant="neutral" className="text-zinc-400 border-zinc-700 bg-zinc-800/40 text-[11px]">
            Outflow / Bank Charges
          </Badge>
        </Card>
      </div>

      {/* Recent Import Batches Table */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-200">Recent Statement Batches</h2>
            <p className="text-xs text-zinc-400">
              Audit log of parsed CSV and MT940 bank statements and processing status
            </p>
          </div>
          <Link
            href="/admin/payments/reconciliation/batches"
            className="text-xs text-brand-400 hover:text-brand-300 font-medium flex items-center gap-1"
          >
            View all batches
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <Card className="border-zinc-800 bg-zinc-900/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-900/90 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                <tr>
                  <th className="py-3 px-4">Statement File</th>
                  <th className="py-3 px-4">Bank Account</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4 text-right">Lines</th>
                  <th className="py-3 px-4 text-right">Credits Inflow</th>
                  <th className="py-3 px-4 text-center">Suggested</th>
                  <th className="py-3 px-4 text-center">Settled</th>
                  <th className="py-3 px-4 text-center">Duplicates</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Uploaded At</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={11} className="py-4 px-4">
                        <Skeleton className="h-6 w-full bg-zinc-800/60" />
                      </td>
                    </tr>
                  ))
                ) : batches.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-zinc-500">
                      <FileCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p className="text-sm font-medium">No bank statements uploaded yet</p>
                      <p className="text-xs text-zinc-600 mt-1">
                        Upload a CSV or MT940 file from your bank portal to begin automated matching.
                      </p>
                    </td>
                  </tr>
                ) : (
                  batches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-zinc-800/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-medium text-zinc-200 max-w-[220px] truncate" title={batch.filename}>
                        {batch.filename}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-zinc-200">{batch.bankName}</div>
                        {batch.bankAccountNickname && (
                          <div className="text-[10px] text-zinc-500">{batch.bankAccountNickname}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge
                          variant="neutral"
                          className={
                            batch.fileFormat === "MT940"
                              ? "text-purple-400 border-purple-500/20 bg-purple-500/10 text-[10px]"
                              : "text-blue-400 border-blue-500/20 bg-blue-500/10 text-[10px]"
                          }
                        >
                          {batch.fileFormat}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-medium text-zinc-200">
                        {batch.totalLines}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-emerald-400 font-medium">
                        {formatMoney(Number(batch.totalCreditsMinor || 0), batch.currency || "PKR")}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono">
                        {batch.matchedCount > 0 ? (
                          <span className="text-blue-400 font-semibold">{batch.matchedCount}</span>
                        ) : (
                          <span className="text-zinc-500">0</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono">
                        {batch.settledCount > 0 ? (
                          <span className="text-emerald-400 font-semibold">{batch.settledCount}</span>
                        ) : (
                          <span className="text-zinc-500">0</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center font-mono">
                        {batch.duplicateLinesCount > 0 ? (
                          <span className="text-amber-400 font-medium">{batch.duplicateLinesCount}</span>
                        ) : (
                          <span className="text-zinc-600">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <Badge
                          variant="neutral"
                          className={
                            batch.status === "COMPLETED"
                              ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-[10px]"
                              : batch.status === "PROCESSING"
                              ? "text-amber-400 border-amber-500/20 bg-amber-500/10 text-[10px]"
                              : "text-rose-400 border-rose-500/20 bg-rose-500/10 text-[10px]"
                          }
                        >
                          {batch.status}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right text-zinc-400 font-mono text-[11px]">
                        {new Date(batch.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Link href={`/admin/payments/reconciliation/batches/${batch.id}`}>
                          <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs text-brand-300 hover:text-brand-200">
                            Inspect
                            <ArrowRight className="w-3 h-3 ml-1" />
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* System Navigation Hub */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-zinc-800">
        <Link href="/admin/payments/reconciliation/upload" className="group">
          <Card className="p-4 border-zinc-800 bg-zinc-900/40 hover:border-brand-500/40 hover:bg-zinc-900/70 transition-all space-y-2">
            <div className="flex items-center justify-between text-zinc-200">
              <span className="text-sm font-semibold flex items-center gap-2">
                <Upload className="w-4 h-4 text-brand-400" />
                Statement Ingestion
              </span>
              <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-brand-400 transition-colors" />
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Upload bank statements with real-time SHA-256 duplicate detection, CSV preset auto-detection, and interactive preview.
            </p>
          </Card>
        </Link>

        <Link href="/admin/payments/dlq" className="group">
          <Card className="p-4 border-zinc-800 bg-zinc-900/40 hover:border-amber-500/40 hover:bg-zinc-900/70 transition-all space-y-2">
            <div className="flex items-center justify-between text-zinc-200">
              <span className="text-sm font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Dead-Letter Queue (DLQ)
              </span>
              <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-amber-400 transition-colors" />
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Inspect retry schedules, exponential backoff, worker lease status, quarantined jobs, and authorized manual resolution.
            </p>
          </Card>
        </Link>

        <Link href="/admin/payments" className="group">
          <Card className="p-4 border-zinc-800 bg-zinc-900/40 hover:border-emerald-500/40 hover:bg-zinc-900/70 transition-all space-y-2">
            <div className="flex items-center justify-between text-zinc-200">
              <span className="text-sm font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Orders & Settlements
              </span>
              <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-emerald-400 transition-colors" />
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Return to the primary payments console to review pending orders, bank account configuration, and wire transfers.
            </p>
          </Card>
        </Link>
      </div>
    </div>
  );
}
