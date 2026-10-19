import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  CreditCard,
  Search,
  RefreshCw,
  ExternalLink,
  Shield,
  AlertCircle,
  Clock,
  CheckCircle2,
  FileText,
  Building2,
  Eye,
  X,
  User,
} from "lucide-react";
import {
  DesktopSession,
  PaymentLedgerOrderDTO,
  PaymentAttemptDTO,
  BankAccountRecordDTO,
  WireTransferQueueItemDTO,
  FinancialCurrencyTotalsDTO,
} from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  fetchPaymentOrders,
  fetchPaymentOrderDetail,
  fetchWireQueue,
  fetchBankAccounts,
  PaymentPermissionDeniedError,
} from "../services/desktopPayments";
import { launchAdminPortal } from "../services/desktopAdminSso";

export interface PaymentsLedgerViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

type ViewMode = "LEDGER" | "WIRE_QUEUE" | "BANK_RAILS";
type StatusFilter = "ALL" | "FULFILLED" | "UNDER_REVIEW" | "PENDING" | "FAILED" | "REFUNDED";

export const PaymentsLedgerView: React.FC<PaymentsLedgerViewProps> = ({
  session,
  onNavigateHome,
  onOpenAuth,
}) => {
  const isSuper = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin
  );

  const canViewPayments = Boolean(
    isSuper || session?.capabilities?.["commerce.payments.view"]
  );

  // View Mode
  const [activeMode, setActiveMode] = useState<ViewMode>("LEDGER");

  // Orders Ledger State
  const [orders, setOrders] = useState<PaymentLedgerOrderDTO[]>([]);
  const [totalOrders, setTotalOrders] = useState<number>(0);
  const [underReviewCount, setUnderReviewCount] = useState<number>(0);
  const [currencyTotals, setCurrencyTotals] = useState<FinancialCurrencyTotalsDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [currencyFilter, setCurrencyFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  const abortControllerRef = useRef<AbortController | null>(null);

  // Debounce search query by 300ms and reset page to 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Clean up abort controller on component unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Wire Review Queue State
  const [wireItems, setWireItems] = useState<WireTransferQueueItemDTO[]>([]);

  // Bank Rails State
  const [bankAccounts, setBankAccounts] = useState<BankAccountRecordDTO[]>([]);

  // Inspector & Modal State
  const [selectedOrder, setSelectedOrder] = useState<PaymentLedgerOrderDTO | null>(null);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<any | null>(null);
  const [loadingDetail, setLoadingDetail] = useState<boolean>(false);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);
  const selectedOrderIdRef = useRef<string | null>(null);

  // Loading & Error States
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isDenied, setIsDenied] = useState<boolean>(false);
  const [isSsoLaunching, setIsSsoLaunching] = useState<boolean>(false);

  // Load Orders with AbortController support
  const loadOrders = useCallback(async () => {
    if (!session || !canViewPayments) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const ac = new AbortController();
    abortControllerRef.current = ac;

    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchPaymentOrders(
        session,
        {
          status: statusFilter,
          method: methodFilter,
          currency: currencyFilter,
          search: debouncedSearch.trim() || undefined,
          page,
          limit: 25,
        },
        { signal: ac.signal }
      );

      if (res.success) {
        setOrders(res.orders || []);
        setTotalOrders(res.totalCount || 0);
        setUnderReviewCount(res.underReviewCount || 0);
        if (res.summary?.currencyTotals) {
          setCurrencyTotals(res.summary.currencyTotals);
        }
        setTotalPages(res.pagination?.totalPages || 1);
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED") {
        return;
      }
      if (err instanceof PaymentPermissionDeniedError) {
        setIsDenied(true);
      } else {
        setError(err.message || "Failed to load payment orders.");
      }
    } finally {
      if (abortControllerRef.current === ac) {
        setIsLoading(false);
      }
    }
  }, [session, canViewPayments, statusFilter, methodFilter, currencyFilter, debouncedSearch, page]);

  // Load Wire Queue with AbortController support
  const loadWireQueue = useCallback(async () => {
    if (!session || !canViewPayments) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const ac = new AbortController();
    abortControllerRef.current = ac;

    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchWireQueue(session, { signal: ac.signal });
      if (res.success) {
        setWireItems(res.items || []);
        setUnderReviewCount(res.totalCount || 0);
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED") {
        return;
      }
      setError(err.message || "Failed to load wire review queue.");
    } finally {
      if (abortControllerRef.current === ac) {
        setIsLoading(false);
      }
    }
  }, [session, canViewPayments]);

  // Load Bank Accounts with AbortController support
  const loadBankAccounts = useCallback(async () => {
    if (!session || !canViewPayments) return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const ac = new AbortController();
    abortControllerRef.current = ac;

    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchBankAccounts(session, { includeArchived: true }, { signal: ac.signal });
      if (res.success) {
        setBankAccounts(res.bankAccounts || []);
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED") {
        return;
      }
      setError(err.message || "Failed to load bank accounts.");
    } finally {
      if (abortControllerRef.current === ac) {
        setIsLoading(false);
      }
    }
  }, [session, canViewPayments]);

  // Trigger loading based on activeMode
  useEffect(() => {
    if (activeMode === "LEDGER") {
      loadOrders();
    } else if (activeMode === "WIRE_QUEUE") {
      loadWireQueue();
    } else if (activeMode === "BANK_RAILS") {
      loadBankAccounts();
    }
  }, [activeMode, loadOrders, loadWireQueue, loadBankAccounts]);

  // Load Detailed Order Inspector
  const handleSelectOrder = async (order: PaymentLedgerOrderDTO) => {
    selectedOrderIdRef.current = order.id;
    setSelectedOrder(order);
    setSelectedOrderDetail(null);
    setLoadingDetail(true);
    try {
      if (session) {
        const res = await fetchPaymentOrderDetail(session, order.id);
        if (selectedOrderIdRef.current === order.id && res.success && res.order) {
          setSelectedOrderDetail(res.order);
        }
      }
    } catch {
      // Fallback to order in list
    } finally {
      if (selectedOrderIdRef.current === order.id) {
        setLoadingDetail(false);
      }
    }
  };

  // Launch Web Admin Portal via SSO Bridge
  const handleOpenWebConsole = async () => {
    if (!session) {
      if (onOpenAuth) onOpenAuth();
      return;
    }
    setIsSsoLaunching(true);
    try {
      await launchAdminPortal("payments", session);
    } catch (err: any) {
      setError(err.message || "Failed to transition to web administration portal.");
    } finally {
      setIsSsoLaunching(false);
    }
  };

  // Format Status Badge
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case "FULFILLED":
      case "PAID":
        return <Badge variant="success" size="sm">FULFILLED</Badge>;
      case "UNDER_REVIEW":
        return <Badge variant="warning" size="sm">UNDER REVIEW</Badge>;
      case "PENDING":
      case "PROCESSING":
        return <Badge variant="brand" size="sm">{status}</Badge>;
      case "REFUNDED":
        return <Badge variant="neutral" size="sm">REFUNDED</Badge>;
      case "FAILED":
      case "CANCELLED":
      case "EXPIRED":
        return <Badge variant="danger" size="sm">{status}</Badge>;
      default:
        return <Badge variant="neutral" size="sm">{status}</Badge>;
    }
  };

  // RBAC Permission Guard
  if (!canViewPayments || isDenied) {
    return (
      <PermissionDeniedState
        requiredCapability="commerce.payments.view"
        moduleName="Financial Management & Ledger"
        onBack={onNavigateHome}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-surface-base overflow-hidden">
      {/* Top Header Bar */}
      <header className="px-6 py-4 border-b border-border-base bg-surface-elevated flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <div className="p-2 rounded-xl bg-brand/10 text-brand border border-brand/20">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-base font-semibold text-content-primary">
                Payments & Financial Ledger
              </h1>
              <Badge variant="brand" size="sm">Phase 2.4 Native</Badge>
              <Badge variant="neutral" size="sm">Read-Only Console</Badge>
            </div>
            <p className="text-xs text-content-secondary mt-0.5">
              Multi-currency transaction history, bank rails & wire verification queue
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (activeMode === "LEDGER") loadOrders();
              else if (activeMode === "WIRE_QUEUE") loadWireQueue();
              else loadBankAccounts();
            }}
            disabled={isLoading}
            className="text-content-secondary hover:text-content-primary"
            title="Refresh current view"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleOpenWebConsole}
            disabled={isSsoLaunching}
            className="border-border-base text-content-primary font-medium"
            title="Open Web Admin Console with seamless SSO"
          >
            <ExternalLink className="w-4 h-4 mr-1.5 text-brand" />
            {isSsoLaunching ? "Connecting..." : "Open Web Admin"}
          </Button>
        </div>
      </header>

      {/* Financial KPI Summary Cards */}
      <div className="px-6 py-3.5 border-b border-border-subtle bg-surface-elevated/50 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 shrink-0">
        <div className="p-3 rounded-xl border border-border-subtle bg-surface-elevated">
          <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider block">
            Total Orders
          </span>
          <div className="text-xl font-bold text-content-primary mt-1">
            {totalOrders.toLocaleString()}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-border-subtle bg-surface-elevated">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-amber-500 uppercase tracking-wider block">
              Wire Review
            </span>
            {underReviewCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            )}
          </div>
          <div className="text-xl font-bold text-amber-400 mt-1">
            {underReviewCount}
          </div>
        </div>

        {currencyTotals.map((tot) => (
          <div
            key={tot.currency}
            className="p-3 rounded-xl border border-border-subtle bg-surface-elevated"
          >
            <span className="text-[11px] font-medium text-content-tertiary uppercase tracking-wider block">
              {tot.currency} Settled
            </span>
            <div className="text-lg font-bold text-content-primary mt-1 truncate">
              {tot.settledFormatted || `${tot.currency} 0`}
            </div>
            <span className="text-[10px] text-content-muted">
              {tot.count} transactions
            </span>
          </div>
        ))}
      </div>

      {/* View Mode Navigation Tabs */}
      <div className="px-6 pt-3 border-b border-border-subtle bg-surface-base flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-1">
          <button
            onClick={() => setActiveMode("LEDGER")}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center space-x-2 ${
              activeMode === "LEDGER"
                ? "border-brand text-brand bg-surface-elevated"
                : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated/40"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Orders Ledger</span>
            <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] bg-surface-base/80 text-content-muted">
              {totalOrders}
            </span>
          </button>

          <button
            onClick={() => setActiveMode("WIRE_QUEUE")}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center space-x-2 ${
              activeMode === "WIRE_QUEUE"
                ? "border-amber-500 text-amber-400 bg-surface-elevated"
                : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated/40"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Wire Review Queue</span>
            {underReviewCount > 0 ? (
              <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/20 text-amber-300 font-bold">
                {underReviewCount}
              </span>
            ) : null}
          </button>

          <button
            onClick={() => setActiveMode("BANK_RAILS")}
            className={`px-4 py-2 text-xs font-semibold rounded-t-lg transition-colors border-b-2 flex items-center space-x-2 ${
              activeMode === "BANK_RAILS"
                ? "border-emerald-500 text-emerald-400 bg-surface-elevated"
                : "border-transparent text-content-secondary hover:text-content-primary hover:bg-surface-elevated/40"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Institutional Bank Rails</span>
          </button>
        </div>

        {/* Currency Filter Quick Toggle for Ledger */}
        {activeMode === "LEDGER" && (
          <div className="flex items-center space-x-2 pb-2">
            <span className="text-[11px] text-content-tertiary">Currency:</span>
            <select
              aria-label="Currency"
              value={currencyFilter}
              onChange={(e) => {
                setCurrencyFilter(e.target.value);
                setPage(1);
              }}
              className="text-xs bg-surface-elevated border border-border-base rounded-md px-2 py-1 text-content-primary"
            >
              <option value="ALL">All Currencies</option>
              <option value="PKR">PKR (Rs)</option>
              <option value="USD">USD ($)</option>
              <option value="INR">INR (₹)</option>
            </select>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT PANE: Ledger / Queue / Bank Rails List */}
        <div className="flex-1 flex flex-col h-full overflow-hidden border-r border-border-base">
          {error && (
            <div className="m-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-between text-red-400 text-xs">
              <div className="flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (activeMode === "LEDGER") loadOrders();
                  else if (activeMode === "WIRE_QUEUE") loadWireQueue();
                  else loadBankAccounts();
                }}
                className="text-red-400 hover:text-red-300 ml-2 h-7 px-2"
              >
                Retry
              </Button>
            </div>
          )}

          {/* TAB 1: ORDERS LEDGER */}
          {activeMode === "LEDGER" && (
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              {/* Filter Controls Bar */}
              <div className="p-3 border-b border-border-subtle bg-surface-elevated/30 flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[200px] relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-content-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && setPage(1)}
                    placeholder="Search order #, email, customer or course..."
                    className="w-full text-xs bg-surface-base border border-border-base rounded-lg pl-8 pr-3 py-1.5 text-content-primary placeholder:text-content-muted focus:outline-none focus:border-brand"
                  />
                </div>

                <div className="flex items-center space-x-1.5">
                  <select
                    aria-label="Filter orders by status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as StatusFilter);
                      setPage(1);
                    }}
                    className="text-xs bg-surface-base border border-border-base rounded-lg px-2.5 py-1.5 text-content-primary"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="FULFILLED">Fulfilled</option>
                    <option value="UNDER_REVIEW">Under Review</option>
                    <option value="PENDING">Pending / Processing</option>
                    <option value="FAILED">Failed / Expired</option>
                    <option value="REFUNDED">Refunded</option>
                  </select>

                  <select
                    aria-label="Filter orders by payment method"
                    value={methodFilter}
                    onChange={(e) => {
                      setMethodFilter(e.target.value);
                      setPage(1);
                    }}
                    className="text-xs bg-surface-base border border-border-base rounded-lg px-2.5 py-1.5 text-content-primary"
                  >
                    <option value="ALL">All Methods</option>
                    <option value="BANK_TRANSFER">Bank Transfer (Wire)</option>
                    <option value="CARD">Debit / Credit Card</option>
                    <option value="WALLET">Edclipse Wallet</option>
                    <option value="CRYPTO">Crypto</option>
                    <option value="TELEGRAM_STARS">Telegram Stars</option>
                  </select>
                </div>
              </div>

              {/* Table / List */}
              <div className="flex-1 overflow-y-auto divide-y divide-border-subtle">
                {isLoading ? (
                  <div className="flex flex-col items-center justify-center p-12 space-y-3">
                    <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                    <span className="text-xs text-content-muted">Loading orders ledger...</span>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-12 text-center">
                    <FileText className="w-10 h-10 text-content-muted mb-2 opacity-50" />
                    <p className="text-sm font-semibold text-content-primary">No orders match filter</p>
                    <p className="text-xs text-content-secondary mt-1">
                      Try adjusting the search query, currency, or lifecycle status.
                    </p>
                  </div>
                ) : (
                  orders.map((o) => {
                    const isSelected = selectedOrder?.id === o.id;
                    const dateFormatted = new Date(o.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    });

                    return (
                      <div
                        key={o.id}
                        onClick={() => handleSelectOrder(o)}
                        className={`p-3.5 transition-colors cursor-pointer flex items-center justify-between hover:bg-surface-elevated/70 ${
                          isSelected ? "bg-surface-elevated border-l-2 border-brand" : ""
                        }`}
                      >
                        <div className="flex-1 min-w-0 pr-4">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-mono font-bold text-content-primary">
                              {o.orderNumber}
                            </span>
                            {renderStatusBadge(o.status)}
                            <span className="text-[10px] text-content-muted">{dateFormatted}</span>
                          </div>

                          <div className="text-xs font-medium text-content-secondary truncate mt-1">
                            {o.productTitle}
                          </div>

                          <div className="flex items-center space-x-3 text-[11px] text-content-muted mt-1">
                            <span className="flex items-center">
                              <User className="w-3 h-3 mr-1 opacity-70" />
                              {o.user?.name || o.user?.email || "Student"}
                            </span>
                            <span>•</span>
                            <span className="font-mono">
                              {o.latestAttempt?.method || "DIRECT"}
                              {o.subMethod ? ` (${o.subMethod})` : ""}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold text-content-primary font-mono">
                            {o.amountFormatted}
                          </div>
                          {o.settlementCurrency !== o.currency && (
                            <div className="text-[10px] text-content-muted font-mono mt-0.5">
                              Settles: {o.settlementAmountFormatted}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Bounded Pagination Footer */}
              <div className="px-4 py-2.5 border-t border-border-base bg-surface-elevated flex items-center justify-between text-xs text-content-secondary shrink-0">
                <span>
                  Showing page {page} of {totalPages} ({totalOrders} orders)
                </span>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page <= 1 || isLoading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={page >= totalPages || isLoading}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: WIRE REVIEW QUEUE */}
          {activeMode === "WIRE_QUEUE" && (
            <div className="flex-1 flex flex-col h-full overflow-y-auto p-4 space-y-3">
              <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 flex items-start space-x-3">
                <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-200">
                  <span className="font-bold">Wire Verification Protocol:</span> All manual bank
                  transfers require verification against corporate bank statements. Approvals and
                  rejections require dual-authorization and must be executed in the web console or
                  via secure mutation tokens.
                </div>
              </div>

              {isLoading ? (
                <div className="flex flex-col items-center justify-center p-12 space-y-3">
                  <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                  <span className="text-xs text-content-muted">Loading wire queue...</span>
                </div>
              ) : wireItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mb-2 opacity-80" />
                  <p className="text-sm font-semibold text-content-primary">
                    Wire review queue is clear
                  </p>
                  <p className="text-xs text-content-secondary mt-1">
                    No manual bank transfers are currently pending verification.
                  </p>
                </div>
              ) : (
                wireItems.map((item) => (
                  <div
                    key={item.attemptId}
                    className="p-4 rounded-xl border border-border-base bg-surface-elevated hover:border-brand/50 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-xs text-content-primary">
                          {item.orderNumber}
                        </span>
                        <Badge variant="warning" size="sm">UNDER REVIEW</Badge>
                      </div>
                      <div className="text-sm font-bold font-mono text-content-primary">
                        {item.amountFormatted}
                      </div>
                    </div>

                    <div className="text-xs font-medium text-content-secondary mt-2">
                      {item.productTitle}
                    </div>

                    <div className="mt-2 text-xs text-content-tertiary flex items-center justify-between">
                      <span>Student: {item.user.name || item.user.email}</span>
                      <span className="font-mono">
                        Ref: {item.settlementReference || "None Provided"}
                      </span>
                    </div>

                    <div className="mt-3 pt-3 border-t border-border-subtle flex items-center justify-between">
                      <div className="text-[11px] text-content-muted">
                        Bank: {item.bankAccountSnapshot?.bankName || "Corporate Account"}
                      </div>
                      <div className="flex items-center space-x-2">
                        {item.receiptUrl && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPreviewReceiptUrl(item.receiptUrl)}
                            className="text-xs text-brand hover:text-brand"
                          >
                            <Eye className="w-3.5 h-3.5 mr-1" />
                            View Receipt
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={handleOpenWebConsole}
                          className="text-xs"
                        >
                          Verify in Web Console
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: INSTITUTIONAL BANK RAILS */}
          {activeMode === "BANK_RAILS" && (
            <div className="flex-1 flex flex-col h-full overflow-y-auto p-4 space-y-4">
              <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-elevated flex items-start space-x-3">
                <Shield className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                <div className="text-xs text-content-secondary">
                  <span className="font-bold text-content-primary">Banking Rail Protection:</span>{" "}
                  Account numbers and IBANs are automatically masked unless your session holds{" "}
                  <code className="text-[10px] bg-surface-base px-1 py-0.5 rounded font-mono text-brand">
                    commerce.payments.edit_details
                  </code>
                  . Modification of institutional banking credentials is restricted to SuperAdmins.
                </div>
              </div>

              {isLoading ? (
                <div className="flex flex-col items-center justify-center p-12 space-y-3">
                  <div className="w-6 h-6 rounded-full border-2 border-brand/30 border-t-brand animate-spin" />
                  <span className="text-xs text-content-muted">Loading bank rails...</span>
                </div>
              ) : bankAccounts.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-center">
                  <Building2 className="w-10 h-10 text-content-muted mb-2 opacity-50" />
                  <p className="text-sm font-semibold text-content-primary">
                    No bank accounts configured
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {bankAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="p-4 rounded-xl border border-border-base bg-surface-elevated space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-xs text-content-primary">
                            {acc.bankName}
                          </span>
                          <Badge variant="brand" size="sm">{acc.currency}</Badge>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          {acc.isDefault && (
                            <Badge variant="success" size="sm">DEFAULT</Badge>
                          )}
                          {acc.isEnabled ? (
                            <Badge variant="success" size="sm">ENABLED</Badge>
                          ) : (
                            <Badge variant="neutral" size="sm">DISABLED</Badge>
                          )}
                        </div>
                      </div>

                      <div className="text-xs text-content-secondary">
                        <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                          Title
                        </span>
                        <span className="font-medium text-content-primary">{acc.accountTitle}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                            Account Number
                          </span>
                          <span className="font-mono text-content-primary">
                            {acc.accountNumber || "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-content-muted block uppercase tracking-wider">
                            IBAN
                          </span>
                          <span className="font-mono text-content-primary">
                            {acc.iban || "—"}
                          </span>
                        </div>
                      </div>

                      {acc.instructions && (
                        <div className="p-2.5 rounded-lg bg-surface-base border border-border-subtle text-[11px] text-content-secondary">
                          <span className="font-semibold text-content-primary block mb-0.5">
                            Deposit Instructions:
                          </span>
                          {acc.instructions}
                        </div>
                      )}

                      <div className="text-[10px] text-content-muted flex items-center justify-between pt-2 border-t border-border-subtle">
                        <span>{acc.referencedAttemptsCount || 0} historical orders referenced</span>
                        <span>{acc.localMethod || "IBFT / Wire"}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT PANE: Order Inspector Drawer */}
        {selectedOrder ? (
          <div className="w-96 flex flex-col h-full bg-surface-elevated overflow-y-auto shrink-0 border-l border-border-base p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div>
                <span className="font-mono font-bold text-sm text-content-primary block">
                  {selectedOrder.orderNumber}
                </span>
                <span className="text-[11px] text-content-muted">
                  Created {new Date(selectedOrder.createdAt).toLocaleString()}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  selectedOrderIdRef.current = null;
                  setSelectedOrder(null);
                }}
                className="p-1 h-auto text-content-muted hover:text-content-primary"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>

            {/* Lifecycle Status & Amount */}
            <div className="p-3.5 rounded-xl border border-border-subtle bg-surface-base space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-content-secondary">Status:</span>
                {renderStatusBadge(selectedOrder.status)}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-content-secondary">Gross Amount:</span>
                <span className="font-mono font-bold text-sm text-content-primary">
                  {selectedOrder.amountFormatted}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-content-secondary">Settlement:</span>
                <span className="font-mono text-xs text-content-secondary">
                  {selectedOrder.settlementAmountFormatted}
                </span>
              </div>
            </div>

            {/* Customer Details */}
            <div className="space-y-1.5 text-xs">
              <span className="text-[10px] font-bold text-content-tertiary uppercase tracking-wider block">
                Customer
              </span>
              <div className="p-3 rounded-lg border border-border-subtle bg-surface-base space-y-1">
                <div className="font-medium text-content-primary">
                  {selectedOrder.user?.name || "Anonymous Student"}
                </div>
                <div className="text-content-secondary">{selectedOrder.user?.email}</div>
                {selectedOrder.pricingRegion && (
                  <Badge variant="neutral" size="sm">
                    Region: {selectedOrder.pricingRegion}
                  </Badge>
                )}
              </div>
            </div>

            {/* Product Purchased */}
            <div className="space-y-1.5 text-xs">
              <span className="text-[10px] font-bold text-content-tertiary uppercase tracking-wider block">
                Product / Purpose
              </span>
              <div className="p-3 rounded-lg border border-border-subtle bg-surface-base">
                <span className="font-medium text-content-primary block">
                  {selectedOrder.productTitle}
                </span>
                <span className="text-[11px] text-content-muted font-mono mt-0.5 block">
                  Purpose: {selectedOrder.purpose}
                </span>
              </div>
            </div>

            {/* Payment Attempts History */}
            <div className="space-y-2 text-xs">
              <span className="text-[10px] font-bold text-content-tertiary uppercase tracking-wider block">
                Payment Attempts
              </span>
              {loadingDetail ? (
                <div className="p-4 text-center text-content-muted">Loading attempt history...</div>
              ) : selectedOrderDetail?.paymentAttempts?.length > 0 ? (
                selectedOrderDetail.paymentAttempts.map((att: PaymentAttemptDTO) => (
                  <div
                    key={att.id}
                    className="p-3 rounded-lg border border-border-subtle bg-surface-base space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-content-primary">
                        Attempt #{att.attemptNumber}
                      </span>
                      {renderStatusBadge(att.status)}
                    </div>
                    <div className="text-[11px] text-content-secondary flex items-center justify-between">
                      <span>Method: {att.method}</span>
                      <span>Provider: {att.provider}</span>
                    </div>
                    {att.settlementReference && (
                      <div className="text-[10px] font-mono text-content-muted">
                        Ref: {att.settlementReference}
                      </div>
                    )}
                    {att.receiptUrl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setPreviewReceiptUrl(att.receiptUrl)}
                        className="text-xs text-brand p-0 h-auto"
                      >
                        <Eye className="w-3 h-3 mr-1" /> View Bank Receipt
                      </Button>
                    )}
                  </div>
                ))
              ) : (
                <div className="p-3 rounded-lg border border-border-subtle bg-surface-base text-content-muted text-xs">
                  {selectedOrder.latestAttempt ? (
                    <div>
                      Latest Attempt: {selectedOrder.latestAttempt.method} (
                      {selectedOrder.latestAttempt.provider}) —{" "}
                      {selectedOrder.latestAttempt.status}
                    </div>
                  ) : (
                    "No recorded payment attempts."
                  )}
                </div>
              )}
            </div>

            {/* Read-Only Notice */}
            <div className="p-3 rounded-xl border border-brand/20 bg-brand/5 text-[11px] text-content-secondary space-y-1">
              <div className="font-semibold text-brand flex items-center">
                <Shield className="w-3.5 h-3.5 mr-1" />
                Read-Only Audit Mode
              </div>
              <p>
                Financial mutations (wire approval/rejection, refund issuance, voiding) are governed
                by dual-authorization security protocols.
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Wire Receipt Preview Modal */}
      {previewReceiptUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-preview-title"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6 animate-in fade-in duration-200"
        >
          <div className="bg-surface-elevated max-w-2xl w-full max-h-[90vh] rounded-2xl border border-border-base flex flex-col overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-border-subtle flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <FileText className="w-4 h-4 text-brand" />
                <h3 id="receipt-preview-title" className="text-sm font-semibold text-content-primary">
                  Wire Transfer Deposit Receipt
                </h3>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPreviewReceiptUrl(null)}
                className="p-1 h-auto text-content-muted hover:text-content-primary"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center bg-black/40">
              <img
                src={previewReceiptUrl}
                alt="Bank Transfer Proof of Payment"
                className="max-w-full max-h-[70vh] rounded-lg object-contain shadow-md"
              />
            </div>
            <div className="p-3 border-t border-border-subtle bg-surface-elevated flex justify-end">
              <Button variant="secondary" size="sm" onClick={() => setPreviewReceiptUrl(null)}>
                Close Preview
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
