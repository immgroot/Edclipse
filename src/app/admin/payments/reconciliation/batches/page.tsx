"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Layers,
  Search,
  Filter,
  RefreshCw,
  Building2,
  Calendar,
  ArrowRight,
  Upload,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  AlertCircle,
} from "lucide-react";
import { Button, Badge, Card, Input, Skeleton } from "@/components/ui";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { formatMoney } from "@/lib/payments/regional";
import { ReconciliationBatchSummaryDTO } from "@edclipse/contracts";

export default function BatchExplorerPage() {
  const { hasCapability, isSuperAdmin } = useAdminPermissions();
  const canView = isSuperAdmin || hasCapability("commerce.payments.view") || hasCapability("commerce.payments.enter");
  const canVerify = isSuperAdmin || hasCapability("commerce.payments.verify");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [batches, setBatches] = useState<ReconciliationBatchSummaryDTO[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>("ALL");
  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; bankName: string; nickname: string | null }>>([]);
  const [searchTerm, setSearchTerm] = useState("");

  // Load bank accounts filter
  useEffect(() => {
    async function loadAccounts() {
      try {
        const res = await fetch("/api/admin/payments/bank-accounts");
        if (res.ok) {
          const data = await res.json();
          setBankAccounts(data.accounts || []);
        }
      } catch (err) {
        console.error("Failed to load accounts for filter:", err);
      }
    }
    loadAccounts();
  }, []);

  const loadBatches = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      params.set("page", currentPage.toString());
      params.set("limit", "15");

      if (selectedStatus !== "ALL") {
        params.set("status", selectedStatus);
      }
      if (selectedBankAccountId !== "ALL") {
        params.set("bankAccountId", selectedBankAccountId);
      }

      const res = await fetch(`/api/admin/payments/reconciliation/batches?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch batches (${res.status})`);
      }

      const data = await res.json();
      setBatches(data.batches || []);
      if (data.pagination) {
        setCurrentPage(data.pagination.page);
        setTotalPages(data.pagination.totalPages);
        setTotalCount(data.pagination.total);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load reconciliation batches.");
    } finally {
      setLoading(false);
    }
  }, [currentPage, selectedStatus, selectedBankAccountId]);

  useEffect(() => {
    if (canView) {
      loadBatches();
    }
  }, [canView, loadBatches]);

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

  // Client-side search filtering by filename
  const filteredBatches = batches.filter((b) => {
    if (!searchTerm.trim()) return true;
    return b.filename.toLowerCase().includes(searchTerm.toLowerCase());
  });

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
            <Link href="/admin/payments/reconciliation" className="hover:text-zinc-200">
              Reconciliation
            </Link>
            <span>/</span>
            <span className="text-zinc-200">Batch Explorer</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-3">
            <Layers className="w-6 h-6 text-brand-400" />
            Statement Batch Explorer
          </h1>
          <p className="text-sm text-zinc-400">
            Browse, filter, and audit all imported bank statements across corporate accounts
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={loadBatches}
            disabled={loading}
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {canVerify && (
            <Link href="/admin/payments/reconciliation/upload">
              <Button size="sm" className="bg-brand-600 hover:bg-brand-500 text-white font-medium">
                <Upload className="w-4 h-4 mr-2" />
                Upload Statement
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Search by filename */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-500" />
            <input
              type="text"
              placeholder="Search by statement filename..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-brand-500/50"
            />
          </div>

          {/* Bank Account Selector */}
          <div>
            <select
              value={selectedBankAccountId}
              onChange={(e) => {
                setSelectedBankAccountId(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All Bank Accounts</option>
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.bankName} {acc.nickname ? `(${acc.nickname})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={selectedStatus}
              onChange={(e) => {
                setSelectedStatus(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All Processing Statuses</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="FAILED">FAILED</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Error Callout */}
      {error && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadBatches} className="text-rose-300 border-rose-500/30">
            Retry
          </Button>
        </div>
      )}

      {/* Batches Table */}
      <Card className="border-zinc-800 bg-zinc-900/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-300">
            <thead className="bg-zinc-900/90 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-3 px-4">Statement File</th>
                <th className="py-3 px-4">Bank Account</th>
                <th className="py-3 px-4">Format</th>
                <th className="py-3 px-4">Date Range</th>
                <th className="py-3 px-4 text-right">Lines</th>
                <th className="py-3 px-4 text-right">Total Inflow</th>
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
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={12} className="py-4 px-4">
                      <Skeleton className="h-6 w-full bg-zinc-800/60" />
                    </td>
                  </tr>
                ))
              ) : filteredBatches.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-zinc-500">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm font-medium">No matching statement batches found</p>
                    <p className="text-xs text-zinc-600 mt-1">
                      Try adjusting your search terms or filters above.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredBatches.map((batch) => (
                  <tr key={batch.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-medium text-zinc-200 max-w-[200px] truncate" title={batch.filename}>
                        {batch.filename}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500 truncate" title={batch.fileChecksum}>
                        SHA: {batch.fileChecksum.substring(0, 8)}...
                      </div>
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
                    <td className="py-3.5 px-4 font-mono text-zinc-400 text-[11px]">
                      {batch.statementStartDate && batch.statementEndDate
                        ? `${new Date(batch.statementStartDate).toLocaleDateString()} — ${new Date(
                            batch.statementEndDate
                          ).toLocaleDateString()}`
                        : "Full Range"}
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

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-800 bg-zinc-950/40 text-xs text-zinc-400">
            <div>
              Showing page <span className="font-mono text-zinc-200">{currentPage}</span> of{" "}
              <span className="font-mono text-zinc-200">{totalPages}</span> ({totalCount} total batches)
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
