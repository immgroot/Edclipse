import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Building2,
  Upload,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  ArrowRight,
  X,
} from "lucide-react";
import {
  DesktopSession,
  BankAccountRecordDTO,
} from "../types";
import type {
  ReconciliationBatchSummaryDTO,
  ReconciliationLineDTO,
  StatementUploadPreviewDTO,
} from "@edclipse/contracts";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Modal } from "../components/ui/Modal";
import { Input } from "../components/ui/Input";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  fetchReconciliationBatches,
  fetchReconciliationBatchDetail,
  previewBankStatement,
  uploadBankStatement,
  fetchBankAccounts,
  approveTransferWithReconciliation,
} from "../services/desktopPayments";

export interface ReconciliationViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

type TabMode = "OVERVIEW" | "UPLOAD" | "BATCHES";

export const ReconciliationView: React.FC<ReconciliationViewProps> = ({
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

  const [activeTab, setActiveTab] = useState<TabMode>("OVERVIEW");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Overview & Batches State
  const [batches, setBatches] = useState<ReconciliationBatchSummaryDTO[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);

  // Batch Detail & Lines State
  const [activeBatch, setActiveBatch] = useState<ReconciliationBatchSummaryDTO | null>(null);
  const [batchLines, setBatchLines] = useState<ReconciliationLineDTO[]>([]);
  const [linesLoading, setLinesLoading] = useState<boolean>(false);
  const [directionFilter] = useState<string>("ALL");
  const [statusFilter] = useState<string>("ALL");

  // Upload State
  const [bankAccounts, setBankAccounts] = useState<BankAccountRecordDTO[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadFileContent, setUploadFileContent] = useState<string>("");
  const [previewData, setPreviewData] = useState<StatementUploadPreviewDTO | null>(null);
  const [isPreviewing, setIsPreviewing] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadNotice, setUploadNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Settlement Review Modal State
  const [reviewingLine, setReviewingLine] = useState<ReconciliationLineDTO | null>(null);
  const [fundsConfirmed, setFundsConfirmed] = useState<boolean>(false);
  const [settlementRef, setSettlementRef] = useState<string>("");
  const [staffNotes, setStaffNotes] = useState<string>("");
  const [isSettling, setIsSettling] = useState<boolean>(false);
  const [settleError, setSettleError] = useState<string | null>(null);

  // Account-Switch Isolation: Track current user ID to clear financial caches on account change
  const currentUserIdRef = useRef<string | null>(session?.user?.id || null);

  useEffect(() => {
    if (session?.user?.id !== currentUserIdRef.current) {
      currentUserIdRef.current = session?.user?.id || null;
      // Invalidate state to prevent cross-account financial leakage
      setBatches([]);
      setSelectedBatchId(null);
      setActiveBatch(null);
      setBatchLines([]);
      setPreviewData(null);
      setUploadFile(null);
      setUploadFileContent("");
      setUploadNotice(null);
    }
  }, [session?.user?.id]);

  const loadBatchesData = useCallback(async () => {
    if (!session || !canView) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetchReconciliationBatches(session, {
        page: currentPage,
        limit: 15,
      });
      if (session?.user?.id !== currentUserIdRef.current) {
        return;
      }
      if (res.success) {
        setBatches(res.batches || []);
        if (res.pagination) {
          setCurrentPage(res.pagination.page);
          setTotalPages(res.pagination.totalPages);
          setTotalCount(res.pagination.total);
        }
      }
    } catch (err: any) {
      setError(err.message || "Failed to load reconciliation batches.");
    } finally {
      setLoading(false);
    }
  }, [session, canView, currentPage]);

  useEffect(() => {
    if (canView) {
      loadBatchesData();
    }
  }, [canView, loadBatchesData]);

  // Load bank accounts when switching to Upload tab
  useEffect(() => {
    async function loadAccounts() {
      if (!session || !canView) return;
      try {
        const res = await fetchBankAccounts(session);
        if (res.success && res.bankAccounts) {
          setBankAccounts(res.bankAccounts);
          if (res.bankAccounts.length > 0 && !selectedAccountId) {
            setSelectedAccountId(res.bankAccounts[0].id);
          }
        }
      } catch (err) {
        console.error("Failed to load accounts in desktop:", err);
      }
    }
    if (activeTab === "UPLOAD") {
      loadAccounts();
    }
  }, [session, canView, activeTab, selectedAccountId]);

  // Load batch detail lines when a batch is selected
  const handleSelectBatch = async (batchId: string) => {
    if (!session) return;
    try {
      setSelectedBatchId(batchId);
      setLinesLoading(true);
      const res = await fetchReconciliationBatchDetail(session, batchId, {
        direction: directionFilter,
        status: statusFilter,
        limit: 50,
      });
      if (session?.user?.id !== currentUserIdRef.current) {
        return;
      }
      if (res.success) {
        setActiveBatch(res.batch);
        setBatchLines(res.lines || []);
        setActiveTab("BATCHES");
      }
    } catch (err: any) {
      console.error("Failed to load batch lines:", err);
    } finally {
      setLinesLoading(false);
    }
  };

  // Preview Statement
  const handlePreviewSubmit = async () => {
    if (!session || !selectedAccountId || !uploadFile || !uploadFileContent) return;
    try {
      setIsPreviewing(true);
      setUploadNotice(null);
      const res = await previewBankStatement(session, {
        bankAccountId: selectedAccountId,
        filename: uploadFile.name,
        fileContent: uploadFileContent,
      });
      if (res.success) {
        setPreviewData(res.preview);
      }
    } catch (err: any) {
      setUploadNotice({ type: "error", text: err.message || "Statement preview failed." });
    } finally {
      setIsPreviewing(false);
    }
  };

  // Upload Statement
  const handleUploadSubmit = async () => {
    if (!session || !selectedAccountId || !uploadFile || !uploadFileContent || isUploading) return;
    try {
      setIsUploading(true);
      setUploadNotice(null);
      const res = await uploadBankStatement(session, {
        bankAccountId: selectedAccountId,
        filename: uploadFile.name,
        fileContent: uploadFileContent,
      });
      if (res.success) {
        setUploadNotice({
          type: "success",
          text: `Statement ${res.batch.filename} successfully ingested with ${res.batch.totalLines} lines.`,
        });
        setPreviewData(null);
        setUploadFile(null);
        setUploadFileContent("");
        await loadBatchesData();
      }
    } catch (err: any) {
      setUploadNotice({ type: "error", text: err.message || "Statement upload failed." });
    } finally {
      setIsUploading(false);
    }
  };

  // Authoritative Settlement Action
  const handleApproveSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !reviewingLine || !reviewingLine.suggestedOrderId || !fundsConfirmed || isSettling) return;

    if (!settlementRef.trim()) {
      setSettleError("Settlement reference is required.");
      return;
    }

    try {
      setIsSettling(true);
      setSettleError(null);

      const targetOrderId = reviewingLine.suggestedOrderId;
      const res = await approveTransferWithReconciliation(session, targetOrderId, {
        reconciliationLineId: reviewingLine.id,
        fundsReceivedConfirmed: true,
        settledAmountMinor: Number(reviewingLine.amountMinor),
        settledCurrency: reviewingLine.currency.toUpperCase(),
        settlementReference: settlementRef.trim(),
        receiptKey: reviewingLine.suggestedReceiptKey || undefined,
        staffNotes: staffNotes.trim() || undefined,
      });

      if (res.success) {
        setReviewingLine(null);
        setFundsConfirmed(false);
        setSettlementRef("");
        setStaffNotes("");
        // Reload batch detail to reflect SETTLED status
        if (selectedBatchId) {
          await handleSelectBatch(selectedBatchId);
        }
      }
    } catch (err: any) {
      setSettleError(err.message || "Failed to execute settlement.");
    } finally {
      setIsSettling(false);
    }
  };

  if (!canView) {
    return (
      <PermissionDeniedState
        requiredCapability="commerce.payments.view"
        moduleName="Bank Reconciliation"
        onBack={onNavigateHome}
      />
    );
  }

  // Aggregate metrics
  const totalCreditsMinor = batches.reduce((sum, b) => sum + Number(b.totalCreditsMinor || 0), 0);
  const totalSuggestedMatches = batches.reduce((sum, b) => sum + (b.matchedCount || 0), 0);
  const totalSettledCount = batches.reduce((sum, b) => sum + (b.settledCount || 0), 0);
  const totalUnmatchedCount = batches.reduce((sum, b) => sum + (b.unmatchedCount || 0), 0);

  return (
    <div className="flex-1 flex flex-col h-full bg-surface-primary overflow-y-auto">
      {/* Top Header Bar */}
      <div className="px-6 py-4 border-b border-border-subtle bg-surface-secondary/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-content-tertiary mb-1">
            <span>Administration</span>
            <span>/</span>
            <span className="text-content-primary">Bank Reconciliation</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-content-primary flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-brand" />
            Commercial Bank Reconciliation
          </h1>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-surface-tertiary border border-border-subtle">
          <button
            onClick={() => setActiveTab("OVERVIEW")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              activeTab === "OVERVIEW"
                ? "bg-brand text-white shadow-sm"
                : "text-content-secondary hover:text-content-primary"
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveTab("BATCHES")}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              activeTab === "BATCHES"
                ? "bg-brand text-white shadow-sm"
                : "text-content-secondary hover:text-content-primary"
            }`}
          >
            Batch Explorer
          </button>
          {canVerify && (
            <button
              onClick={() => setActiveTab("UPLOAD")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                activeTab === "UPLOAD"
                  ? "bg-brand text-white shadow-sm"
                  : "text-content-secondary hover:text-content-primary"
              }`}
            >
              Upload Statement
            </button>
          )}
        </div>
      </div>

      <div className="p-6 space-y-6 max-w-7xl">
        {/* TAB 1: OVERVIEW */}
        {activeTab === "OVERVIEW" && (
          <div className="space-y-6">
            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400">
                {error}
              </div>
            )}
            {/* Advisory Invariant Banner */}
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-200/90 leading-relaxed space-y-1">
                <p className="font-semibold text-amber-300">
                  Advisory Settlement Invariant: Matching is Strictly Advisory
                </p>
                <p>
                  Automated statement matching never settles payments autonomously. Explicit staff review (
                  <span className="font-mono text-amber-200">commerce.payments.verify</span>) is mandatory before any
                  order is fulfilled.
                </p>
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-border-subtle bg-surface-secondary space-y-2">
                <span className="text-xs font-medium uppercase tracking-wider text-content-tertiary">
                  Total Batches
                </span>
                <div className="text-2xl font-bold font-mono text-content-primary">{totalCount}</div>
                <div className="text-[11px] text-content-tertiary">Batches (Page {currentPage} of {totalPages}) | Credits: {totalCreditsMinor} minor</div>
              </div>

              <div className="p-4 rounded-xl border border-border-subtle bg-surface-secondary space-y-2">
                <span className="text-xs font-medium uppercase tracking-wider text-content-tertiary">
                  Advisory Matches
                </span>
                <div className="text-2xl font-bold font-mono text-blue-400">{totalSuggestedMatches}</div>
                <div className="text-[11px] text-content-tertiary">High-confidence candidates</div>
              </div>

              <div className="p-4 rounded-xl border border-border-subtle bg-surface-secondary space-y-2">
                <span className="text-xs font-medium uppercase tracking-wider text-content-tertiary">
                  Confirmed Settlements
                </span>
                <div className="text-2xl font-bold font-mono text-emerald-400">{totalSettledCount}</div>
                <div className="text-[11px] text-content-tertiary">Authoritatively approved</div>
              </div>

              <div className="p-4 rounded-xl border border-border-subtle bg-surface-secondary space-y-2">
                <span className="text-xs font-medium uppercase tracking-wider text-content-tertiary">
                  Unmatched Backlog
                </span>
                <div className="text-2xl font-bold font-mono text-amber-400">{totalUnmatchedCount}</div>
                <div className="text-[11px] text-content-tertiary">Lines awaiting review</div>
              </div>
            </div>

            {/* Recent Batches List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-content-primary">Recent Statement Batches</h3>
                <Button variant="ghost" size="sm" onClick={loadBatchesData} className="h-7 text-xs">
                  <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </div>

              <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-secondary">
                <table className="w-full text-left text-xs text-content-secondary">
                  <thead className="bg-surface-tertiary text-[11px] font-semibold uppercase text-content-tertiary border-b border-border-subtle">
                    <tr>
                      <th className="py-2.5 px-3">Filename</th>
                      <th className="py-2.5 px-3">Bank</th>
                      <th className="py-2.5 px-3">Format</th>
                      <th className="py-2.5 px-3 text-right">Lines</th>
                      <th className="py-2.5 px-3 text-center">Suggested</th>
                      <th className="py-2.5 px-3 text-center">Settled</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {batches.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-content-tertiary">
                          No statement batches uploaded yet.
                        </td>
                      </tr>
                    ) : (
                      batches.map((b) => (
                        <tr key={b.id} className="hover:bg-surface-tertiary/40">
                          <td className="py-2.5 px-3 font-mono font-medium text-content-primary max-w-[180px] truncate">
                            {b.filename}
                          </td>
                          <td className="py-2.5 px-3">{b.bankName}</td>
                          <td className="py-2.5 px-3">
                            <Badge size="sm">{b.fileFormat}</Badge>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{b.totalLines}</td>
                          <td className="py-2.5 px-3 text-center font-mono text-blue-400 font-semibold">
                            {b.matchedCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono text-emerald-400 font-semibold">
                            {b.settledCount}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <Badge size="sm">{b.status}</Badge>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleSelectBatch(b.id)}
                              className="h-6 px-2 text-xs text-brand hover:text-brand"
                            >
                              Inspect
                              <ArrowRight className="w-3 h-3 ml-1" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: UPLOAD STATEMENT */}
        {activeTab === "UPLOAD" && (
          <div className="space-y-6 max-w-2xl mx-auto">
            <div className="p-6 rounded-xl border border-border-subtle bg-surface-secondary space-y-5">
              <h3 className="text-base font-semibold text-content-primary flex items-center gap-2">
                <Upload className="w-5 h-5 text-brand" />
                Ingest Statement File
              </h3>

              {uploadNotice && (
                <div
                  className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                    uploadNotice.type === "success"
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                      : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                  }`}
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{uploadNotice.text}</span>
                </div>
              )}

              {/* Destination Bank Account */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-content-tertiary uppercase tracking-wider block">
                  Destination Bank Account
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-surface-primary border border-border-subtle text-xs text-content-primary focus:outline-none focus:border-brand"
                >
                  {bankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.bankName} {a.nickname ? `(${a.nickname})` : ""} — {a.currency}
                    </option>
                  ))}
                </select>
              </div>

              {/* File Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-content-tertiary uppercase tracking-wider block">
                  Statement File (.CSV, .MT940)
                </label>
                <input
                  type="file"
                  accept=".csv,.txt,.mt940,.sta"
                  onChange={async (e) => {
                    const f = e.target.files ? e.target.files[0] : null;
                    setUploadFile(f);
                    setPreviewData(null);
                    if (f) {
                      const text = await f.text();
                      setUploadFileContent(text);
                    }
                  }}
                  className="w-full text-xs text-content-secondary file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border-subtle file:bg-surface-tertiary file:text-xs file:text-content-primary cursor-pointer"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-subtle">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!uploadFile || isPreviewing}
                  onClick={handlePreviewSubmit}
                >
                  {isPreviewing ? "Previewing..." : "Preview Statement"}
                </Button>
                <Button
                  size="sm"
                  disabled={!uploadFile || isUploading}
                  onClick={handleUploadSubmit}
                >
                  {isUploading ? "Uploading..." : "Confirm & Ingest"}
                </Button>
              </div>
            </div>

            {/* Preview Dialog */}
            {previewData && (
              <div className="p-5 rounded-xl border border-brand/30 bg-surface-secondary space-y-4">
                <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                  <div>
                    <h4 className="font-semibold text-sm text-content-primary">
                      Statement Preview: {previewData.filename}
                    </h4>
                    <span className="text-[11px] text-content-tertiary">
                      Format: {previewData.fileFormat} | Lines: {previewData.totalLines} | Currency: {previewData.currency}
                    </span>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setPreviewData(null)} className="h-6 w-6 p-0">
                    <X className="w-4 h-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-surface-primary border border-border-subtle">
                    <span className="text-content-tertiary block text-[10px]">Credits Inflow</span>
                    <span className="font-mono font-bold text-emerald-400">
                      {previewData.currency} {previewData.totalCreditsMinor}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-surface-primary border border-border-subtle">
                    <span className="text-content-tertiary block text-[10px]">Debits Outflow</span>
                    <span className="font-mono font-bold text-content-primary">
                      {previewData.currency} {previewData.totalDebitsMinor}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button size="sm" onClick={handleUploadSubmit} disabled={isUploading}>
                    Proceed with Ingestion
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: BATCH EXPLORER & LINE REVIEW */}
        {activeTab === "BATCHES" && (
          <div className="space-y-6">
            {activeBatch ? (
              <div className="space-y-4">
                {/* Batch Header */}
                <div className="p-4 rounded-xl border border-border-subtle bg-surface-secondary flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-sm text-content-primary">{activeBatch.filename}</h3>
                    <div className="text-xs text-content-tertiary mt-0.5">
                      {activeBatch.bankName} | Lines: {activeBatch.totalLines} | Suggested: {activeBatch.matchedCount} | Settled: {activeBatch.settledCount}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setActiveBatch(null);
                      setSelectedBatchId(null);
                    }}
                  >
                    Close Batch
                  </Button>
                </div>

                {/* Lines Table */}
                <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-secondary">
                  <table className="w-full text-left text-xs text-content-secondary">
                    <thead className="bg-surface-tertiary text-[11px] font-semibold uppercase text-content-tertiary border-b border-border-subtle">
                      <tr>
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Dir</th>
                        <th className="py-2.5 px-3 text-right">Amount</th>
                        <th className="py-2.5 px-3">Narrative</th>
                        <th className="py-2.5 px-3">Advisory Match</th>
                        <th className="py-2.5 px-3 text-center">Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {linesLoading ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-content-tertiary">
                            Loading transaction lines...
                          </td>
                        </tr>
                      ) : batchLines.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-content-tertiary">
                            No transaction lines in this batch.
                          </td>
                        </tr>
                      ) : (
                        batchLines.map((line) => (
                          <tr key={line.id} className="hover:bg-surface-tertiary/40">
                            <td className="py-2.5 px-3 font-mono text-content-tertiary">{line.lineNumber}</td>
                            <td className="py-2.5 px-3 font-mono text-content-secondary">
                              {new Date(line.bookingDate).toLocaleDateString()}
                            </td>
                            <td className="py-2.5 px-3">
                              <Badge size="sm">{line.direction}</Badge>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-medium text-content-primary">
                              {line.currency} {line.amountFormatted || line.amountMinor}
                            </td>
                            <td className="py-2.5 px-3 max-w-[200px] truncate text-content-tertiary" title={line.rawNarrative}>
                              {line.rawNarrative}
                            </td>
                            <td className="py-2.5 px-3">
                              {line.suggestedOrderId ? (
                                <div className="font-mono text-blue-400 font-medium">
                                  {line.suggestedOrderNumber || line.suggestedOrderId.substring(0, 8)}
                                  {line.matchConfidence !== null && (
                                    <span className="ml-1 text-[10px] text-blue-300">({line.matchConfidence}%)</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-content-tertiary">-</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <Badge size="sm">{line.status}</Badge>
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {line.suggestedOrderId && line.status !== "SETTLED" ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setReviewingLine(line);
                                    setSettlementRef(line.bankTransactionId || line.extractedReference || "");
                                    setFundsConfirmed(false);
                                    setSettleError(null);
                                  }}
                                  className="h-6 px-2 text-xs text-brand hover:text-brand"
                                >
                                  Review Match
                                </Button>
                              ) : (
                                <span className="text-content-tertiary text-[11px]">-</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-secondary">
                <table className="w-full text-left text-xs text-content-secondary">
                  <thead className="bg-surface-tertiary text-[11px] font-semibold uppercase text-content-tertiary border-b border-border-subtle">
                    <tr>
                      <th className="py-2.5 px-3">Filename</th>
                      <th className="py-2.5 px-3">Bank</th>
                      <th className="py-2.5 px-3">Format</th>
                      <th className="py-2.5 px-3 text-right">Lines</th>
                      <th className="py-2.5 px-3 text-center">Suggested</th>
                      <th className="py-2.5 px-3 text-center">Settled</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {batches.map((b) => (
                      <tr key={b.id} className="hover:bg-surface-tertiary/40">
                        <td className="py-2.5 px-3 font-mono font-medium text-content-primary max-w-[200px] truncate">
                          {b.filename}
                        </td>
                        <td className="py-2.5 px-3">{b.bankName}</td>
                        <td className="py-2.5 px-3">
                          <Badge size="sm">{b.fileFormat}</Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono">{b.totalLines}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-blue-400 font-semibold">{b.matchedCount}</td>
                        <td className="py-2.5 px-3 text-center font-mono text-emerald-400 font-semibold">{b.settledCount}</td>
                        <td className="py-2.5 px-3 text-center">
                          <Badge size="sm">{b.status}</Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSelectBatch(b.id)}
                            className="h-6 px-2 text-xs text-brand hover:text-brand"
                          >
                            Inspect Lines
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manual Settlement Dialog */}
      {reviewingLine && (
        <Modal
          isOpen={!!reviewingLine}
          onClose={() => setReviewingLine(null)}
          title="Review Advisory Match & Authorize Settlement"
        >
          <form onSubmit={handleApproveSettlement} className="space-y-4 text-xs">
            {settleError && (
              <div className="p-3 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20">
                {settleError}
              </div>
            )}

            <div className="p-3 rounded-lg bg-surface-tertiary border border-border-subtle space-y-2">
              <div className="flex justify-between">
                <span className="text-content-tertiary">Candidate Order</span>
                <span className="font-mono font-bold text-content-primary">
                  {reviewingLine.suggestedOrderNumber || reviewingLine.suggestedOrderId}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-content-tertiary">Statement Amount</span>
                <span className="font-mono font-bold text-emerald-400">
                  {reviewingLine.currency} {reviewingLine.amountFormatted || reviewingLine.amountMinor}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-content-tertiary block font-semibold uppercase text-[10px]">
                Settlement Reference <span className="text-brand">*</span>
              </label>
              <Input
                value={settlementRef}
                onChange={(e) => setSettlementRef(e.target.value)}
                placeholder="Authoritative Bank Tx ID"
                required
              />
            </div>

            <div className="p-3 rounded-lg border border-amber-500/20 bg-amber-500/5 space-y-1">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fundsConfirmed}
                  onChange={(e) => setFundsConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-border-subtle text-brand"
                />
                <span className="text-amber-200 text-[11px] leading-relaxed">
                  I certify under Master Rule 18 that funds have been verified in the corporate account.
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border-subtle">
              <Button type="button" variant="outline" size="sm" onClick={() => setReviewingLine(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!fundsConfirmed || isSettling}>
                {isSettling ? "Settling..." : "Authorize Settlement"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
