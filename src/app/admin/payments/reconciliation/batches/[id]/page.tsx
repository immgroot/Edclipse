"use client";

import React, { useState, useEffect, useCallback, use } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Calendar,
  Layers,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  TrendingUp,
  ArrowRight,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Info,
  DollarSign,
  AlertCircle,
} from "lucide-react";
import { Button, Badge, Card, Skeleton } from "@/components/ui";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { formatMoney } from "@/lib/payments/regional";
import {
  ReconciliationBatchSummaryDTO,
  ReconciliationLineDTO,
} from "@edclipse/contracts";

export default function BatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const batchId = resolvedParams.id;

  const { hasCapability, isSuperAdmin } = useAdminPermissions();
  const canView = isSuperAdmin || hasCapability("commerce.payments.view") || hasCapability("commerce.payments.enter");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [batch, setBatch] = useState<ReconciliationBatchSummaryDTO | null>(null);
  const [lines, setLines] = useState<ReconciliationLineDTO[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLinesCount, setTotalLinesCount] = useState(0);

  const [selectedDirection, setSelectedDirection] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedTier, setSelectedTier] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const loadBatchData = useCallback(async () => {
    if (!batchId) return;
    try {
      setLoading(true);
      setError(null);

      const queryParams = new URLSearchParams();
      queryParams.set("page", currentPage.toString());
      queryParams.set("limit", "20");

      if (selectedDirection !== "ALL") queryParams.set("direction", selectedDirection);
      if (selectedStatus !== "ALL") queryParams.set("status", selectedStatus);
      if (selectedTier !== "ALL") queryParams.set("tier", selectedTier);

      const res = await fetch(`/api/admin/payments/reconciliation/batches/${batchId}?${queryParams.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch batch (${res.status})`);
      }

      const data = await res.json();
      setBatch(data.batch || null);
      setLines(data.lines || []);
      if (data.pagination) {
        setCurrentPage(data.pagination.page);
        setTotalPages(data.pagination.totalPages);
        setTotalLinesCount(data.pagination.total);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load statement batch detail.");
    } finally {
      setLoading(false);
    }
  }, [batchId, currentPage, selectedDirection, selectedStatus, selectedTier]);

  useEffect(() => {
    if (canView) {
      loadBatchData();
    }
  }, [canView, loadBatchData]);

  if (!canView) {
    return (
      <div className="p-8 max-w-4xl mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-zinc-100">Access Restricted</h1>
        <p className="text-sm text-zinc-400">
          Required capability: <code className="text-brand-300 font-mono">commerce.payments.view</code>.
        </p>
      </div>
    );
  }

  // Client-side search filtering by narrative or reference
  const filteredLines = lines.filter((l) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      l.rawNarrative.toLowerCase().includes(q) ||
      (l.extractedReference && l.extractedReference.toLowerCase().includes(q)) ||
      (l.bankTransactionId && l.bankTransactionId.toLowerCase().includes(q)) ||
      (l.suggestedOrderNumber && l.suggestedOrderNumber.toLowerCase().includes(q))
    );
  });

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
            <Link href="/admin/payments/reconciliation" className="hover:text-zinc-200">
              Reconciliation
            </Link>
            <span>/</span>
            <Link href="/admin/payments/reconciliation/batches" className="hover:text-zinc-200">
              Batches
            </Link>
            <span>/</span>
            <span className="text-zinc-200 font-mono">Batch #{batchId.substring(0, 8)}...</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-3">
            <FileText className="w-6 h-6 text-brand-400" />
            {batch ? batch.filename : "Statement Batch Detail"}
          </h1>
          <p className="text-sm text-zinc-400">
            Audit normalized transaction lines, fingerprint tiers, advisory matches, and manual settlements
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={loadBatchData}
            disabled={loading}
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Link href="/admin/payments/reconciliation/batches">
            <Button variant="outline" size="sm" className="border-zinc-700 text-zinc-300">
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              All Batches
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadBatchData} className="text-rose-300 border-rose-500/30">
            Retry
          </Button>
        </div>
      )}

      {/* Batch Summary Header Cards */}
      {batch && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider block">
              Bank Account & Format
            </span>
            <div className="font-semibold text-sm text-zinc-100">{batch.bankName}</div>
            <div className="flex items-center gap-2 pt-1">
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
              <span className="text-[11px] font-mono text-zinc-400">{batch.currency}</span>
            </div>
          </Card>

          <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider block">
              Credits Inflow (Movement)
            </span>
            <div className="text-xl font-bold font-mono text-emerald-400">
              {formatMoney(Number(batch.totalCreditsMinor || 0), batch.currency)}
            </div>
            <div className="text-[11px] text-zinc-500">
              Debits: {formatMoney(Number(batch.totalDebitsMinor || 0), batch.currency)}
            </div>
          </Card>

          <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider block">
              Matching & Settlement
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-xl font-bold font-mono text-blue-400">{batch.matchedCount}</span>
              <span className="text-xs text-zinc-400">suggested</span>
              <span className="text-zinc-600">/</span>
              <span className="text-xl font-bold font-mono text-emerald-400">{batch.settledCount}</span>
              <span className="text-xs text-zinc-400">settled</span>
            </div>
            <div className="text-[11px] text-zinc-500">
              {batch.unmatchedCount} unmatched lines remaining
            </div>
          </Card>

          <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider block">
              Integrity & Fingerprint
            </span>
            <div className="text-[11px] font-mono text-zinc-300 truncate" title={batch.fileChecksum}>
              SHA: {batch.fileChecksum.substring(0, 16)}...
            </div>
            <div className="text-[11px] text-zinc-400">
              Duplicates: <span className="font-mono font-medium text-amber-400">{batch.duplicateLinesCount}</span>
            </div>
          </Card>
        </div>
      )}

      {/* Filter and Search Bar */}
      <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          {/* Search narrative */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-500" />
            <input
              type="text"
              placeholder="Search narrative, reference, order..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-brand-500/50"
            />
          </div>

          {/* Direction Filter */}
          <div>
            <select
              value={selectedDirection}
              onChange={(e) => {
                setSelectedDirection(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All Directions (CR & DR)</option>
              <option value="CREDIT">Credits Inflow (CREDIT)</option>
              <option value="DEBIT">Debits Outflow (DEBIT)</option>
            </select>
          </div>

          {/* Review Status Filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All Review Statuses</option>
              <option value="SUGGESTED">SUGGESTED MATCH</option>
              <option value="MANUALLY_MATCHED">MANUALLY MATCHED</option>
              <option value="SETTLED">SETTLED</option>
              <option value="UNMATCHED">UNMATCHED</option>
              <option value="DUPLICATE">DUPLICATE</option>
              <option value="AMBIGUOUS_DUPLICATE">AMBIGUOUS DUPLICATE</option>
              <option value="IGNORED">IGNORED</option>
            </select>
          </div>

          {/* Fingerprint Tier Filter */}
          <div>
            <select
              value={selectedTier}
              onChange={(e) => {
                setSelectedTier(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All Fingerprint Tiers</option>
              <option value="AUTHORITATIVE_TXID">Tier 1: Authoritative TxID</option>
              <option value="BALANCE_CONTINUITY">Tier 2: Balance Continuity</option>
              <option value="AMBIGUOUS">Tier 3: Ambiguous Fallback</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Transactions Table */}
      <Card className="border-zinc-800 bg-zinc-900/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-300">
            <thead className="bg-zinc-900/90 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-3 px-3.5">#</th>
                <th className="py-3 px-3.5">Booking Date</th>
                <th className="py-3 px-3.5">Dir</th>
                <th className="py-3 px-3.5 text-right">Amount</th>
                <th className="py-3 px-3.5">Fingerprint Tier</th>
                <th className="py-3 px-3.5">Raw Narrative</th>
                <th className="py-3 px-3.5">Bank Ref</th>
                <th className="py-3 px-3.5">Advisory Match</th>
                <th className="py-3 px-3.5 text-center">Status</th>
                <th className="py-3 px-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={10} className="py-4 px-3.5">
                      <Skeleton className="h-6 w-full bg-zinc-800/60" />
                    </td>
                  </tr>
                ))
              ) : filteredLines.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-zinc-500">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm font-medium">No matching transactions in this batch</p>
                    <p className="text-xs text-zinc-600 mt-1">Try resetting the filter criteria above.</p>
                  </td>
                </tr>
              ) : (
                filteredLines.map((line) => (
                  <tr key={line.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3 px-3.5 font-mono text-zinc-500 text-[11px]">
                      {line.lineNumber}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-zinc-300 text-[11px]">
                      {new Date(line.bookingDate).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3.5">
                      <Badge
                        variant="neutral"
                        className={
                          line.direction === "CREDIT"
                            ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-[10px]"
                            : "text-zinc-400 border-zinc-700 bg-zinc-800/40 text-[10px]"
                        }
                      >
                        {line.direction}
                      </Badge>
                    </td>
                    <td className="py-3 px-3.5 text-right font-mono font-medium text-zinc-200">
                      {formatMoney(Number(line.amountMinor), line.currency)}
                    </td>
                    <td className="py-3 px-3.5">
                      <Badge
                        variant="neutral"
                        className={
                          line.fingerprintType === "AUTHORITATIVE_TXID"
                            ? "text-purple-400 border-purple-500/20 bg-purple-500/10 text-[9px]"
                            : line.fingerprintType === "BALANCE_CONTINUITY"
                            ? "text-blue-400 border-blue-500/20 bg-blue-500/10 text-[9px]"
                            : "text-amber-400 border-amber-500/20 bg-amber-500/10 text-[9px]"
                        }
                      >
                        {line.fingerprintType.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="py-3 px-3.5 max-w-[220px] truncate text-zinc-400" title={line.rawNarrative}>
                      {line.rawNarrative}
                    </td>
                    <td className="py-3 px-3.5 font-mono text-zinc-300 text-[11px]">
                      {line.extractedReference || line.bankTransactionId || "-"}
                    </td>
                    <td className="py-3 px-3.5">
                      {line.suggestedOrderId ? (
                        <div>
                          <div className="font-mono text-blue-300 text-[11px] font-medium flex items-center gap-1">
                            {line.suggestedOrderNumber || line.suggestedOrderId.substring(0, 10)}
                            {line.matchConfidence !== null && (
                              <Badge variant="neutral" className="text-blue-400 border-blue-500/20 bg-blue-500/10 text-[9px] py-0 px-1">
                                {line.matchConfidence}%
                              </Badge>
                            )}
                          </div>
                          {line.suggestedOrderCustomerName && (
                            <div className="text-[10px] text-zinc-500 truncate max-w-[140px]">
                              {line.suggestedOrderCustomerName}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-zinc-600 text-[11px]">No suggestion</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-center">
                      <Badge
                        variant="neutral"
                        className={
                          line.status === "SETTLED"
                            ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-[10px]"
                            : line.status === "SUGGESTED"
                            ? "text-blue-400 border-blue-500/20 bg-blue-500/10 text-[10px]"
                            : line.status === "AMBIGUOUS_DUPLICATE"
                            ? "text-amber-400 border-amber-500/20 bg-amber-500/10 text-[10px]"
                            : "text-zinc-400 border-zinc-700 bg-zinc-800/40 text-[10px]"
                        }
                      >
                        {line.status.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="py-3 px-3.5 text-right">
                      <Link href={`/admin/payments/reconciliation/lines/${line.id}`}>
                        <Button variant="ghost" size="sm" className="h-7 px-2.5 text-xs text-brand-300 hover:text-brand-200">
                          {line.status === "SUGGESTED" ? "Review Match" : "Inspect"}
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

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-800 bg-zinc-950/40 text-xs text-zinc-400">
            <div>
              Showing page <span className="font-mono text-zinc-200">{currentPage}</span> of{" "}
              <span className="font-mono text-zinc-200">{totalPages}</span> ({totalLinesCount} total lines)
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage <= 1 || loading}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-8 border-zinc-800 text-zinc-300"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages || loading}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 border-zinc-800 text-zinc-300"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
