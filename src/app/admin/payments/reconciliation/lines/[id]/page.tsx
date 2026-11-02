"use client";

import React, { useState, useEffect, useCallback, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  AlertTriangle,
  FileText,
  DollarSign,
  User,
  ShieldCheck,
  RefreshCw,
  Clock,
  Layers,
  ArrowRight,
  ShieldAlert,
  Info,
  Calendar,
  ExternalLink,
  Ban,
  AlertCircle,
} from "lucide-react";
import { Button, Badge, Card, Modal, Input, Textarea, Skeleton } from "@/components/ui";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { formatMoney } from "@/lib/payments/regional";
import { ReconciliationLineDTO } from "@edclipse/contracts";

export default function LineDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const lineId = resolvedParams.id;

  const { hasCapability, isSuperAdmin } = useAdminPermissions();
  const canView = isSuperAdmin || hasCapability("commerce.payments.view") || hasCapability("commerce.payments.enter");
  const canVerify = isSuperAdmin || hasCapability("commerce.payments.verify");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [line, setLine] = useState<ReconciliationLineDTO | null>(null);

  // Settlement Confirmation Modal state
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [fundsConfirmed, setFundsConfirmed] = useState(false);
  const [settlementRef, setSettlementRef] = useState("");
  const [staffNotes, setStaffNotes] = useState("");
  const [isSubmittingSettlement, setIsSubmittingSettlement] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [settleSuccessMsg, setSettleSuccessMsg] = useState<string | null>(null);

  const loadLineData = useCallback(async () => {
    if (!lineId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/admin/payments/reconciliation/lines/${lineId}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Failed to fetch statement line (${res.status})`);
      }
      const data = await res.json();
      setLine(data.line || null);

      if (data.line) {
        // Pre-fill settlement reference from authoritative bank tx ID or extracted ref
        setSettlementRef(data.line.bankTransactionId || data.line.extractedReference || "");
      }
    } catch (err: any) {
      setError(err.message || "Failed to load transaction line detail.");
    } finally {
      setLoading(false);
    }
  }, [lineId]);

  useEffect(() => {
    if (canView) {
      loadLineData();
    }
  }, [canView, loadLineData]);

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

  // Handle manual settlement submission via authoritative approve-transfer route
  const handleApproveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!line || !line.suggestedOrderId || !fundsConfirmed || isSubmittingSettlement) return;

    if (!settlementRef.trim()) {
      setSettleError("An authoritative settlement reference is required for the financial audit trail.");
      return;
    }

    try {
      setIsSubmittingSettlement(true);
      setSettleError(null);

      const targetOrderId = line.suggestedOrderId;
      const res = await fetch(`/api/admin/payments/orders/${targetOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reconciliationLineId: line.id,
          fundsReceivedConfirmed: true,
          settledAmountMinor: Number(line.amountMinor),
          settledCurrency: line.currency.toUpperCase(),
          settlementReference: settlementRef.trim(),
          receiptKey: line.suggestedReceiptKey || undefined,
          staffNotes: staffNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to approve transfer settlement.");
      }

      setSettleSuccessMsg(
        `Order ${line.suggestedOrderNumber || targetOrderId} successfully approved and fulfilled. Reconciliation line status marked SETTLED.`
      );
      setShowSettleModal(false);
      await loadLineData();
    } catch (err: any) {
      setSettleError(err.message || "Failed to execute settlement.");
    } finally {
      setIsSubmittingSettlement(false);
    }
  };

  const matchReasons: string[] = line?.matchReasons || [];

  const isExactAmountMatch =
    line && line.suggestedOrderAmountMinor !== undefined && line.suggestedOrderAmountMinor !== null
      ? Number(line.amountMinor) === line.suggestedOrderAmountMinor
      : false;

  const isCurrencyMatch =
    line && line.suggestedOrderCurrency
      ? line.suggestedOrderCurrency.toUpperCase() === line.currency.toUpperCase()
      : true;

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-6xl mx-auto">
      {/* Header & Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400 mb-1">
            <Link href="/admin/payments/reconciliation" className="hover:text-zinc-200">
              Reconciliation
            </Link>
            <span>/</span>
            {line?.batchId ? (
              <Link href={`/admin/payments/reconciliation/batches/${line.batchId}`} className="hover:text-zinc-200">
                Batch #{line.batchId.substring(0, 8)}...
              </Link>
            ) : (
              <span>Batches</span>
            )}
            <span>/</span>
            <span className="text-zinc-200 font-mono">Line #{line?.lineNumber || lineId.substring(0, 8)}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100 flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-brand-400" />
            Advisory Match Review & Settlement
          </h1>
          <p className="text-sm text-zinc-400">
            Compare bank transaction evidence against candidate order parameters before authorizing manual settlement
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={loadLineData}
            disabled={loading}
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {line?.batchId && (
            <Link href={`/admin/payments/reconciliation/batches/${line.batchId}`}>
              <Button variant="outline" size="sm" className="border-zinc-700 text-zinc-300">
                <ArrowLeft className="w-4 h-4 mr-1.5" />
                Return to Batch
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Success Notification */}
      {settleSuccessMsg && (
        <Card className="p-4 border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between text-xs text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{settleSuccessMsg}</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSettleSuccessMsg(null)}
            className="text-emerald-300 hover:text-emerald-100 h-7 px-2"
          >
            Dismiss
          </Button>
        </Card>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-4 text-xs text-rose-300 flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={loadLineData} className="text-rose-300 border-rose-500/30">
            Retry
          </Button>
        </div>
      )}

      {/* Advisory Confidence Banner */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-200/90 leading-relaxed space-y-1">
          <p className="font-semibold text-blue-300">
            Advisory Heuristic Invariant: Match Confidence is Non-Authoritative
          </p>
          <p>
            The matching engine uses heuristic string similarity and amount comparison to propose candidates. It does
            not constitute payment verification. Staff members with{" "}
            <span className="font-mono text-blue-200">commerce.payments.verify</span> authority must independently
            confirm that funds are securely received in the corporate bank account before executing settlement.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-64 w-full bg-zinc-800/60 rounded-xl" />
          <Skeleton className="h-48 w-full bg-zinc-800/60 rounded-xl" />
        </div>
      ) : !line ? (
        <Card className="p-12 text-center text-zinc-500 border-zinc-800">
          <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm font-medium">Transaction line not found</p>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Side-by-Side Comparison Container */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* LEFT: Bank Statement Evidence */}
            <Card className="p-6 border-zinc-800 bg-zinc-900/60 space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-brand-400" />
                  <h3 className="font-semibold text-sm text-zinc-200">Bank Statement Transaction</h3>
                </div>
                <Badge
                  variant="neutral"
                  className={
                    line.direction === "CREDIT"
                      ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-xs"
                      : "text-zinc-400 border-zinc-700 bg-zinc-800/40 text-xs"
                  }
                >
                  {line.direction} INFLOW
                </Badge>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                  <span className="text-zinc-400">Statement Amount</span>
                  <span className="font-mono font-bold text-base text-emerald-400">
                    {formatMoney(Number(line.amountMinor), line.currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                  <span className="text-zinc-400">Booking Date</span>
                  <span className="font-mono text-zinc-200">
                    {new Date(line.bookingDate).toLocaleDateString()}
                  </span>
                </div>

                {line.valueDate && (
                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Value Date</span>
                    <span className="font-mono text-zinc-200">
                      {new Date(line.valueDate).toLocaleDateString()}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                  <span className="text-zinc-400">Fingerprint Tier</span>
                  <Badge
                    variant="neutral"
                    className={
                      line.fingerprintType === "AUTHORITATIVE_TXID"
                        ? "text-purple-400 border-purple-500/20 bg-purple-500/10 text-[10px]"
                        : line.fingerprintType === "BALANCE_CONTINUITY"
                        ? "text-blue-400 border-blue-500/20 bg-blue-500/10 text-[10px]"
                        : "text-amber-400 border-amber-500/20 bg-amber-500/10 text-[10px]"
                    }
                  >
                    {line.fingerprintType.replace("_", " ")}
                  </Badge>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                  <span className="text-zinc-400">Bank Transaction ID</span>
                  <span className="font-mono text-zinc-200">{line.bankTransactionId || "Not provided by bank"}</span>
                </div>

                {line.counterpartyName && (
                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Counterparty Name</span>
                    <span className="text-zinc-200 font-medium">{line.counterpartyName}</span>
                  </div>
                )}

                {line.counterpartyAccount && (
                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Counterparty Account</span>
                    <span className="font-mono text-zinc-300">{line.counterpartyAccount}</span>
                  </div>
                )}

                {line.balanceAfterMinor !== null && line.balanceAfterMinor !== undefined && (
                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Balance After Transaction</span>
                    <span className="font-mono text-zinc-300">
                      {formatMoney(Number(line.balanceAfterMinor || 0), line.currency)}
                    </span>
                  </div>
                )}

                <div className="pt-2 space-y-1">
                  <span className="text-zinc-400 block text-[11px] font-semibold uppercase tracking-wider">
                    Raw Bank Narrative
                  </span>
                  <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-zinc-300 text-xs leading-relaxed break-all">
                    {line.rawNarrative}
                  </div>
                </div>

                {line.extractedReference && (
                  <div className="pt-1">
                    <span className="text-zinc-400 block text-[11px]">Extracted Order Reference</span>
                    <span className="font-mono text-brand-300 font-bold">{line.extractedReference}</span>
                  </div>
                )}
              </div>
            </Card>

            {/* RIGHT: Candidate / Suggested Order */}
            <Card className="p-6 border-zinc-800 bg-zinc-900/60 space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-blue-400" />
                  <h3 className="font-semibold text-sm text-zinc-200">Candidate Order Evidence</h3>
                </div>
                {line.matchConfidence !== null && (
                  <Badge variant="neutral" className="text-blue-400 border-blue-500/20 bg-blue-500/10 text-xs">
                    {line.matchConfidence}% Match Confidence
                  </Badge>
                )}
              </div>

              {line.suggestedOrderId ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Order Number</span>
                    <span className="font-mono font-bold text-sm text-blue-400">
                      {line.suggestedOrderNumber || line.suggestedOrderId}
                    </span>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Order Amount</span>
                    <span className="font-mono font-bold text-base text-zinc-100">
                      {line.suggestedOrderAmountMinor !== undefined && line.suggestedOrderAmountMinor !== null
                        ? formatMoney(line.suggestedOrderAmountMinor, line.currency)
                        : "N/A"}
                    </span>
                  </div>

                  {line.suggestedOrderCustomerName && (
                    <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                      <span className="text-zinc-400">Student Account</span>
                      <div className="text-right">
                        <div className="font-medium text-zinc-200">{line.suggestedOrderCustomerName}</div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between py-1 border-b border-zinc-800/50">
                    <span className="text-zinc-400">Order Status</span>
                    <Badge variant="neutral" className="text-amber-400 border-amber-500/20 bg-amber-500/10 text-[10px]">
                      PENDING
                    </Badge>
                  </div>





                  {/* Parameter Consistency Comparison Badges */}
                  <div className="pt-2 space-y-2">
                    <span className="text-zinc-400 block text-[11px] font-semibold uppercase tracking-wider">
                      Parameter Alignment Checks
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center gap-2">
                        {isExactAmountMatch ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        <div>
                          <div className="text-[10px] text-zinc-400">Amount Match</div>
                          <div className="font-semibold text-[11px] text-zinc-200">
                            {isExactAmountMatch ? "Exact Amount" : "Mismatch"}
                          </div>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center gap-2">
                        {isCurrencyMatch ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        <div>
                          <div className="text-[10px] text-zinc-400">Currency Match</div>
                          <div className="font-semibold text-[11px] text-zinc-200">
                            {isCurrencyMatch ? "Exact Currency" : "Mismatch"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Match Heuristic Reasons */}
                  {matchReasons.length > 0 && (
                    <div className="pt-2 space-y-1">
                      <span className="text-zinc-400 block text-[11px] font-semibold uppercase tracking-wider">
                        Match Heuristic Factors
                      </span>
                      <ul className="text-xs text-zinc-300 space-y-1 list-disc list-inside bg-zinc-950 p-3 rounded-lg border border-zinc-800">
                        {matchReasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-zinc-500 space-y-2">
                  <Clock className="w-8 h-8 mx-auto opacity-40" />
                  <p className="text-sm font-medium">No candidate order matched</p>
                  <p className="text-xs text-zinc-600">
                    This transaction did not match any pending manual bank transfer order. It may be a direct deposit,
                    bank charge, or an order with unreferenced narrative.
                  </p>
                </div>
              )}
            </Card>
          </div>

          {/* Action Bar */}
          <Card className="p-5 border-zinc-800 bg-zinc-900/60 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-zinc-200">Current Review Status:</span>
                <Badge
                  variant="neutral"
                  className={
                    line.status === "SETTLED"
                      ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/10 text-xs"
                      : line.status === "SUGGESTED"
                      ? "text-blue-400 border-blue-500/20 bg-blue-500/10 text-xs"
                      : "text-zinc-400 border-zinc-700 bg-zinc-800/40 text-xs"
                  }
                >
                  {line.status.replace("_", " ")}
                </Badge>
              </div>
              <p className="text-zinc-500">
                Authoritative settlement grants course access and transitions both order and statement line atomically.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {line.status === "SETTLED" ? (
                <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs">
                  <CheckCircle2 className="w-4 h-4" />
                  Settlement Completed & Fulfilled
                </div>
              ) : canVerify && line.suggestedOrderId ? (
                <Button
                  onClick={() => setShowSettleModal(true)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Confirm & Authorize Settlement
                </Button>
              ) : null}
            </div>
          </Card>
        </div>
      )}

      {/* Manual Settlement Confirmation Modal */}
      {showSettleModal && line && (
        <Modal
          isOpen={showSettleModal}
          onClose={() => setShowSettleModal(false)}
          title="Authorize Bank Transfer Settlement"
          description="Single Authoritative Settlement Action: This approves the payment, grants student course entitlements, and seals the audit trail."
          maxWidth="max-w-2xl"
        >
          <form onSubmit={handleApproveTransfer} className="space-y-5">
            {settleError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                {settleError}
              </div>
            )}

            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3 text-xs">
              <div className="flex justify-between py-1 border-b border-zinc-800">
                <span className="text-zinc-400">Order to Settle</span>
                <span className="font-mono font-bold text-zinc-100">
                  {line.suggestedOrderNumber || line.suggestedOrderId}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-zinc-800">
                <span className="text-zinc-400">Settled Amount Minor</span>
                <span className="font-mono font-bold text-emerald-400">
                  {formatMoney(Number(line.amountMinor), line.currency)}
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-zinc-400">Settled Currency</span>
                <span className="font-mono font-bold text-zinc-200">{line.currency.toUpperCase()}</span>
              </div>
            </div>

            {/* Authoritative Settlement Reference */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 block">
                Settlement Reference <span className="text-brand-400">*</span>
              </label>
              <Input
                value={settlementRef}
                onChange={(e) => setSettlementRef(e.target.value)}
                placeholder="Bank Transaction ID / Reference (e.g. MCB-FT-892182)"
                required
                className="bg-zinc-950 border-zinc-800 text-xs font-mono"
              />
              <p className="text-[11px] text-zinc-500">
                Unique identifier recorded on the bank statement. Must be unique per payment attempt.
              </p>
            </div>

            {/* Staff Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300 block">
                Staff Review Notes (Audit Trail)
              </label>
              <Textarea
                value={staffNotes}
                onChange={(e) => setStaffNotes(e.target.value)}
                placeholder="Optional notes regarding bank verification or student narrative match..."
                rows={3}
                className="bg-zinc-950 border-zinc-800 text-xs"
              />
            </div>

            {/* Mandatory Explicit Confirmation Checkbox */}
            <div className="p-3 rounded-lg border border-amber-500/20 bg-amber-500/5 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fundsConfirmed}
                  onChange={(e) => setFundsConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-zinc-700 text-brand-600 focus:ring-brand-500 bg-zinc-900"
                />
                <span className="text-xs text-amber-200 font-medium leading-relaxed">
                  I explicitly certify under Master Rule 18 and Edclipse Financial Policies that the funds of{" "}
                  <strong className="text-amber-100">{formatMoney(Number(line.amountMinor), line.currency)}</strong> have been
                  received and verified in the corporate bank account.
                </span>
              </label>
            </div>

            {/* Modal Controls */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowSettleModal(false)}
                className="border-zinc-700 text-zinc-300"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!fundsConfirmed || isSubmittingSettlement}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                {isSubmittingSettlement ? "Executing Settlement..." : "Confirm & Settle Transfer"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
