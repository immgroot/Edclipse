"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  ShieldAlert,
  FileText,
  Trash2,
  Eye,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  HelpCircle,
  Cpu,
  ShieldCheck,
  Ban,
} from "lucide-react";
import { Button, Badge, Card, Modal, Input, Textarea, Skeleton } from "@/components/ui";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { PaymentDeadLetterJobDTO } from "@edclipse/contracts";

export default function DLQManagementPage() {
  const { hasCapability, isSuperAdmin } = useAdminPermissions();
  const canView = isSuperAdmin || hasCapability("commerce.payments.view") || hasCapability("commerce.payments.enter");
  const canVerify = isSuperAdmin || hasCapability("commerce.payments.verify");
  const canVoid = isSuperAdmin || hasCapability("commerce.payments.void");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [jobs, setJobs] = useState<PaymentDeadLetterJobDTO[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [selectedState, setSelectedState] = useState<string>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Inspect Modal State
  const [inspectedJob, setInspectedJob] = useState<PaymentDeadLetterJobDTO | null>(null);
  const [isFetchingDetail, setIsFetchingDetail] = useState(false);

  // Manual Resolve Modal State
  const [resolvingJob, setResolvingJob] = useState<PaymentDeadLetterJobDTO | null>(null);
  const [resolveNotes, setResolveNotes] = useState("");
  const [isSubmittingResolve, setIsSubmittingResolve] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Discard Modal State
  const [discardingJob, setDiscardingJob] = useState<PaymentDeadLetterJobDTO | null>(null);
  const [discardReason, setDiscardReason] = useState("");
  const [isSubmittingDiscard, setIsSubmittingDiscard] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  const loadDLQJobs = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      params.set("page", currentPage.toString());
      params.set("limit", "20");

      if (selectedState !== "ALL") params.set("state", selectedState);
      if (selectedCategory !== "ALL") params.set("category", selectedCategory);

      const res = await fetch(`/api/admin/payments/dlq?${params.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch DLQ jobs (${res.status})`);
      }

      const data = await res.json();
      setJobs(data.jobs || []);
      if (data.pagination) {
        setCurrentPage(data.pagination.page);
        setTotalPages(data.pagination.totalPages);
        setTotalCount(data.pagination.total);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load DLQ jobs.");
    } finally {
      setLoading(false);
    }
  }, [currentPage, selectedState, selectedCategory]);

  useEffect(() => {
    if (canView) {
      loadDLQJobs();
    }
  }, [canView, loadDLQJobs]);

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

  // Open inspection modal
  const handleInspect = async (job: PaymentDeadLetterJobDTO) => {
    try {
      setIsFetchingDetail(true);
      const res = await fetch(`/api/admin/payments/dlq?jobId=${job.id}`);
      if (res.ok) {
        const data = await res.json();
        const found = (data.jobs || []).find((j: any) => j.id === job.id);
        setInspectedJob(found || job);
      } else {
        setInspectedJob(job as any);
      }
    } catch {
      setInspectedJob(job as any);
    } finally {
      setIsFetchingDetail(false);
    }
  };

  // Execute manual resolution
  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingJob || !resolveNotes.trim() || isSubmittingResolve) return;

    try {
      setIsSubmittingResolve(true);
      setResolveError(null);

      const res = await fetch(`/api/admin/payments/dlq/${resolvingJob.id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolutionNotes: resolveNotes.trim() }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to manually resolve DLQ job.");
      }

      setActionSuccessMsg(`DLQ Job #${resolvingJob.id.substring(0, 8)} successfully resolved.`);
      setResolvingJob(null);
      setResolveNotes("");
      await loadDLQJobs();
    } catch (err: any) {
      setResolveError(err.message || "Failed to resolve job.");
    } finally {
      setIsSubmittingResolve(false);
    }
  };

  // Execute job discard
  const handleDiscardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discardingJob || !discardReason.trim() || isSubmittingDiscard) return;

    try {
      setIsSubmittingDiscard(true);
      setDiscardError(null);

      const res = await fetch(`/api/admin/payments/dlq/${discardingJob.id}/discard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: discardReason.trim() }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to discard DLQ job.");
      }

      setActionSuccessMsg(`DLQ Job #${discardingJob.id.substring(0, 8)} successfully discarded.`);
      setDiscardingJob(null);
      setDiscardReason("");
      await loadDLQJobs();
    } catch (err: any) {
      setDiscardError(err.message || "Failed to discard job.");
    } finally {
      setIsSubmittingDiscard(false);
    }
  };

  // Client-side search filtering
  const filteredJobs = jobs.filter((j) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      j.id.toLowerCase().includes(q) ||
      (j.orderNumber && j.orderNumber.toLowerCase().includes(q)) ||
      (j.errorCode && j.errorCode.toLowerCase().includes(q)) ||
      (j.lastError && j.lastError.toLowerCase().includes(q)) ||
      j.provider.toLowerCase().includes(q)
    );
  });

  // KPI aggregates
  const retryingCount = jobs.filter((j) => j.state === "RETRYING" || j.state === "PENDING").length;
  const quarantinedCount = jobs.filter((j) => j.state === "EXHAUSTED_QUARANTINED").length;
  const resolvedCount = jobs.filter((j) => j.state === "RESOLVED").length;
  const discardedCount = jobs.filter((j) => j.state === "DISCARDED").length;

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
            <span className="text-zinc-200">Dead-Letter Queue</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
            Payment Dead-Letter Queue (DLQ)
          </h1>
          <p className="text-sm text-zinc-400">
            Audit payment fulfillment failures, exponential backoff retries, worker lease recovery, and quarantine states
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={loadDLQJobs}
            disabled={loading}
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Link href="/admin/payments/reconciliation">
            <Button variant="outline" size="sm" className="border-zinc-700 text-zinc-300">
              Reconciliation Overview
            </Button>
          </Link>
        </div>
      </div>

      {/* Action Notification */}
      {actionSuccessMsg && (
        <Card className="p-4 border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between text-xs text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{actionSuccessMsg}</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setActionSuccessMsg(null)}
            className="text-emerald-300 hover:text-emerald-100 h-7 px-2"
          >
            Dismiss
          </Button>
        </Card>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadDLQJobs} className="text-rose-300 border-rose-500/30">
            Retry
          </Button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Active Retries</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-amber-400">{retryingCount}</span>
            <span className="text-xs text-zinc-400">scheduled</span>
          </div>
          <div className="text-[11px] text-zinc-500">Exponential backoff with randomized jitter</div>
        </Card>

        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Quarantined / Exhausted</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-rose-400">{quarantinedCount}</span>
            <span className="text-xs text-zinc-400">quarantined</span>
          </div>
          <div className="text-[11px] text-zinc-500">Exhausted retries or permanent rejections</div>
        </Card>

        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Resolved Jobs</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-emerald-400">{resolvedCount}</span>
            <span className="text-xs text-zinc-400">recovered</span>
          </div>
          <div className="text-[11px] text-zinc-500">Successfully fulfilled or manually cleared</div>
        </Card>

        <Card className="p-5 border-zinc-800 bg-zinc-900/60 space-y-2">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-medium uppercase tracking-wider">Discarded Jobs</span>
            <Ban className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-zinc-300">{discardedCount}</span>
            <span className="text-xs text-zinc-400">voided</span>
          </div>
          <div className="text-[11px] text-zinc-500">Permanently discarded by authorized staff</div>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <Card className="p-4 border-zinc-800 bg-zinc-900/60 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-500" />
            <input
              type="text"
              placeholder="Search by job ID, order #, error..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-brand-500/50"
            />
          </div>

          <div>
            <select
              value={selectedState}
              onChange={(e) => {
                setSelectedState(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All States</option>
              <option value="PENDING">PENDING</option>
              <option value="PROCESSING">PROCESSING</option>
              <option value="RETRYING">RETRYING</option>
              <option value="EXHAUSTED_QUARANTINED">EXHAUSTED / QUARANTINED</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="DISCARDED">DISCARDED</option>
            </select>
          </div>

          <div>
            <select
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full h-10 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-brand-500/50"
            >
              <option value="ALL">All Error Categories</option>
              <option value="TRANSIENT_INFRASTRUCTURE">Transient Infrastructure</option>
              <option value="CONCURRENCY_CONFLICT">Concurrency Conflict</option>
              <option value="BUSINESS_REJECTION">Business Rejection</option>
              <option value="UPSTREAM_PROVIDER">Upstream Provider</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Jobs Table */}
      <Card className="border-zinc-800 bg-zinc-900/60 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-300">
            <thead className="bg-zinc-900/90 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="py-3 px-3.5">Job ID</th>
                <th className="py-3 px-3.5">Type & Provider</th>
                <th className="py-3 px-3.5">Order</th>
                <th className="py-3 px-3.5 text-center">Attempts</th>
                <th className="py-3 px-3.5 text-center">State</th>
                <th className="py-3 px-3.5">Error Details</th>
                <th className="py-3 px-3.5">Next Retry</th>
                <th className="py-3 px-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={8} className="py-4 px-3.5">
                      <Skeleton className="h-6 w-full bg-zinc-800/60" />
                    </td>
                  </tr>
                ))
              ) : filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-zinc-500">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm font-medium">No dead-letter queue jobs found</p>
                    <p className="text-xs text-zinc-600 mt-1">
                      Payment processing pipeline is operating with zero active DLQ records.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3 px-3.5 font-mono text-zinc-300 font-medium">
                      #{job.id.substring(0, 8)}
                    </td>
                    <td className="py-3 px-3.5">
                      <div className="font-semibold text-zinc-200">{job.provider}</div>
                      <div className="text-[10px] text-zinc-500">{job.jobType}</div>
                    </td>
                    <td className="py-3 px-3.5 font-mono text-blue-300 text-[11px]">
                      {job.orderNumber || (job.orderId ? job.orderId.substring(0, 10) : "-")}
                    </td>
                    <td className="py-3 px-3.5 text-center font-mono">
                      <span className={job.attempts >= job.maxAttempts ? "text-rose-400 font-bold" : "text-zinc-300"}>
                        {job.attempts}
                      </span>
                      <span className="text-zinc-600"> / {job.maxAttempts}</span>
                    </td>
                    <td className="py-3 px-3.5 text-center">
                      <Badge
                        variant="neutral"
                        className={
                          job.state === "RESOLVED"
                            ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-[10px]"
                            : job.state === "EXHAUSTED_QUARANTINED"
                            ? "text-rose-400 border-rose-500/20 bg-rose-500/10 text-[10px]"
                            : job.state === "RETRYING"
                            ? "text-amber-400 border-amber-500/20 bg-amber-500/10 text-[10px]"
                            : job.state === "PROCESSING"
                            ? "text-blue-400 border-blue-500/20 bg-blue-500/10 text-[10px]"
                            : "text-zinc-400 border-zinc-700 bg-zinc-800/40 text-[10px]"
                        }
                      >
                        {job.state.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="py-3 px-3.5 max-w-[200px]">
                      <div className="font-mono text-zinc-200 text-[11px] truncate font-medium" title={job.errorCode || ""}>
                        {job.errorCode || "-"}
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate" title={job.lastError || ""}>
                        {job.lastError || "No diagnostic recorded"}
                      </div>
                    </td>
                    <td className="py-3 px-3.5 text-zinc-400 font-mono text-[11px]">
                      {job.nextRetryAt ? new Date(job.nextRetryAt).toLocaleTimeString() : "-"}
                    </td>
                    <td className="py-3 px-3.5 text-right space-x-1.5 whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleInspect(job)}
                        className="h-7 px-2 text-xs text-zinc-300 hover:text-zinc-100"
                        title="Inspect Sanitized Job Details"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" />
                        Inspect
                      </Button>

                      {canVerify && job.state !== "RESOLVED" && job.state !== "DISCARDED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setResolvingJob(job);
                            setResolveNotes("");
                            setResolveError(null);
                          }}
                          className="h-7 px-2 text-xs text-emerald-400 hover:text-emerald-300"
                          title="Manually Resolve Job"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                          Resolve
                        </Button>
                      )}

                      {canVoid && job.state !== "RESOLVED" && job.state !== "DISCARDED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDiscardingJob(job);
                            setDiscardReason("");
                            setDiscardError(null);
                          }}
                          className="h-7 px-2 text-xs text-rose-400 hover:text-rose-300"
                          title="Permanently Discard Job"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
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
              <span className="font-mono text-zinc-200">{totalPages}</span> ({totalCount} total jobs)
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

      {/* Inspect Sanitized Job Details Modal */}
      {inspectedJob && (
        <Modal
          isOpen={!!inspectedJob}
          onClose={() => setInspectedJob(null)}
          title={`DLQ Job Inspection: #${inspectedJob.id.substring(0, 10)}`}
          description="Sanitized Job Record: Displays unforgeable HMAC proof, error history, and worker retry parameters."
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-zinc-950 border border-zinc-800">
              <div>
                <span className="text-zinc-500 block text-[11px]">Provider</span>
                <span className="font-semibold text-zinc-200">{inspectedJob.provider}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Job Type</span>
                <span className="font-semibold text-zinc-200">{inspectedJob.jobType}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Status</span>
                <Badge variant="neutral" className="text-[10px]">
                  {inspectedJob.state}
                </Badge>
              </div>
              <div>
                <span className="text-zinc-500 block text-[11px]">Attempts / Max</span>
                <span className="font-mono font-semibold text-zinc-200">
                  {inspectedJob.attempts} / {inspectedJob.maxAttempts}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-zinc-400 font-semibold uppercase tracking-wider text-[11px]">
                Last Recorded Diagnostic Error
              </span>
              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-rose-300 break-all leading-relaxed">
                [{inspectedJob.errorCode || "UNKNOWN"}] {inspectedJob.lastError || "No diagnostic text"}
              </div>
            </div>

            {inspectedJob.diagnosticMetadata && (
              <div className="space-y-1">
                <span className="text-zinc-400 font-semibold uppercase tracking-wider text-[11px]">
                  Sanitized Diagnostic Metadata
                </span>
                <pre className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-[11px] text-zinc-300 overflow-x-auto max-h-48">
                  {JSON.stringify(inspectedJob.diagnosticMetadata, null, 2)}
                </pre>
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-zinc-800">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setInspectedJob(null)}
                className="border-zinc-700 text-zinc-300"
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Manual Resolution Modal */}
      {resolvingJob && (
        <Modal
          isOpen={!!resolvingJob}
          onClose={() => setResolvingJob(null)}
          title={`Manual Resolution: #${resolvingJob.id.substring(0, 10)}`}
          description="Authoritative staff action: Marks job RESOLVED and closes the DLQ incident with mandatory review notes."
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleResolveSubmit} className="space-y-4">
            {resolveError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                {resolveError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300 block uppercase tracking-wider">
                Resolution Notes <span className="text-brand-400">*</span>
              </label>
              <Textarea
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
                placeholder="Explain the operational resolution (e.g. verified external transaction, settled manually via order console)..."
                rows={3}
                required
                className="bg-zinc-950 border-zinc-800 text-xs"
              />
              <p className="text-[11px] text-zinc-500">
                Recorded permanently in the platform audit log under your staff ID.
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setResolvingJob(null)}
                className="border-zinc-700 text-zinc-300"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!resolveNotes.trim() || isSubmittingResolve}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                {isSubmittingResolve ? "Resolving..." : "Confirm Resolution"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Discard Modal */}
      {discardingJob && (
        <Modal
          isOpen={!!discardingJob}
          onClose={() => setDiscardingJob(null)}
          title={`Permanently Discard DLQ Job: #${discardingJob.id.substring(0, 10)}`}
          description="Caution: Discarding halts all further retries for this job. Requires commerce.payments.void capability."
          maxWidth="max-w-xl"
        >
          <form onSubmit={handleDiscardSubmit} className="space-y-4">
            {discardError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                {discardError}
              </div>
            )}

            <div className="p-3 rounded-lg border border-rose-500/20 bg-rose-500/5 text-xs text-rose-300">
              This action will mark the job DISCARDED and cancel future automatic retry schedules.
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-300 block uppercase tracking-wider">
                Discard Reason <span className="text-rose-400">*</span>
              </label>
              <Textarea
                value={discardReason}
                onChange={(e) => setDiscardReason(e.target.value)}
                placeholder="Reason for discarding this dead-letter job (e.g. invalid test webhook, fraudulent transaction)..."
                rows={3}
                required
                className="bg-zinc-950 border-zinc-800 text-xs"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDiscardingJob(null)}
                className="border-zinc-700 text-zinc-300"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!discardReason.trim() || isSubmittingDiscard}
                className="bg-rose-600 hover:bg-rose-500 text-white font-medium"
              >
                <Trash2 className="w-4 h-4 mr-1.5" />
                {isSubmittingDiscard ? "Discarding..." : "Confirm Discard"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
