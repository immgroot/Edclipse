import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  AlertTriangle,
  RefreshCw,
  Search,
  CheckCircle2,
  X,
} from "lucide-react";
import { DesktopSession } from "../types";
import type { PaymentDeadLetterJobDTO } from "@edclipse/contracts";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  fetchDLQJobs,
  resolveDLQJob,
  discardDLQJob,
} from "../services/desktopPayments";

export interface DLQManagerViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

export const DLQManagerView: React.FC<DLQManagerViewProps> = ({
  session,
  onNavigateHome,
}) => {
  const isSuper = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin
  );

  const canView = Boolean(isSuper || session?.capabilities?.["commerce.payments.view"]);
  const canVerify = Boolean(isSuper || session?.capabilities?.["commerce.payments.verify"]);
  const canVoid = Boolean(isSuper || session?.capabilities?.["commerce.payments.void"]);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [jobs, setJobs] = useState<PaymentDeadLetterJobDTO[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  const [selectedState, setSelectedState] = useState<string>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Inspect Modal
  const [inspectedJob, setInspectedJob] = useState<PaymentDeadLetterJobDTO | null>(null);

  // Manual Resolve Modal
  const [resolvingJob, setResolvingJob] = useState<PaymentDeadLetterJobDTO | null>(null);
  const [resolveNotes, setResolveNotes] = useState<string>("");
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [resolveError, setResolveError] = useState<string | null>(null);

  // Discard Modal
  const [discardingJob, setDiscardingJob] = useState<PaymentDeadLetterJobDTO | null>(null);
  const [discardReason, setDiscardReason] = useState<string>("");
  const [isDiscarding, setIsDiscarding] = useState<boolean>(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const [actionSuccessNotice, setActionSuccessNotice] = useState<string | null>(null);

  // Account-Switch Isolation
  const currentUserIdRef = useRef<string | null>(session?.user?.id || null);

  useEffect(() => {
    if (session?.user?.id !== currentUserIdRef.current) {
      currentUserIdRef.current = session?.user?.id || null;
      setJobs([]);
      setInspectedJob(null);
      setResolvingJob(null);
      setDiscardingJob(null);
      setActionSuccessNotice(null);
    }
  }, [session?.user?.id]);

  const loadJobsData = useCallback(async () => {
    if (!session || !canView) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetchDLQJobs(session, {
        page: currentPage,
        limit: 20,
        state: selectedState,
        category: selectedCategory,
      });
      if (session?.user?.id !== currentUserIdRef.current) {
        return;
      }
      if (res.success) {
        setJobs(res.jobs || []);
        if (res.pagination) {
          setCurrentPage(res.pagination.page);
          setTotalPages(res.pagination.totalPages);
          setTotalCount(res.pagination.total);
        }
      }
    } catch (err: any) {
      setError(err.message || "Failed to load DLQ jobs.");
    } finally {
      setLoading(false);
    }
  }, [session, canView, currentPage, selectedState, selectedCategory]);

  useEffect(() => {
    if (canView) {
      loadJobsData();
    }
  }, [canView, loadJobsData]);

  // Execute manual resolution
  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !resolvingJob || !resolveNotes.trim() || isResolving) return;

    try {
      setIsResolving(true);
      setResolveError(null);
      const res = await resolveDLQJob(session, resolvingJob.id, resolveNotes.trim());
      if (res.success) {
        setActionSuccessNotice(`Job #${resolvingJob.id.substring(0, 8)} manually resolved.`);
        setResolvingJob(null);
        setResolveNotes("");
        await loadJobsData();
      }
    } catch (err: any) {
      setResolveError(err.message || "Failed to resolve job.");
    } finally {
      setIsResolving(false);
    }
  };

  // Execute job discard
  const handleDiscardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !discardingJob || !discardReason.trim() || isDiscarding) return;

    try {
      setIsDiscarding(true);
      setDiscardError(null);
      const res = await discardDLQJob(session, discardingJob.id, discardReason.trim());
      if (res.success) {
        setActionSuccessNotice(`Job #${discardingJob.id.substring(0, 8)} discarded.`);
        setDiscardingJob(null);
        setDiscardReason("");
        await loadJobsData();
      }
    } catch (err: any) {
      setDiscardError(err.message || "Failed to discard job.");
    } finally {
      setIsDiscarding(false);
    }
  };

  if (!canView) {
    return (
      <PermissionDeniedState
        requiredCapability="commerce.payments.view"
        moduleName="Dead-Letter Queue"
        onBack={onNavigateHome}
      />
    );
  }

  // Client search filtering
  const filteredJobs = jobs.filter((j) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      j.id.toLowerCase().includes(q) ||
      (j.orderNumber && j.orderNumber.toLowerCase().includes(q)) ||
      (j.errorCode && j.errorCode.toLowerCase().includes(q)) ||
      j.provider.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-surface-primary overflow-y-auto">
      {/* Top Header Bar */}
      <div className="px-6 py-4 border-b border-border-subtle bg-surface-secondary/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-content-tertiary mb-1">
            <span>Administration</span>
            <span>/</span>
            <span className="text-content-primary">Dead-Letter Queue</span>
          </div>
          <div className="text-[11px] text-content-tertiary mb-1">Total Jobs: {totalCount} | Page {currentPage} of {totalPages}</div>
          <h1 className="text-xl font-bold tracking-tight text-content-primary flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
            Payment Dead-Letter Queue (DLQ)
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={loadJobsData} className="h-8 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="p-6 space-y-6 max-w-7xl">
        {error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
            {error}
          </div>
        )}

        {actionSuccessNotice && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionSuccessNotice}</span>
            </div>
            <button onClick={() => setActionSuccessNotice(null)} className="text-emerald-400 hover:text-emerald-200">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Filters */}
        <div className="p-4 rounded-xl border border-border-subtle bg-surface-secondary flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-content-tertiary" />
            <input
              type="text"
              placeholder="Search by job ID, order #, error..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-surface-primary border border-border-subtle text-xs text-content-primary placeholder:text-content-tertiary focus:outline-none focus:border-brand"
            />
          </div>

          <select
            value={selectedState}
            onChange={(e) => {
              setSelectedState(e.target.value);
              setCurrentPage(1);
            }}
            className="h-9 px-3 rounded-lg bg-surface-primary border border-border-subtle text-xs text-content-primary focus:outline-none focus:border-brand"
          >
            <option value="ALL">All States</option>
            <option value="RETRYING">RETRYING</option>
            <option value="EXHAUSTED_QUARANTINED">QUARANTINED</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="DISCARDED">DISCARDED</option>
          </select>

          <select
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setCurrentPage(1);
            }}
            className="h-9 px-3 rounded-lg bg-surface-primary border border-border-subtle text-xs text-content-primary focus:outline-none focus:border-brand"
          >
            <option value="ALL">All Error Categories</option>
            <option value="TRANSIENT_INFRASTRUCTURE">Transient Infrastructure</option>
            <option value="CONCURRENCY_CONFLICT">Concurrency Conflict</option>
            <option value="BUSINESS_REJECTION">Business Rejection</option>
          </select>
        </div>

        {/* Jobs Table */}
        <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-secondary">
          <table className="w-full text-left text-xs text-content-secondary">
            <thead className="bg-surface-tertiary text-[11px] font-semibold uppercase text-content-tertiary border-b border-border-subtle">
              <tr>
                <th className="py-2.5 px-3">Job ID</th>
                <th className="py-2.5 px-3">Provider</th>
                <th className="py-2.5 px-3">Order</th>
                <th className="py-2.5 px-3 text-center">Attempts</th>
                <th className="py-2.5 px-3 text-center">State</th>
                <th className="py-2.5 px-3">Diagnostic Error</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-content-tertiary">
                    Loading dead-letter jobs...
                  </td>
                </tr>
              ) : filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-content-tertiary">
                    Zero dead-letter jobs matching criteria.
                  </td>
                </tr>
              ) : (
                filteredJobs.map((j) => (
                  <tr key={j.id} className="hover:bg-surface-tertiary/40">
                    <td className="py-2.5 px-3 font-mono text-content-primary font-medium">
                      #{j.id.substring(0, 8)}
                    </td>
                    <td className="py-2.5 px-3">{j.provider}</td>
                    <td className="py-2.5 px-3 font-mono text-blue-400">
                      {j.orderNumber || (j.orderId ? j.orderId.substring(0, 8) : "-")}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">
                      {j.attempts} / {j.maxAttempts}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <Badge size="sm">{j.state}</Badge>
                    </td>
                    <td className="py-2.5 px-3 max-w-[220px] truncate text-content-tertiary" title={j.lastError || ""}>
                      {j.errorCode ? `[${j.errorCode}] ` : ""}
                      {j.lastError || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setInspectedJob(j)}
                        className="h-6 px-2 text-xs"
                      >
                        Inspect
                      </Button>

                      {canVerify && j.state !== "RESOLVED" && j.state !== "DISCARDED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setResolvingJob(j);
                            setResolveNotes("");
                            setResolveError(null);
                          }}
                          className="h-6 px-2 text-xs text-emerald-400 hover:text-emerald-300"
                        >
                          Resolve
                        </Button>
                      )}

                      {canVoid && j.state !== "RESOLVED" && j.state !== "DISCARDED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDiscardingJob(j);
                            setDiscardReason("");
                            setDiscardError(null);
                          }}
                          className="h-6 px-2 text-xs text-rose-400 hover:text-rose-300"
                        >
                          Discard
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Modal */}
      {inspectedJob && (
        <Modal
          isOpen={!!inspectedJob}
          onClose={() => setInspectedJob(null)}
          title={`Job Inspection: #${inspectedJob.id.substring(0, 10)}`}
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-surface-tertiary border border-border-subtle">
              <div>
                <span className="text-content-tertiary block text-[10px]">Provider</span>
                <span className="font-semibold text-content-primary">{inspectedJob.provider}</span>
              </div>
              <div>
                <span className="text-content-tertiary block text-[10px]">Attempts</span>
                <span className="font-mono text-content-primary">
                  {inspectedJob.attempts} / {inspectedJob.maxAttempts}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-content-tertiary block font-semibold uppercase text-[10px]">
                Diagnostic Error
              </span>
              <div className="p-2.5 rounded-lg bg-surface-tertiary border border-border-subtle font-mono text-rose-400 break-all">
                [{inspectedJob.errorCode || "UNKNOWN"}] {inspectedJob.lastError || "No diagnostic"}
              </div>
            </div>

            {inspectedJob.diagnosticMetadata && (
              <div className="space-y-1">
                <span className="text-content-tertiary block font-semibold uppercase text-[10px]">
                  Sanitized Diagnostic Metadata
                </span>
                <pre className="p-2.5 rounded-lg bg-surface-tertiary border border-border-subtle font-mono text-[10px] text-content-secondary overflow-x-auto max-h-36">
                  {JSON.stringify(inspectedJob.diagnosticMetadata, null, 2)}
                </pre>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button size="sm" variant="outline" onClick={() => setInspectedJob(null)}>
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
          title={`Resolve Job: #${resolvingJob.id.substring(0, 8)}`}
        >
          <form onSubmit={handleResolveSubmit} className="space-y-3 text-xs">
            {resolveError && (
              <div className="p-2 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20">
                {resolveError}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-content-tertiary block font-semibold uppercase text-[10px]">
                Resolution Notes <span className="text-brand">*</span>
              </label>
              <textarea
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
                placeholder="Explain the manual operational resolution..."
                rows={3}
                required
                className="w-full p-2 rounded-lg bg-surface-primary border border-border-subtle text-xs text-content-primary focus:outline-none focus:border-brand"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setResolvingJob(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!resolveNotes.trim() || isResolving}>
                {isResolving ? "Resolving..." : "Confirm Resolution"}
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
          title={`Discard Job: #${discardingJob.id.substring(0, 8)}`}
        >
          <form onSubmit={handleDiscardSubmit} className="space-y-3 text-xs">
            {discardError && (
              <div className="p-2 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20">
                {discardError}
              </div>
            )}
            <div className="p-2 rounded bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[11px]">
              This will mark the job DISCARDED and cancel future automatic retry schedules.
            </div>
            <div className="space-y-1">
              <label className="text-content-tertiary block font-semibold uppercase text-[10px]">
                Discard Reason <span className="text-brand">*</span>
              </label>
              <textarea
                value={discardReason}
                onChange={(e) => setDiscardReason(e.target.value)}
                placeholder="Reason for discarding this job..."
                rows={3}
                required
                className="w-full p-2 rounded-lg bg-surface-primary border border-border-subtle text-xs text-content-primary focus:outline-none focus:border-brand"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDiscardingJob(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!discardReason.trim() || isDiscarding}>
                {isDiscarding ? "Discarding..." : "Confirm Discard"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
