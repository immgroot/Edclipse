"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  CreditCard,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  Shield,
  Layers,
  Eye,
  Edit2,
  Ban,
  Wallet,
  BookOpen,
  Calendar,
  X,
  Clock,
  Archive,
  RotateCcw,
  Trash2,
  HelpCircle,
  FileText,
  ExternalLink,
  Building2,
  Save,
  Coins,
  MessageSquare,
  Settings,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatMoney } from "@/lib/payments/regional";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface PaymentRecord {
  id: string;
  orderNumber?: string | null;
  userId: string | null;
  courseId?: string | null;
  offerId?: string | null;
  amountMinor: number;
  currency: string;
  purpose: string;
  status: string;
  paymentMethod: string;
  externalReference?: string | null;
  notes?: string | null;
  voidReason?: string | null;
  voidedAt?: string | null;
  voidedByAdminId?: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  verifiedAt: string | null;
  offerNameSnapshot?: string | null;
  durationDaysSnapshot?: number | null;
  allowanceSnapshot?: number | null;
  loyaltyBonusSnapshot?: number | null;
  isBinned?: boolean;
  binnedAt?: string | null;
  binnedByAdminId?: string | null;
  binReason?: string | null;
  previousStatus?: string | null;
  canceledAt?: string | null;
  canceledBy?: string | null;
  cancellationSource?: string | null;
  cancellationReason?: string | null;
  amountFormatted?: string;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
    walletBalanceMinor?: number;
    walletCurrency?: string;
  } | null;
  course?: {
    id: string;
    title: string;
    slug: string;
  } | null;
}

interface UserOption {
  id: string;
  name: string;
  email: string;
  walletBalanceMinor?: number;
}

interface CourseOption {
  id: string;
  title: string;
  priceMinor: number;
}

interface OfferOption {
  id: string;
  name: string;
  durationDays: number;
  baseAllowance: number;
  bonusAllowance: number;
  priceMinor: number;
}

export default function AdminPaymentsPage() {
  const { hasCapability } = useAdminPermissions();
  const canVerify = hasCapability("commerce.payments.verify");
  const canReject = hasCapability("commerce.payments.reject");
  const canVoid = hasCapability("commerce.payments.void");
  const canRecord = hasCapability("commerce.payments.manual_record");
  const canRestore = hasCapability("commerce.payments.restore");
  const canExport = hasCapability("commerce.payments.data.export");
  const canEditRails = hasCapability("commerce.payments.edit_details") || hasCapability("system.settings.general.edit") || hasCapability("commerce.payments.verify");
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [usersList, setUsersList] = useState<UserOption[]>([]);
  const [coursesList, setCoursesList] = useState<CourseOption[]>([]);
  const [offersList, setOffersList] = useState<OfferOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Lifecycle Panels, Bank Transfer Queue & Rails Settings
  const [activePanel, setActivePanel] = useState<"active" | "bank_transfers" | "canceled" | "voided" | "bin" | "rail_settings">("active");
  const [panelCounts, setPanelCounts] = useState({
    active: 0,
    canceled: 0,
    voided: 0,
    bin: 0,
  });

  // Rail Settings State
  const [railConfig, setRailConfig] = useState<any>(null);
  const [isLoadingRails, setIsLoadingRails] = useState(false);
  const [isSavingRails, setIsSavingRails] = useState(false);
  const [railSaveSuccess, setRailSaveSuccess] = useState("");
  const [railSaveError, setRailSaveError] = useState("");

  // Bank Form State
  const [bankEnabled, setBankEnabled] = useState(false);
  const [bankName, setBankName] = useState("");
  const [bankTitle, setBankTitle] = useState("");
  const [bankAccNumber, setBankAccNumber] = useState("");
  const [bankIban, setBankIban] = useState("");
  const [bankSwift, setBankSwift] = useState("");
  const [bankRaast, setBankRaast] = useState("");
  const [bankInstructions, setBankInstructions] = useState("");
  const [ticketInstructions, setTicketInstructions] = useState("");
  const [discordSupportUrl, setDiscordSupportUrl] = useState("");

  // Payments 5.2: Multi-Currency Bank Accounts State (Inline Editor & Filters)
  const [bankAccountsList, setBankAccountsList] = useState<any[]>([]);
  const [isBankAccountEditorOpen, setIsBankAccountEditorOpen] = useState(false);
  const [editingBankAccount, setEditingBankAccount] = useState<any | null>(null);
  const [bankCurrencyFilter, setBankCurrencyFilter] = useState<"ALL" | "USD" | "PKR" | "INR">("ALL");
  const [bankStatusFilter, setBankStatusFilter] = useState<"ALL" | "ENABLED" | "DISABLED" | "ARCHIVED">("ALL");
  const [revealedBankAccountIds, setRevealedBankAccountIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteBankAccountId, setConfirmDeleteBankAccountId] = useState<string | null>(null);
  const [busyBankAccountId, setBusyBankAccountId] = useState<string | null>(null);
  const [bankAccNickname, setBankAccNickname] = useState("");
  const [bankAccInstitution, setBankAccInstitution] = useState("");
  const [bankAccPayeeTitle, setBankAccPayeeTitle] = useState("");
  const [bankAccNumField, setBankAccNumField] = useState("");
  const [bankAccIbanField, setBankAccIbanField] = useState("");
  const [bankAccSwiftField, setBankAccSwiftField] = useState("");
  const [bankAccRaastField, setBankAccRaastField] = useState("");
  const [bankAccRoutingField, setBankAccRoutingField] = useState("");
  const [bankAccLocalMethod, setBankAccLocalMethod] = useState("");
  const [bankAccCurrency, setBankAccCurrency] = useState<"USD" | "PKR" | "INR">("PKR");
  const [bankAccCustomInstructions, setBankAccCustomInstructions] = useState("");
  const [bankAccCurrencyVerified, setBankAccCurrencyVerified] = useState(true);
  const [bankAccIsDefault, setBankAccIsDefault] = useState(false);
  const [bankAccIsEnabled, setBankAccIsEnabled] = useState(false);
  const [bankAccDisplayOrder, setBankAccDisplayOrder] = useState("0");
  const [isSavingBankAccount, setIsSavingBankAccount] = useState(false);
  const [bankAccountModalError, setBankAccountModalError] = useState("");

  // Payments 5.2: Pricing Mode & FX Conversion State
  const [pricingMode, setPricingMode] = useState<"MANUAL" | "AUTO_FX">("MANUAL");
  const [fxRatePKR, setFxRatePKR] = useState("278.50");
  const [fxRateINR, setFxRateINR] = useState("84.00");
  const [fxMaxAgeMinutes, setFxMaxAgeMinutes] = useState("1440");
  const [fxRoundingMode, setFxRoundingMode] = useState<"NEAREST_UNIT" | "EXACT_MINOR" | "PSYCHOLOGICAL_99">("NEAREST_UNIT");
  const [fxRatesUpdatedAt, setFxRatesUpdatedAt] = useState<string | null>(null);
  const [fxAutoProviderEnabled, setFxAutoProviderEnabled] = useState(false);
  const [fxAutoProviderUrl, setFxAutoProviderUrl] = useState("https://open.er-api.com/v6/latest/USD");
  const [fxManualOverridePKR, setFxManualOverridePKR] = useState("");
  const [fxManualOverrideINR, setFxManualOverrideINR] = useState("");
  const [fxQuoteDurationMinutes, setFxQuoteDurationMinutes] = useState("15");
  const [fxRateHistory, setFxRateHistory] = useState<any[]>([]);
  const [isSyncingRates, setIsSyncingRates] = useState(false);
  const [fxSyncReason, setFxSyncReason] = useState("");
  const [previewUsdAmount, setPreviewUsdAmount] = useState("7.49");

  // Payments 5.3: Method Availability & Scheduled Maintenance State
  const [methodAvailabilityList, setMethodAvailabilityList] = useState<any[]>([]);
  const [editingAvailabilityKey, setEditingAvailabilityKey] = useState<string | null>(null);
  const [availFormStatus, setAvailFormStatus] = useState<
    "AVAILABLE" | "COMING_SOON" | "UNDER_MAINTENANCE" | "CURRENTLY_UNAVAILABLE" | "HIDDEN"
  >("AVAILABLE");
  const [availFormMessage, setAvailFormMessage] = useState("");
  const [availFormStartsAt, setAvailFormStartsAt] = useState("");
  const [availFormEndsAt, setAvailFormEndsAt] = useState("");
  const [availFormTimezone, setAvailFormTimezone] = useState("UTC");
  const [isSavingAvailability, setIsSavingAvailability] = useState<string | null>(null);
  const [availabilityError, setAvailabilityError] = useState("");
  const [availabilitySuccess, setAvailabilitySuccess] = useState("");

  // Bank Transfer Queue State
  const [bankOrders, setBankOrders] = useState<any[]>([]);
  const [bankQueueCount, setBankQueueCount] = useState(0);
  const [previewReceiptModal, setPreviewReceiptModal] = useState<any | null>(null);
  const [approveTransferModal, setApproveTransferModal] = useState<any | null>(null);
  const [approveStaffNotes, setApproveStaffNotes] = useState("");
  const [approveSettlementRef, setApproveSettlementRef] = useState("");
  const [approveFundsConfirmed, setApproveFundsConfirmed] = useState(true);
  const [isApprovingTransfer, setIsApprovingTransfer] = useState(false);
  const [approveTransferError, setApproveTransferError] = useState("");
  const [rejectTransferModal, setRejectTransferModal] = useState<any | null>(null);
  const [rejectTransferReason, setRejectTransferReason] = useState("");
  const [isRejectingTransfer, setIsRejectingTransfer] = useState(false);
  const [rejectTransferError, setRejectTransferError] = useState("");

  // Search filter
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [methodFilter, setMethodFilter] = useState("ALL");

  // Record payment modal
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // Record payment form fields
  const [selectedUserId, setSelectedUserId] = useState("");
  const [paymentPurpose, setPaymentPurpose] = useState<"WALLET_CREDIT" | "COURSE_PURCHASE" | "SUBSCRIPTION_PURCHASE" | "MANUAL">("WALLET_CREDIT");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [selectedOfferId, setSelectedOfferId] = useState("");
  const [amountDollars, setAmountDollars] = useState("50.00");
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [externalReference, setExternalReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [durationDays, setDurationDays] = useState(90);

  // View modal state
  const [viewPayment, setViewPayment] = useState<PaymentRecord | null>(null);

  // Edit modal state
  const [editPayment, setEditPayment] = useState<PaymentRecord | null>(null);
  const [editAmountDollars, setEditAmountDollars] = useState("");
  const [editPaymentMethod, setEditPaymentMethod] = useState("");
  const [editReference, setEditReference] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);
  const [editError, setEditError] = useState("");

  // Void modal state
  const [voidPayment, setVoidPayment] = useState<PaymentRecord | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [isVoiding, setIsVoiding] = useState(false);
  const [voidError, setVoidError] = useState("");

  // Bin modal state
  const [binPaymentModal, setBinPaymentModal] = useState<PaymentRecord | null>(null);
  const [binReason, setBinReason] = useState("");
  const [isBinning, setIsBinning] = useState(false);
  const [binError, setBinError] = useState("");

  // Restore modal state
  const [restorePaymentModal, setRestorePaymentModal] = useState<PaymentRecord | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState("");

  // Permanent Delete modal state
  const [permanentDeleteModal, setPermanentDeleteModal] = useState<PaymentRecord | null>(null);
  const [isDeletingPermanently, setIsDeletingPermanently] = useState(false);
  const [permanentDeleteError, setPermanentDeleteError] = useState("");

  // Verification & Rejection state
  const [isVerifyingPayment, setIsVerifyingPayment] = useState<string | null>(null);
  const [rejectPaymentModal, setRejectPaymentModal] = useState<PaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [isRejectingPayment, setIsRejectingPayment] = useState(false);
  const [rejectError, setRejectError] = useState("");
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadData = async (panel = activePanel) => {
    try {
      setIsLoading(true);
      const [paymentsRes, usersRes, coursesRes, offersRes, bankOrdersRes] = await Promise.all([
        fetch(`/api/admin/payments?panel=${panel === "bank_transfers" ? "active" : panel}`, { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/courses", { cache: "no-store" }),
        fetch("/api/admin/offers", { cache: "no-store" }).catch(() => null),
        fetch("/api/admin/payments/orders?method=BANK_TRANSFER", { cache: "no-store" }).catch(() => null),
      ]);

      if (paymentsRes.ok) {
        const pData = await paymentsRes.json();
        setPayments(pData.payments || []);
        if (pData.counts) {
          setPanelCounts(pData.counts);
        }
      }

      if (bankOrdersRes && bankOrdersRes.ok) {
        const bData = await bankOrdersRes.json();
        setBankOrders(bData.orders || []);
        setBankQueueCount(bData.underReviewCount || 0);
      }

      if (usersRes.ok) {
        const uData = await usersRes.json();
        setUsersList(uData.users || []);
        if (uData.users?.length > 0 && !selectedUserId) {
          setSelectedUserId(uData.users[0].id);
        }
      }

      if (coursesRes.ok) {
        const cData = await coursesRes.json();
        setCoursesList(cData.courses || []);
        if (cData.courses?.length > 0 && !selectedCourseId) {
          setSelectedCourseId(cData.courses[0].id);
        }
      }

      if (offersRes && offersRes.ok) {
        const oData = await offersRes.json();
        setOffersList(oData.offers || []);
        if (oData.offers?.length > 0 && !selectedOfferId) {
          setSelectedOfferId(oData.offers[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load payments data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handlePurposeChange = (purpose: typeof paymentPurpose) => {
    setPaymentPurpose(purpose);
    setSubmitError("");

    if (purpose === "WALLET_CREDIT") {
      setAmountDollars("50.00");
    } else if (purpose === "COURSE_PURCHASE") {
      const found = coursesList.find((c) => c.id === selectedCourseId) || coursesList[0];
      if (found && found.priceMinor > 0) {
        setAmountDollars((found.priceMinor / 100).toFixed(2));
      } else {
        setAmountDollars("49.00");
      }
    } else if (purpose === "SUBSCRIPTION_PURCHASE") {
      const foundOffer = offersList.find((o) => o.id === selectedOfferId) || offersList[0];
      if (foundOffer && foundOffer.priceMinor > 0) {
        setAmountDollars((foundOffer.priceMinor / 100).toFixed(2));
      } else {
        setAmountDollars("19.00");
      }
    }
  };

  const handleCourseChange = (courseId: string) => {
    setSelectedCourseId(courseId);
    if (paymentPurpose === "COURSE_PURCHASE") {
      const found = coursesList.find((c) => c.id === courseId);
      if (found && found.priceMinor > 0) {
        setAmountDollars((found.priceMinor / 100).toFixed(2));
      }
    }
  };

  const handleOfferChange = (offerId: string) => {
    setSelectedOfferId(offerId);
    if (paymentPurpose === "SUBSCRIPTION_PURCHASE") {
      const found = offersList.find((o) => o.id === offerId);
      if (found && found.priceMinor > 0) {
        setAmountDollars((found.priceMinor / 100).toFixed(2));
      }
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const amountMinor = Math.round(parseFloat(amountDollars) * 100);
    if (isNaN(amountMinor) || amountMinor < 0) {
      setSubmitError("Please enter a valid payment amount.");
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");

    try {
      const payload: any = {
        userId: selectedUserId,
        purpose: paymentPurpose,
        amountMinor,
        paymentMethod,
        externalReference: externalReference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
      };

      if (paymentPurpose === "COURSE_PURCHASE") {
        payload.courseId = selectedCourseId;
        payload.durationDays = typeof durationDays === "number" && durationDays > 0 ? durationDays : undefined;
      } else if (paymentPurpose === "SUBSCRIPTION_PURCHASE") {
        payload.offerId = selectedOfferId || undefined;
        payload.durationDays = typeof durationDays === "number" && durationDays > 0 ? durationDays : undefined;
      }

      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || "Failed to record payment.");
        setIsSubmitting(false);
        return;
      }

      setIsRecordModalOpen(false);
      setExternalReference("");
      setPaymentNotes("");
      loadData();
    } catch {
      setSubmitError("Connection error while recording payment.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit Payment Handlers
  const openEditModal = (p: PaymentRecord) => {
    setEditPayment(p);
    setEditAmountDollars((p.amountMinor / 100).toFixed(2));
    setEditPaymentMethod(p.paymentMethod);
    setEditReference(p.externalReference || "");
    setEditNotes(p.notes || "");
    setEditError("");
  };

  const handleUpdatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPayment || isUpdating) return;

    const amountMinor = Math.round(parseFloat(editAmountDollars) * 100);
    if (isNaN(amountMinor) || amountMinor < 0) {
      setEditError("Please enter a valid amount.");
      return;
    }

    setIsUpdating(true);
    setEditError("");

    try {
      const res = await fetch(`/api/admin/payments/${editPayment.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor,
          paymentMethod: editPaymentMethod,
          externalReference: editReference.trim() || null,
          notes: editNotes.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setEditError(data.error || "Failed to update payment.");
        setIsUpdating(false);
        return;
      }

      setEditPayment(null);
      loadData();
    } catch {
      setEditError("Connection error while updating payment.");
    } finally {
      setIsUpdating(false);
    }
  };

  // Void Payment Handlers
  const openVoidModal = (p: PaymentRecord) => {
    setVoidPayment(p);
    setVoidReason("");
    setVoidError("");
  };

  const handleVoidPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidPayment || isVoiding) return;

    if (!voidReason.trim()) {
      setVoidError("A void reason is required.");
      return;
    }

    setIsVoiding(true);
    setVoidError("");

    try {
      const res = await fetch(`/api/admin/payments/${voidPayment.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidReason.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        setVoidError(data.error || "Failed to void payment.");
        setIsVoiding(false);
        return;
      }

      setVoidPayment(null);
      loadData();
    } catch {
      setVoidError("Connection error while voiding payment.");
    } finally {
      setIsVoiding(false);
    }
  };

  const handleVerifyPayment = async (paymentId: string) => {
    if (isVerifyingPayment) return;
    setIsVerifyingPayment(paymentId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}/verify`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: data.message || "Payment verified successfully!",
        });
        await loadData();
        if (viewPayment?.id === paymentId) {
          setViewPayment(null);
        }
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to verify payment.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error verifying payment." });
    } finally {
      setIsVerifyingPayment(null);
    }
  };

  const handleRejectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPaymentModal || isRejectingPayment) return;
    if (!rejectReason.trim()) {
      setRejectError("A rejection reason is required.");
      return;
    }
    setIsRejectingPayment(true);
    setRejectError("");
    try {
      const res = await fetch(`/api/admin/payments/${rejectPaymentModal.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Payment ${rejectPaymentModal.orderNumber || rejectPaymentModal.id} has been rejected.`,
        });
        setRejectPaymentModal(null);
        setRejectReason("");
        await loadData();
        if (viewPayment?.id === rejectPaymentModal.id) {
          setViewPayment(null);
        }
      } else {
        setRejectError(data.error || "Failed to reject payment.");
      }
    } catch {
      setRejectError("Network error rejecting payment.");
    } finally {
      setIsRejectingPayment(false);
    }
  };

  const loadRailConfig = async () => {
    try {
      setIsLoadingRails(true);
      setRailSaveError("");
      const res = await fetch("/api/admin/payments/config", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setRailConfig(data);
        if (data.bankTransfer) {
          setBankEnabled(Boolean(data.bankTransfer.bankTransferEnabled));
          setBankName(data.bankTransfer.bankName || "");
          setBankTitle(data.bankTransfer.bankAccountTitle || "");
          setBankAccNumber(data.bankTransfer.bankAccountNumber || "");
          setBankIban(data.bankTransfer.bankIban || "");
          setBankSwift(data.bankTransfer.bankSwiftCode || "");
          setBankRaast(data.bankTransfer.bankRaastId || "");
          setBankInstructions(data.bankTransfer.paymentInstructions || "");
          if (Array.isArray(data.bankTransfer.bankAccounts)) {
            setBankAccountsList(data.bankTransfer.bankAccounts);
          }
        }
        if (data.pricing) {
          setPricingMode(data.pricing.pricingMode === "AUTO_FX" ? "AUTO_FX" : "MANUAL");
          if (typeof data.pricing.fxRatePKR === "number") {
            setFxRatePKR(String(data.pricing.fxRatePKR));
          }
          if (typeof data.pricing.fxRateINR === "number") {
            setFxRateINR(String(data.pricing.fxRateINR));
          }
          if (typeof data.pricing.fxMaxAgeMinutes === "number") {
            setFxMaxAgeMinutes(String(data.pricing.fxMaxAgeMinutes));
          }
          if (data.pricing.fxRoundingMode) {
            setFxRoundingMode(data.pricing.fxRoundingMode);
          }
          setFxRatesUpdatedAt(data.pricing.fxRatesUpdatedAt || null);
          setFxAutoProviderEnabled(Boolean(data.pricing.fxAutoProviderEnabled));
          if (data.pricing.fxAutoProviderUrl) {
            setFxAutoProviderUrl(data.pricing.fxAutoProviderUrl);
          }
          if (typeof data.pricing.fxManualOverridePKR === "number") {
            setFxManualOverridePKR(String(data.pricing.fxManualOverridePKR));
          } else {
            setFxManualOverridePKR("");
          }
          if (typeof data.pricing.fxManualOverrideINR === "number") {
            setFxManualOverrideINR(String(data.pricing.fxManualOverrideINR));
          } else {
            setFxManualOverrideINR("");
          }
          if (typeof data.pricing.fxQuoteDurationMinutes === "number") {
            setFxQuoteDurationMinutes(String(data.pricing.fxQuoteDurationMinutes));
          }
          if (Array.isArray(data.pricing.rateHistory)) {
            setFxRateHistory(data.pricing.rateHistory);
          }
        }
        if (data.supportFallback) {
          setTicketInstructions(data.supportFallback.paymentTicketInstructions || "");
          setDiscordSupportUrl(data.supportFallback.discordSupportUrl || "");
        }
        if (Array.isArray(data.methodAvailability)) {
          setMethodAvailabilityList(data.methodAvailability);
        }
      } else {
        setRailSaveError(data.error || "Failed to load payment rail config.");
      }
    } catch {
      setRailSaveError("Network error loading payment rail config.");
    } finally {
      setIsLoadingRails(false);
    }
  };

  const toLocalDateTimeInput = (iso?: string | null) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const openAvailabilityEditor = (entry: any) => {
    setEditingAvailabilityKey(entry.key);
    setAvailFormStatus(entry.adminStatus || "AVAILABLE");
    setAvailFormMessage(entry.customMessage || "");
    setAvailFormStartsAt(toLocalDateTimeInput(entry.maintenanceStartsAt));
    setAvailFormEndsAt(toLocalDateTimeInput(entry.maintenanceEndsAt));
    setAvailFormTimezone(
      entry.maintenanceTimezone ||
        (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC") ||
        "UTC"
    );
    setAvailabilityError("");
  };

  const handleQuickStatusChange = async (
    methodKey: string,
    newStatus: "AVAILABLE" | "COMING_SOON" | "UNDER_MAINTENANCE" | "CURRENTLY_UNAVAILABLE" | "HIDDEN"
  ) => {
    try {
      setIsSavingAvailability(methodKey);
      setAvailabilityError("");
      setAvailabilitySuccess("");
      const res = await fetch("/api/admin/payments/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          methodKey,
          adminStatus: newStatus,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.methodAvailability)) {
          setMethodAvailabilityList(data.methodAvailability);
        } else {
          await loadRailConfig();
        }
        setAvailabilitySuccess(data.message || `Updated ${methodKey} status to ${newStatus}.`);
        setTimeout(() => setAvailabilitySuccess(""), 4000);
      } else {
        setAvailabilityError(data.error || "Failed to update payment method availability.");
      }
    } catch {
      setAvailabilityError("Network error updating payment method availability.");
    } finally {
      setIsSavingAvailability(null);
    }
  };

  const handleSaveMethodAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAvailabilityKey) return;
    try {
      setIsSavingAvailability(editingAvailabilityKey);
      setAvailabilityError("");
      setAvailabilitySuccess("");
      const res = await fetch("/api/admin/payments/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          methodKey: editingAvailabilityKey,
          adminStatus: availFormStatus,
          customMessage: availFormMessage.trim() || null,
          maintenanceStartsAt: availFormStartsAt ? new Date(availFormStartsAt).toISOString() : null,
          maintenanceEndsAt: availFormEndsAt ? new Date(availFormEndsAt).toISOString() : null,
          maintenanceTimezone: availFormTimezone.trim() || "UTC",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.methodAvailability)) {
          setMethodAvailabilityList(data.methodAvailability);
        } else {
          await loadRailConfig();
        }
        setEditingAvailabilityKey(null);
        setAvailabilitySuccess(data.message || "Payment method availability and maintenance schedule saved.");
        setTimeout(() => setAvailabilitySuccess(""), 4000);
      } else {
        setAvailabilityError(data.error || "Failed to save payment method availability.");
      }
    } catch {
      setAvailabilityError("Network error saving payment method availability.");
    } finally {
      setIsSavingAvailability(null);
    }
  };

  const handleSaveRailConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSavingRails(true);
      setRailSaveSuccess("");
      setRailSaveError("");

      const res = await fetch("/api/admin/payments/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankTransferEnabled: bankEnabled,
          bankName,
          bankAccountTitle: bankTitle,
          bankAccountNumber: bankAccNumber,
          bankIban,
          bankSwiftCode: bankSwift,
          bankRaastId: bankRaast,
          paymentInstructions: bankInstructions,
          paymentTicketInstructions: ticketInstructions,
          discordSupportUrl,
          pricingMode,
          fxRatePKR: fxRatePKR ? Number(fxRatePKR) : null,
          fxRateINR: fxRateINR ? Number(fxRateINR) : null,
          fxMaxAgeMinutes: fxMaxAgeMinutes ? Number(fxMaxAgeMinutes) : 1440,
          fxRoundingMode,
          fxAutoProviderEnabled,
          fxAutoProviderUrl,
          fxManualOverridePKR: fxManualOverridePKR.trim() ? Number(fxManualOverridePKR) : null,
          fxManualOverrideINR: fxManualOverrideINR.trim() ? Number(fxManualOverrideINR) : null,
          fxQuoteDurationMinutes: fxQuoteDurationMinutes ? Number(fxQuoteDurationMinutes) : 15,
          reason: fxSyncReason.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setRailSaveSuccess("Payment rail & pricing configuration saved successfully!");
        setFxSyncReason("");
        setTimeout(() => setRailSaveSuccess(""), 4000);
        loadRailConfig();
      } else {
        setRailSaveError(data.error || "Failed to save payment rail configuration.");
      }
    } catch {
      setRailSaveError("Network error saving configuration.");
    } finally {
      setIsSavingRails(false);
    }
  };

  const handleSyncProviderRates = async () => {
    try {
      setIsSyncingRates(true);
      setRailSaveError("");
      const res = await fetch("/api/admin/payments/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          syncRatesFromProvider: true,
          reason: fxSyncReason.trim() || "Manual provider sync from admin dashboard",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setRailSaveSuccess("Exchange rates successfully synced from live provider!");
        setFxSyncReason("");
        setTimeout(() => setRailSaveSuccess(""), 4000);
        await loadRailConfig();
      } else {
        setRailSaveError(data.error || "Failed to sync exchange rates from provider.");
      }
    } catch {
      setRailSaveError("Network error syncing exchange rates.");
    } finally {
      setIsSyncingRates(false);
    }
  };

  const maskClientBankIdentifier = (value?: string | null, isIban = false) => {
    const trimmed = (value || "").trim();
    if (!trimmed) return null;
    const compact = trimmed.replace(/\s+/g, "");
    if (isIban && compact.length > 8) {
      return `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`;
    }
    if (compact.length > 4) {
      return `•••• ${compact.slice(-4)}`;
    }
    return "••••";
  };

  const toggleRevealBankAccount = (accountId: string) => {
    setRevealedBankAccountIds((prev) => ({
      ...prev,
      [accountId]: !prev[accountId],
    }));
  };

  // Single inline editor at a time: opening Add resets and closes any active Edit state
  const openAddBankAccountInline = () => {
    setEditingBankAccount(null);
    setBankAccNickname("");
    setBankAccInstitution("");
    setBankAccPayeeTitle("");
    setBankAccNumField("");
    setBankAccIbanField("");
    setBankAccSwiftField("");
    setBankAccRaastField("");
    setBankAccRoutingField("");
    setBankAccLocalMethod("");
    setBankAccCurrency(bankCurrencyFilter !== "ALL" ? bankCurrencyFilter : "PKR");
    setBankAccCustomInstructions("");
    setBankAccCurrencyVerified(true);
    setBankAccIsDefault(false);
    setBankAccIsEnabled(false); // Strictly disabled by default on creation
    setBankAccDisplayOrder("0");
    setBankAccountModalError("");
    setConfirmDeleteBankAccountId(null);
    setIsBankAccountEditorOpen(true);
  };

  // Single inline editor at a time: opening Edit switches the inline editor to the selected account
  const openEditBankAccountInline = (acc: any) => {
    setEditingBankAccount(acc);
    setBankAccNickname(acc.nickname || "");
    setBankAccInstitution(acc.bankName || "");
    setBankAccPayeeTitle(acc.accountTitle || "");
    setBankAccNumField(acc.accountNumber || "");
    setBankAccIbanField(acc.iban || "");
    setBankAccSwiftField(acc.swiftCode || "");
    setBankAccRaastField(acc.raastId || "");
    setBankAccRoutingField(acc.routingNumber || "");
    setBankAccLocalMethod(acc.localMethod || "");
    setBankAccCurrency(acc.currency || "PKR");
    setBankAccCustomInstructions(acc.instructions || "");
    setBankAccCurrencyVerified(Boolean(acc.currencyVerified));
    setBankAccIsDefault(Boolean(acc.isDefault || acc.isDefaultForCurrency));
    setBankAccIsEnabled(Boolean(acc.isEnabled) && !Boolean(acc.isArchived));
    setBankAccDisplayOrder(String(typeof acc.displayOrder === "number" ? acc.displayOrder : 0));
    setBankAccountModalError("");
    setConfirmDeleteBankAccountId(null);
    setIsBankAccountEditorOpen(true);
  };

  const closeBankAccountInlineEditor = () => {
    setIsBankAccountEditorOpen(false);
    setEditingBankAccount(null);
    setBankAccountModalError("");
  };

  const handleSaveBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSavingBankAccount(true);
      setBankAccountModalError("");

      const parsedDisplayOrder = Number.parseInt(bankAccDisplayOrder, 10);
      const payload = {
        nickname: bankAccNickname.trim() || null,
        bankName: bankAccInstitution.trim(),
        accountTitle: bankAccPayeeTitle.trim(),
        accountNumber: bankAccNumField.trim() || null,
        iban: bankAccIbanField.trim() || null,
        swiftCode: bankAccSwiftField.trim() || null,
        raastId: bankAccRaastField.trim() || null,
        routingNumber: bankAccRoutingField.trim() || null,
        localMethod: bankAccLocalMethod.trim() || null,
        currency: bankAccCurrency,
        instructions: bankAccCustomInstructions.trim() || null,
        currencyVerified: bankAccCurrencyVerified,
        isDefault: bankAccIsDefault,
        displayOrder: Number.isFinite(parsedDisplayOrder) ? parsedDisplayOrder : 0,
        // New accounts and archived accounts remain disabled until explicitly enabled
        isEnabled: editingBankAccount && !editingBankAccount.isArchived ? bankAccIsEnabled : false,
      };

      const url = editingBankAccount
        ? `/api/admin/payments/bank-accounts/${editingBankAccount.id}`
        : "/api/admin/payments/bank-accounts";
      const method = editingBankAccount ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setIsBankAccountEditorOpen(false);
        setEditingBankAccount(null);
        setActionNotice({
          type: "success",
          text: data.message || "Bank account saved successfully.",
        });
        await loadRailConfig();
      } else {
        setBankAccountModalError(data.error || "Failed to save bank account.");
      }
    } catch {
      setBankAccountModalError("Network error saving bank account.");
    } finally {
      setIsSavingBankAccount(false);
    }
  };

  const handleToggleBankAccountEnabled = async (acc: any) => {
    if (busyBankAccountId) return;
    try {
      setBusyBankAccountId(acc.id);
      const res = await fetch(`/api/admin/payments/bank-accounts/${acc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isEnabled: !acc.isEnabled,
          action: !acc.isEnabled ? "ENABLE" : "DISABLE",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `${acc.nickname || acc.bankName} (${acc.currency}) is now ${
            !acc.isEnabled ? "enabled" : "disabled"
          }.`,
        });
        await loadRailConfig();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to toggle bank account status.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error toggling bank account." });
    } finally {
      setBusyBankAccountId(null);
    }
  };

  const handleSetDefaultBankAccount = async (acc: any) => {
    if (busyBankAccountId) return;
    try {
      setBusyBankAccountId(acc.id);
      const res = await fetch(`/api/admin/payments/bank-accounts/${acc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isDefault: true,
          action: "SET_DEFAULT",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `${acc.nickname || acc.bankName} set as the sole default receiving account for ${acc.currency}.`,
        });
        await loadRailConfig();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to set default bank account.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error setting default account." });
    } finally {
      setBusyBankAccountId(null);
    }
  };

  const handleArchiveBankAccount = async (acc: any) => {
    if (busyBankAccountId) return;
    try {
      setBusyBankAccountId(acc.id);
      const res = await fetch(`/api/admin/payments/bank-accounts/${acc.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (editingBankAccount?.id === acc.id) {
          closeBankAccountInlineEditor();
        }
        setConfirmDeleteBankAccountId(null);
        setActionNotice({
          type: "success",
          text: `${acc.nickname || acc.bankName} (${acc.currency}) has been archived and disabled for future checkouts.`,
        });
        await loadRailConfig();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to archive bank account.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error archiving bank account." });
    } finally {
      setBusyBankAccountId(null);
    }
  };

  const handleRestoreBankAccount = async (acc: any) => {
    if (busyBankAccountId) return;
    try {
      setBusyBankAccountId(acc.id);
      const res = await fetch(`/api/admin/payments/bank-accounts/${acc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isArchived: false,
          isEnabled: false,
          action: "RESTORE",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `${acc.nickname || acc.bankName} (${acc.currency}) has been restored (disabled by default until explicitly enabled).`,
        });
        await loadRailConfig();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to restore bank account.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error restoring bank account." });
    } finally {
      setBusyBankAccountId(null);
    }
  };

  const handlePermanentDeleteBankAccount = async (acc: any) => {
    if (busyBankAccountId) return;
    try {
      setBusyBankAccountId(acc.id);
      const res = await fetch(`/api/admin/payments/bank-accounts/${acc.id}?permanent=true`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (editingBankAccount?.id === acc.id) {
          closeBankAccountInlineEditor();
        }
        setConfirmDeleteBankAccountId(null);
        setActionNotice({
          type: "success",
          text: `${acc.nickname || acc.bankName} (${acc.currency}) has been permanently deleted.`,
        });
        await loadRailConfig();
      } else {
        setConfirmDeleteBankAccountId(null);
        setActionNotice({
          type: "error",
          text: data.error || "Cannot permanently delete bank account.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error deleting bank account." });
    } finally {
      setBusyBankAccountId(null);
    }
  };

  const handlePanelChange = (panel: "active" | "bank_transfers" | "canceled" | "voided" | "bin" | "rail_settings") => {
    setActivePanel(panel);
    setStatusFilter("ALL");
    if (panel === "rail_settings") {
      loadRailConfig();
    } else {
      loadData(panel);
    }
  };

  const handleApproveTransfer = async () => {
    if (!approveTransferModal || isApprovingTransfer) return;
    if (approveFundsConfirmed !== true) {
      setApproveTransferError("You must confirm that the actual settled funds were received in the destination bank account before approving.");
      return;
    }
    if (!approveSettlementRef.trim()) {
      setApproveTransferError("A bank-issued settlement reference (Raast ID, UTR, wire reference, or statement ID) is required before approving.");
      return;
    }
    if (!approveTransferModal.latestAttempt?.receiptKey) {
      setApproveTransferError("Cannot approve bank transfer without a reviewed student receipt key.");
      return;
    }
    try {
      setIsApprovingTransfer(true);
      setApproveTransferError("");
      const expectedSettledAmountMinor =
        approveTransferModal.latestAttempt?.settlementAmountMinor ??
        approveTransferModal.settlementAmountMinor ??
        approveTransferModal.amountMinor;
      const expectedSettledCurrency =
        approveTransferModal.latestAttempt?.settlementCurrency ||
        approveTransferModal.settlementCurrency ||
        approveTransferModal.currency;

      const res = await fetch(`/api/admin/payments/orders/${approveTransferModal.id}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffNotes: approveStaffNotes.trim() || undefined,
          settlementReference: approveSettlementRef.trim(),
          fundsReceivedConfirmed: true,
          settledAmountMinor: expectedSettledAmountMinor,
          settledCurrency: expectedSettledCurrency,
          receiptKey: approveTransferModal.latestAttempt.receiptKey,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Bank transfer order ${approveTransferModal.orderNumber} successfully approved and fulfilled.`,
        });
        setApproveTransferModal(null);
        setApproveStaffNotes("");
        setApproveSettlementRef("");
        setApproveFundsConfirmed(false);
        await loadData(activePanel);
      } else {
        setApproveTransferError(data.error || "Failed to approve bank transfer.");
      }
    } catch (err: any) {
      setApproveTransferError(err.message || "Network error approving transfer.");
    } finally {
      setIsApprovingTransfer(false);
    }
  };

  const handleRejectTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTransferModal || isRejectingTransfer) return;
    if (!rejectTransferReason.trim()) {
      setRejectTransferError("A rejection reason is required for student notification.");
      return;
    }
    try {
      setIsRejectingTransfer(true);
      setRejectTransferError("");
      const res = await fetch(`/api/admin/payments/orders/${rejectTransferModal.id}/reject-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: rejectTransferReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Bank transfer order ${rejectTransferModal.orderNumber} rejected.`,
        });
        setRejectTransferModal(null);
        setRejectTransferReason("");
        await loadData(activePanel);
      } else {
        setRejectTransferError(data.error || "Failed to reject bank transfer.");
      }
    } catch (err: any) {
      setRejectTransferError(err.message || "Network error rejecting transfer.");
    } finally {
      setIsRejectingTransfer(false);
    }
  };

  const handleConfirmBin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!binPaymentModal || isBinning) return;
    try {
      setIsBinning(true);
      setBinError("");
      const res = await fetch(`/api/admin/payments/${binPaymentModal.id}/bin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: binReason.trim() || "Moved to Bin by administrator" }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: data.message || "Payment moved to Bin." });
        setBinPaymentModal(null);
        setBinReason("");
        await loadData();
      } else {
        setBinError(data.error || "Failed to move payment to Bin.");
      }
    } catch (err: any) {
      setBinError(err.message || "Network error.");
    } finally {
      setIsBinning(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePaymentModal || isRestoring) return;
    try {
      setIsRestoring(true);
      setRestoreError("");
      const res = await fetch(`/api/admin/payments/${restorePaymentModal.id}/restore`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: data.message || "Payment restored." });
        setRestorePaymentModal(null);
        await loadData();
      } else {
        setRestoreError(data.error || "Failed to restore payment.");
      }
    } catch (err: any) {
      setRestoreError(err.message || "Network error.");
    } finally {
      setIsRestoring(false);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentDeleteModal || isDeletingPermanently) return;
    try {
      setIsDeletingPermanently(true);
      setPermanentDeleteError("");
      const res = await fetch(`/api/admin/payments/${permanentDeleteModal.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: data.message || "Payment permanently deleted." });
        setPermanentDeleteModal(null);
        await loadData();
      } else {
        setPermanentDeleteError(data.error || "Failed to delete payment.");
      }
    } catch (err: any) {
      setPermanentDeleteError(err.message || "Network error.");
    } finally {
      setIsDeletingPermanently(false);
    }
  };

  // Filtered Payments
  const filteredPayments = payments.filter((p) => {
    if (activePanel === "active" && statusFilter !== "ALL") {
      if (statusFilter === "VERIFIED") {
        if (!["VERIFIED", "MANUALLY_VERIFIED", "COMPLETED", "PAID"].includes(p.status)) return false;
      } else if (p.status !== statusFilter) {
        return false;
      }
    }
    if (activePanel === "active" && methodFilter !== "ALL") {
      if (p.paymentMethod !== methodFilter) return false;
    }
    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase();
    const studentName = p.user?.name?.toLowerCase() || "";
    const studentEmail = p.user?.email?.toLowerCase() || "";
    const courseTitle = p.course?.title?.toLowerCase() || "";
    const offerTitle = p.offerNameSnapshot?.toLowerCase() || "";
    const orderNum = p.orderNumber?.toLowerCase() || "";
    const ref = p.externalReference?.toLowerCase() || "";
    const notes = p.notes?.toLowerCase() || "";
    const purpose = p.purpose?.toLowerCase() || "";

    return (
      studentName.includes(query) ||
      studentEmail.includes(query) ||
      courseTitle.includes(query) ||
      offerTitle.includes(query) ||
      orderNum.includes(query) ||
      ref.includes(query) ||
      notes.includes(query) ||
      purpose.includes(query)
    );
  });

  // Filtered Bank Transfer Orders
  const filteredBankOrders = bankOrders.filter((bo) => {
    if (activePanel === "bank_transfers" && statusFilter !== "ALL") {
      if (statusFilter === "UNDER_REVIEW" && bo.latestAttempt?.status !== "UNDER_REVIEW") return false;
      if (statusFilter === "VERIFIED" && bo.status !== "FULFILLED") return false;
      if (statusFilter === "REJECTED" && bo.status !== "FAILED" && bo.latestAttempt?.status !== "FAILED") return false;
      if (statusFilter === "AWAITING_PAYMENT" && bo.status !== "PENDING") return false;
    }
    if (!searchQuery.trim()) return true;

    const query = searchQuery.toLowerCase();
    const studentName = bo.user?.name?.toLowerCase() || "";
    const studentEmail = bo.user?.email?.toLowerCase() || "";
    const orderNum = bo.orderNumber?.toLowerCase() || "";
    const title = bo.productTitle?.toLowerCase() || "";
    const purpose = bo.purpose?.toLowerCase() || "";

    return (
      studentName.includes(query) ||
      studentEmail.includes(query) ||
      orderNum.includes(query) ||
      title.includes(query) ||
      purpose.includes(query)
    );
  });

  const totalCollectedMinor = payments
    .filter((p) => p.status !== "VOIDED" && p.status !== "REJECTED")
    .reduce((acc, p) => acc + (p.amountMinor || 0), 0);

  const totalVoidedCount = payments.filter((p) => p.status === "VOIDED").length;
  const totalAwaitingCount = payments.filter((p) => p.status === "AWAITING_PAYMENT" || p.status === "UNDER_REVIEW").length;

  return (
    <div className="space-y-8 animate-fade-in max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b dark:border-[#272732] border-stone-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-violet-500 dark:text-violet-400 uppercase tracking-wider mb-1 font-bold">
            <Shield className="w-3.5 h-3.5" />
            <span>Platform Billing &amp; Financial Ledger</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Payments &amp; Paid Grants
          </h1>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
            Manage verified student payments, student wallet credits, paid course purchases, and membership grants.
          </p>
        </div>

        {canRecord && (
          <button
            onClick={() => {
              setIsRecordModalOpen(true);
              setSubmitError("");
            }}
            className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-violet-600/20 active:scale-95 transition-all flex items-center gap-2 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>+ Record Payment</span>
          </button>
        )}
      </div>

      {/* Action Notice */}
      {actionNotice && (
        <div
          className={`p-4 rounded-2xl text-xs flex items-center justify-between gap-3 animate-fade-in ${
            actionNotice.type === "success"
              ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/10 border border-rose-500/30 text-rose-300"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {actionNotice.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{actionNotice.text}</span>
          </div>
          <button
            onClick={() => setActionNotice(null)}
            className="text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 text-sm font-bold px-1"
          >
            ×
          </button>
        </div>
      )}

      {/* 5 Lifecycle & Bank Queue Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <button
          onClick={() => handlePanelChange("active")}
          className={`p-4 sm:p-5 rounded-2xl border text-left transition-all cursor-pointer ${
            activePanel === "active"
              ? "dark:bg-[#181824] bg-stone-100 border-emerald-500/50 shadow-lg shadow-emerald-950/20"
              : "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
          }`}
        >
          <span className="text-[11px] font-medium text-emerald-400 uppercase tracking-wider block">
            Active Records
          </span>
          <div className="text-2xl font-extrabold text-stone-900 dark:text-stone-100 mt-1 font-mono">
            {panelCounts.active}
          </div>
          <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">Pending &amp; Completed</span>
        </button>

        <button
          onClick={() => handlePanelChange("bank_transfers")}
          className={`p-4 sm:p-5 rounded-2xl border text-left transition-all cursor-pointer ${
            activePanel === "bank_transfers"
              ? "dark:bg-[#181824] bg-stone-100 border-purple-500/50 shadow-lg shadow-purple-950/20"
              : "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
          }`}
        >
          <span className="text-[11px] font-medium text-purple-400 uppercase tracking-wider block">
            Bank Transfers
          </span>
          <div className="text-2xl font-extrabold text-purple-400 mt-1 font-mono">
            {bankQueueCount}
          </div>
          <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">Review Queue</span>
        </button>

        <button
          onClick={() => handlePanelChange("canceled")}
          className={`p-4 sm:p-5 rounded-2xl border text-left transition-all cursor-pointer ${
            activePanel === "canceled"
              ? "dark:bg-[#181824] bg-stone-100 border-amber-500/50 shadow-lg shadow-amber-950/20"
              : "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
          }`}
        >
          <span className="text-[11px] font-medium text-amber-400 uppercase tracking-wider block">
            Canceled
          </span>
          <div className="text-2xl font-extrabold text-amber-400 mt-1 font-mono">
            {panelCounts.canceled}
          </div>
          <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">Student/Admin Canceled</span>
        </button>

        <button
          onClick={() => handlePanelChange("voided")}
          className={`p-4 sm:p-5 rounded-2xl border text-left transition-all cursor-pointer ${
            activePanel === "voided"
              ? "dark:bg-[#181824] bg-stone-100 border-rose-500/50 shadow-lg shadow-rose-950/20"
              : "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
          }`}
        >
          <span className="text-[11px] font-medium text-rose-400 uppercase tracking-wider block">
            Voided Ledger
          </span>
          <div className="text-2xl font-extrabold text-rose-400 mt-1 font-mono">
            {panelCounts.voided}
          </div>
          <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">Reversed &amp; Inactive</span>
        </button>

        <button
          onClick={() => handlePanelChange("bin")}
          className={`p-4 sm:p-5 rounded-2xl border text-left transition-all cursor-pointer ${
            activePanel === "bin"
              ? "dark:bg-[#181824] bg-stone-100 border-zinc-500 shadow-lg"
              : "dark:bg-[#12121a] bg-white dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300"
          }`}
        >
          <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
            Payment Bin
          </span>
          <div className="text-2xl font-extrabold text-stone-700 dark:text-stone-300 mt-1 font-mono">
            {panelCounts.bin}
          </div>
          <span className="text-[10px] text-stone-400 dark:text-stone-500 mt-0.5 block">Soft-Deleted Records</span>
        </button>
      </div>

      {/* PANEL TABS */}
      <div className="flex items-center gap-2 border-b dark:border-[#272732] border-stone-200 pb-2 overflow-x-auto">
          {[
            { id: "active", label: "Active", count: panelCounts.active, color: "text-emerald-400" },
            { id: "bank_transfers", label: "Bank Transfer Queue", count: bankQueueCount, color: "text-purple-400" },
            { id: "canceled", label: "Canceled", count: panelCounts.canceled, color: "text-amber-400" },
            { id: "voided", label: "Voided", count: panelCounts.voided, color: "text-rose-400" },
            { id: "bin", label: "Bin", count: panelCounts.bin, color: "text-stone-500 dark:text-stone-400" },
            { id: "rail_settings", label: "Rails & Configuration", count: null, color: "text-blue-400" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => handlePanelChange(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                activePanel === tab.id
                  ? "dark:bg-[#181824] bg-stone-100 text-stone-900 dark:text-stone-100 border dark:border-[#272732] border-stone-300 shadow-sm"
                  : "dark:bg-[#181824] bg-stone-100 hover:dark:bg-[#12121a] hover:bg-stone-200/60 text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 border dark:border-[#272732] border-stone-200"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                  activePanel === tab.id ? "bg-zinc-700 text-white" : "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500"
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {activePanel === "rail_settings" ? (
          <div className="space-y-6 animate-fade-in">
            {/* Top Security & Gateways Header */}
            <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b dark:border-[#272732] border-stone-200 pb-4">
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <Shield className="w-5 h-5 text-emerald-400" />
                    <span>Payment Rails & Gateway Management</span>
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                    Configure online checkout rails and manual bank transfer instructions. Server credentials and API keys are strictly protected.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadRailConfig}
                  disabled={isLoadingRails}
                  className="px-3 py-1.5 rounded-xl border dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRails ? "animate-spin text-amber-400" : ""}`} />
                  <span>Refresh Status</span>
                </button>
              </div>

              {/* Status Grid */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* 1. Wallet Rail */}
                <div className="p-4 rounded-xl border border-purple-500/30 bg-purple-950/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Wallet className="w-4 h-4 text-purple-400" />
                      <span>Edclipse Wallet</span>
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Active
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Internal ledger account balance checkout. Always active for courses & subscriptions.
                  </p>
                </div>

                {/* 2. Safepay Card Rail */}
                <div className="p-4 rounded-xl border border-blue-500/30 bg-blue-950/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-blue-400" />
                      <span>Credit/Debit Card</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      railConfig?.automatedRails?.CARD?.operational
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                        : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                    }`}>
                      {railConfig?.automatedRails?.CARD?.operational ? "Operational" : "Offline / Unset"}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Safepay Gateway ({railConfig?.automatedRails?.CARD?.environment || "sandbox"}). Managed via server environment flags.
                  </p>
                </div>

                {/* 3. NOWPayments Crypto Rail */}
                <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-950/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-amber-400" />
                      <span>Cryptocurrency</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      railConfig?.automatedRails?.CRYPTO?.operational
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                        : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                    }`}>
                      {railConfig?.automatedRails?.CRYPTO?.operational ? "Operational" : "Offline / Unset"}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    NOWPayments ({railConfig?.automatedRails?.CRYPTO?.environment || "sandbox"}). BTC, ETH, USDT, SOL.
                  </p>
                </div>

                {/* 4. Bank Transfer Rail */}
                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-950/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-emerald-400" />
                      <span>Bank Transfer</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      bankEnabled
                        ? railConfig?.bankTransfer?.isOperational
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                          : "bg-amber-500/20 text-amber-300 border-amber-500/30"
                        : "dark:bg-[#181824] bg-stone-100 text-stone-400 dark:text-stone-500 dark:border-[#272732] border-stone-300"
                    }`}>
                      {bankEnabled
                        ? railConfig?.bankTransfer?.isOperational
                          ? "Operational"
                          : "Missing Details"
                        : "Disabled"}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Direct wire/Raast transfers with receipt verification queue. Configured below.
                  </p>
                </div>
              </div>
            </div>

            {/* Payments 5.3: Payment Method Availability & Maintenance Controls (5 Statuses) */}
            <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-4">
                <div>
                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <Settings className="w-4 h-4 text-sky-400" />
                    <span>Payment Method Availability &amp; Scheduled Maintenance Controls</span>
                  </h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Control each payment method and currency independently using five presentation statuses:{" "}
                    <strong>Available</strong>, <strong>Coming Soon</strong>, <strong>Under Maintenance</strong>,{" "}
                    <strong>Currently Unavailable</strong>, or <strong>Hidden</strong>. Unconfigured rails cannot be forced into live Available status.
                  </p>
                </div>
              </div>

              {availabilitySuccess && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{availabilitySuccess}</span>
                </div>
              )}

              {availabilityError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{availabilityError}</span>
                </div>
              )}

              {/* Inline Method Availability & Maintenance Editor */}
              {editingAvailabilityKey && canEditRails && (
                <form
                  onSubmit={handleSaveMethodAvailability}
                  className="dark:bg-[#181824] bg-stone-50/90 border border-sky-500/30 rounded-2xl p-5 space-y-4 shadow-xl text-xs"
                >
                  <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
                    <div>
                      <h5 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                        <Settings className="w-3.5 h-3.5 text-sky-400" />
                        <span>
                          Configure Availability &amp; Maintenance —{" "}
                          {methodAvailabilityList.find((m) => m.key === editingAvailabilityKey)?.label || editingAvailabilityKey}
                        </span>
                      </h5>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                        Configure presentation status, custom student-facing notice, and optional scheduled maintenance window.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingAvailabilityKey(null)}
                      className="px-2.5 py-1 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 text-xs font-semibold cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">Admin Presentation Status</label>
                      <select
                        value={availFormStatus}
                        onChange={(e) => setAvailFormStatus(e.target.value as any)}
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-semibold focus:border-sky-500"
                      >
                        <option value="AVAILABLE">Available (Live when ready)</option>
                        <option value="COMING_SOON">Coming Soon</option>
                        <option value="UNDER_MAINTENANCE">Under Maintenance</option>
                        <option value="CURRENTLY_UNAVAILABLE">Currently Unavailable</option>
                        <option value="HIDDEN">Hidden from Students</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">Maintenance Starts At (Optional)</label>
                      <input
                        type="datetime-local"
                        value={availFormStartsAt}
                        onChange={(e) => setAvailFormStartsAt(e.target.value)}
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-stone-900 dark:text-stone-100 focus:border-sky-500"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">Maintenance Ends At (Optional)</label>
                      <input
                        type="datetime-local"
                        value={availFormEndsAt}
                        onChange={(e) => setAvailFormEndsAt(e.target.value)}
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-stone-900 dark:text-stone-100 focus:border-sky-500"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">Timezone (IANA)</label>
                      <input
                        type="text"
                        value={availFormTimezone}
                        onChange={(e) => setAvailFormTimezone(e.target.value)}
                        placeholder="e.g. Asia/Karachi or UTC"
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-stone-900 dark:text-stone-100 focus:border-sky-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                      Custom Student Status Message (Optional — overrides default status text)
                    </label>
                    <input
                      type="text"
                      value={availFormMessage}
                      onChange={(e) => setAvailFormMessage(e.target.value)}
                      placeholder="e.g. Scheduled maintenance from 2:00 AM to 4:00 AM PKT. Please use PKR Bank Transfer in the meantime."
                      className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-sky-500"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
                    <button
                      type="button"
                      onClick={() => {
                        setAvailFormStartsAt("");
                        setAvailFormEndsAt("");
                        setAvailFormMessage("");
                      }}
                      className="px-3 py-1.5 rounded-xl dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-500 dark:text-stone-400 text-[11px] font-semibold cursor-pointer"
                    >
                      Clear Schedule &amp; Message
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingAvailability === editingAvailabilityKey}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                    >
                      {isSavingAvailability === editingAvailabilityKey ? "Saving..." : "Save Method Availability"}
                    </button>
                  </div>
                </form>
              )}

              {/* Method Availability Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {methodAvailabilityList.map((m) => {
                  const eff = m.effectiveStatus;
                  const statusBadgeStyle =
                    eff === "AVAILABLE"
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/35"
                      : eff === "COMING_SOON"
                      ? "bg-sky-500/20 text-sky-300 border-sky-500/35"
                      : eff === "UNDER_MAINTENANCE"
                      ? "bg-amber-500/20 text-amber-300 border-amber-500/35"
                      : eff === "HIDDEN"
                      ? "dark:bg-[#12121a] bg-stone-50 text-stone-400 dark:text-stone-500 dark:border-[#272732] border-stone-200"
                      : "bg-rose-500/15 text-rose-300 border-rose-500/30";

                  const statusLabel =
                    eff === "AVAILABLE"
                      ? "Available"
                      : eff === "COMING_SOON"
                      ? "Coming Soon"
                      : eff === "UNDER_MAINTENANCE"
                      ? "Under Maintenance"
                      : eff === "HIDDEN"
                      ? "Hidden"
                      : "Currently Unavailable";

                  return (
                    <div
                      key={m.key}
                      className={`p-4 rounded-xl border flex flex-col justify-between gap-3 text-xs ${
                        editingAvailabilityKey === m.key
                          ? "border-sky-500/60 bg-sky-950/10"
                          : eff === "AVAILABLE"
                          ? "border-emerald-500/25 bg-emerald-950/10"
                          : "dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-100"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold dark:bg-[#12121a] bg-stone-50 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-200">
                                {m.currencyScope}
                              </span>
                              <span className="font-bold text-stone-900 dark:text-stone-100">{m.label}</span>
                            </div>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono block mt-0.5">
                              {m.category} &bull; {m.key}
                            </span>
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${statusBadgeStyle}`}>
                            {statusLabel}
                          </span>
                        </div>

                        <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                          {m.publicMessage || m.description}
                        </p>

                        <div className="p-2 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-[10px] space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-stone-400 dark:text-stone-500">Backend Readiness:</span>
                            <span className={m.isReady ? "text-emerald-400 font-semibold" : "text-amber-400 font-semibold"}>
                              {m.isReady ? "Prerequisites Met" : "Not Ready"}
                            </span>
                          </div>
                          <p className="text-stone-500 dark:text-stone-400 font-mono text-[10px]">{m.readinessReason}</p>
                          {(m.maintenanceStartsAt || m.maintenanceEndsAt) && (
                            <p className="text-amber-300 font-mono text-[10px] pt-1 border-t dark:border-[#272732] border-stone-200">
                              Window: {m.maintenanceStartsAt ? new Date(m.maintenanceStartsAt).toLocaleString() : "Now"} &rarr;{" "}
                              {m.maintenanceEndsAt ? new Date(m.maintenanceEndsAt).toLocaleString() : "Open"} ({m.maintenanceTimezone || "UTC"})
                            </p>
                          )}
                        </div>
                      </div>

                      {canEditRails && (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
                          <select
                            aria-label={`Status for ${m.label}`}
                            value={m.adminStatus}
                            disabled={isSavingAvailability === m.key}
                            onChange={(e) => handleQuickStatusChange(m.key, e.target.value as any)}
                            className="dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-stone-800 dark:text-stone-200 focus:border-sky-500 cursor-pointer"
                          >
                            <option value="AVAILABLE">Available</option>
                            <option value="COMING_SOON">Coming Soon</option>
                            <option value="UNDER_MAINTENANCE">Under Maintenance</option>
                            <option value="CURRENTLY_UNAVAILABLE">Currently Unavailable</option>
                            <option value="HIDDEN">Hidden</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => openAvailabilityEditor(m)}
                            className="px-2.5 py-1 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-300 text-stone-700 dark:text-stone-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Schedule / Message</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Priority 1: Multi-Currency Bank Accounts (USD, PKR, INR) — Full-Width Inline Editor & Card Management */}
            <div className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-4">
                <div>
                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-400" />
                    <span>Receiving Bank Accounts (USD / PKR / INR)</span>
                  </h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Configure unlimited USD, PKR, and INR receiving bank accounts. New and restored accounts default to disabled until verified and explicitly enabled.
                  </p>
                </div>

                {canEditRails && (
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    {isBankAccountEditorOpen && editingBankAccount === null ? (
                      <button
                        type="button"
                        onClick={closeBankAccountInlineEditor}
                        className="px-4 py-2 rounded-xl text-xs font-bold dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Close Inline Editor</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={openAddBankAccountInline}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-lg shadow-emerald-600/20 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Bank Account</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Full-Width Responsive Inline Add / Edit Bank Account Form (Single Editor Active at a Time) */}
              {isBankAccountEditorOpen && canEditRails && (
                <form
                  onSubmit={handleSaveBankAccount}
                  aria-label={editingBankAccount ? "Edit Receiving Bank Account Form" : "Add Receiving Bank Account Form"}
                  className="dark:bg-[#181824] bg-stone-50/90 border border-emerald-500/30 rounded-2xl p-6 space-y-6 shadow-xl"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Building2 className="w-4 h-4 text-emerald-400" />
                        <h5 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {editingBankAccount
                            ? `Edit Receiving Bank Account — ${editingBankAccount.nickname || editingBankAccount.bankName}`
                            : "Add Receiving Bank Account"}
                        </h5>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                            editingBankAccount
                              ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {editingBankAccount ? `Editing (${editingBankAccount.currency})` : "New Account • Disabled by Default"}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
                        {editingBankAccount
                          ? "Update institutional bank details, settlement currency verification, or default routing priority. Historical payment snapshots remain immutable."
                          : "Enter institutional receiving credentials for USD, PKR, or INR. New accounts are saved as Disabled by default and never auto-activate."}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={closeBankAccountInlineEditor}
                      className="px-3 py-1.5 rounded-xl dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>

                  {bankAccountModalError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                      <span>{bankAccountModalError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Account Nickname / Display Label <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={bankAccNickname}
                        onChange={(e) => setBankAccNickname(e.target.value)}
                        placeholder="e.g. Meezan PKR Primary / Mercury USD Wire"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Settlement Currency <span className="text-rose-400">*</span>
                      </label>
                      <select
                        value={bankAccCurrency}
                        onChange={(e) => setBankAccCurrency(e.target.value as "USD" | "PKR" | "INR")}
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono font-bold text-stone-900 dark:text-stone-100 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="PKR">PKR — Pakistani Rupee (Rs)</option>
                        <option value="USD">USD — US Dollar ($)</option>
                        <option value="INR">INR — Indian Rupee (₹)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Bank / Financial Institution Name <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={bankAccInstitution}
                        onChange={(e) => setBankAccInstitution(e.target.value)}
                        placeholder="e.g. Meezan Bank, HBL, Mercury, HDFC Bank..."
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Account Holder / Beneficiary Title <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={bankAccPayeeTitle}
                        onChange={(e) => setBankAccPayeeTitle(e.target.value)}
                        placeholder="e.g. Edclipse Education Pvt Ltd"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Account Number
                      </label>
                      <input
                        type="text"
                        value={bankAccNumField}
                        onChange={(e) => setBankAccNumField(e.target.value)}
                        placeholder="e.g. 01020304050607"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        IBAN (International Bank Account Number)
                      </label>
                      <input
                        type="text"
                        value={bankAccIbanField}
                        onChange={(e) => setBankAccIbanField(e.target.value)}
                        placeholder="e.g. PK36MEZN0001020304050607"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        SWIFT / BIC Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={bankAccSwiftField}
                        onChange={(e) => setBankAccSwiftField(e.target.value)}
                        placeholder="e.g. MEZNPKKA / EVOLUS44"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Routing / ABA / Sort / IFSC Code (Optional)
                      </label>
                      <input
                        type="text"
                        value={bankAccRoutingField}
                        onChange={(e) => setBankAccRoutingField(e.target.value)}
                        placeholder="e.g. 084009519 (ABA) or HDFC0001234 (IFSC)"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Local Settlement Rail / Wallet Type (Optional)
                      </label>
                      <input
                        type="text"
                        value={bankAccLocalMethod}
                        onChange={(e) => setBankAccLocalMethod(e.target.value)}
                        placeholder="e.g. Raast / JazzCash / Easypaisa / SadaPay / ACH / UPI"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                      <div className="flex items-center gap-1 flex-wrap mt-1.5">
                        {bankAccCurrency === "PKR" &&
                          ["Raast / IBAN", "JazzCash", "Easypaisa", "SadaPay"].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => {
                                setBankAccLocalMethod(preset);
                                if (preset !== "Raast / IBAN" && !bankAccInstitution) {
                                  setBankAccInstitution(preset);
                                }
                              }}
                              className="px-2 py-0.5 rounded dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-[10px] text-stone-700 dark:text-stone-300 cursor-pointer"
                            >
                              {preset}
                            </button>
                          ))}
                        {bankAccCurrency === "USD" &&
                          ["ACH / Fedwire", "SWIFT Wire"].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setBankAccLocalMethod(preset)}
                              className="px-2 py-0.5 rounded dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-[10px] text-stone-700 dark:text-stone-300 cursor-pointer"
                            >
                              {preset}
                            </button>
                          ))}
                        {bankAccCurrency === "INR" &&
                          ["UPI / IMPS / NEFT"].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setBankAccLocalMethod(preset)}
                              className="px-2 py-0.5 rounded dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 text-[10px] text-stone-700 dark:text-stone-300 cursor-pointer"
                            >
                              {preset}
                            </button>
                          ))}
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Raast ID / UPI ID / Fast Payment Alias (Optional)
                      </label>
                      <input
                        type="text"
                        value={bankAccRaastField}
                        onChange={(e) => setBankAccRaastField(e.target.value)}
                        placeholder="e.g. payments@edclipse or edclipse@hdfcbank"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Display Priority Order
                      </label>
                      <input
                        type="number"
                        value={bankAccDisplayOrder}
                        onChange={(e) => setBankAccDisplayOrder(e.target.value)}
                        placeholder="0"
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Account-Specific Student Instructions */}
                  <div className="space-y-4 pt-2 border-t dark:border-[#272732] border-stone-200 text-xs">
                    <div>
                      <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                        Account-Specific Student Checkout Instructions
                      </label>
                      <textarea
                        rows={3}
                        value={bankAccCustomInstructions}
                        onChange={(e) => setBankAccCustomInstructions(e.target.value)}
                        placeholder="Instructions displayed to students when they select this specific bank account at checkout (e.g. include Order Reference in wire memo, upload screenshot after transfer)..."
                        className="w-full dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Verification, Default & Activation Controls */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t dark:border-[#272732] border-stone-200 text-xs">
                    <label className="flex items-start gap-3 p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 cursor-pointer hover:dark:border-[#272732] hover:border-stone-300 transition-colors">
                      <input
                        type="checkbox"
                        checked={bankAccCurrencyVerified}
                        onChange={(e) => setBankAccCurrencyVerified(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded text-emerald-500 dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-300 cursor-pointer"
                      />
                      <div>
                        <span className="font-bold text-stone-800 dark:text-stone-200 block">
                          Verify {bankAccCurrency} Capability
                        </span>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 block mt-0.5">
                          Confirm this bank account natively accepts <strong>{bankAccCurrency}</strong> settlements. Required before enabling.
                        </span>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 cursor-pointer hover:dark:border-[#272732] hover:border-stone-300 transition-colors">
                      <input
                        type="checkbox"
                        checked={bankAccIsDefault}
                        disabled={Boolean(editingBankAccount?.isArchived)}
                        onChange={(e) => setBankAccIsDefault(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded text-emerald-500 dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-300 cursor-pointer disabled:opacity-40"
                      />
                      <div>
                        <span className="font-bold text-stone-800 dark:text-stone-200 block">
                          Default Account for {bankAccCurrency}
                        </span>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 block mt-0.5">
                          Only one default account is allowed per currency. Selecting this automatically unsets any other {bankAccCurrency} default.
                        </span>
                      </div>
                    </label>

                    {editingBankAccount && !editingBankAccount.isArchived ? (
                      <label className="flex items-start gap-3 p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 cursor-pointer hover:dark:border-[#272732] hover:border-stone-300 transition-colors">
                        <input
                          type="checkbox"
                          checked={bankAccIsEnabled}
                          onChange={(e) => setBankAccIsEnabled(e.target.checked)}
                          className="w-4 h-4 mt-0.5 rounded text-emerald-500 dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-300 cursor-pointer"
                        />
                        <div>
                          <span className="font-bold text-stone-800 dark:text-stone-200 block">
                            Enable for Student Checkout
                          </span>
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 block mt-0.5">
                            When enabled (and global Bank Transfer rail is on), students paying in {bankAccCurrency} can select this account.
                          </span>
                        </div>
                      </label>
                    ) : (
                      <div className="flex items-start gap-3 p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 opacity-85">
                        <Shield className="w-4 h-4 mt-0.5 text-amber-400 shrink-0" />
                        <div>
                          <span className="font-bold text-stone-800 dark:text-stone-200 block">
                            {editingBankAccount?.isArchived ? "Archived Account (Disabled)" : "Disabled on Creation (Safe Default)"}
                          </span>
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 block mt-0.5">
                            {editingBankAccount?.isArchived
                              ? "Restore this account first before enabling it for student checkout."
                              : "New bank accounts are always saved as Disabled. You can enable the account from its card once saved."}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Form Submit Actions */}
                  <div className="pt-3 border-t dark:border-[#272732] border-stone-200 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={closeBankAccountInlineEditor}
                      className="px-4 py-2.5 rounded-xl text-xs font-semibold dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingBankAccount}
                      className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-lg shadow-emerald-600/30 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {isSavingBankAccount ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving Account...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>{editingBankAccount ? "Save Account Changes" : "Create Bank Account"}</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Currency & Status Filters Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-xl dark:bg-[#181824] bg-stone-50/70 border dark:border-[#272732] border-stone-200/90 text-xs">
                {/* Currency Filter Pills */}
                <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter bank accounts by currency">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400 font-semibold mr-1">Currency:</span>
                  {(["ALL", "USD", "PKR", "INR"] as const).map((curr) => {
                    const count =
                      curr === "ALL"
                        ? bankAccountsList.length
                        : bankAccountsList.filter((a) => a.currency === curr).length;
                    const active = bankCurrencyFilter === curr;
                    return (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setBankCurrencyFilter(curr)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                          active
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : "dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200"
                        }`}
                      >
                        <span>{curr === "ALL" ? "All Currencies" : curr}</span>
                        <span className="px-1.5 py-0.2 rounded dark:bg-[#181824] bg-stone-100 text-[10px] text-stone-700 dark:text-stone-300">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Filter bank accounts by status">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400 font-semibold mr-1">Status:</span>
                  {(
                    [
                      { key: "ALL", label: "All" },
                      { key: "ENABLED", label: "Enabled" },
                      { key: "DISABLED", label: "Disabled" },
                      { key: "ARCHIVED", label: "Archived" },
                    ] as const
                  ).map((st) => {
                    const count = bankAccountsList.filter((a) => {
                      const matchesCurr =
                        bankCurrencyFilter === "ALL" || a.currency === bankCurrencyFilter;
                      if (!matchesCurr) return false;
                      if (st.key === "ENABLED") return !a.isArchived && a.isEnabled;
                      if (st.key === "DISABLED") return !a.isArchived && !a.isEnabled;
                      if (st.key === "ARCHIVED") return Boolean(a.isArchived);
                      return true;
                    }).length;
                    const active = bankStatusFilter === st.key;
                    return (
                      <button
                        key={st.key}
                        type="button"
                        onClick={() => setBankStatusFilter(st.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                          active
                            ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
                            : "dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200"
                        }`}
                      >
                        <span>{st.label}</span>
                        <span className="px-1.5 py-0.2 rounded dark:bg-[#181824] bg-stone-100 font-mono text-[10px] text-stone-700 dark:text-stone-300">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Filtered Bank Account Cards */}
              {(() => {
                const visibleBankAccounts = bankAccountsList.filter((a) => {
                  if (bankCurrencyFilter !== "ALL" && a.currency !== bankCurrencyFilter) {
                    return false;
                  }
                  if (bankStatusFilter === "ENABLED") return !a.isArchived && Boolean(a.isEnabled);
                  if (bankStatusFilter === "DISABLED") return !a.isArchived && !Boolean(a.isEnabled);
                  if (bankStatusFilter === "ARCHIVED") return Boolean(a.isArchived);
                  return true;
                });

                if (visibleBankAccounts.length === 0) {
                  return (
                    <div className="p-6 rounded-xl border border-dashed dark:border-[#272732] border-stone-200 dark:bg-[#181824]/50 bg-stone-100/50 text-center space-y-2">
                      <Building2 className="w-6 h-6 text-stone-400 dark:text-stone-500 mx-auto" />
                      <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        {bankAccountsList.length === 0
                          ? "No Dedicated Multi-Currency Bank Accounts Configured"
                          : "No Bank Accounts Match Selected Filters"}
                      </p>
                      <p className="text-[11px] text-stone-400 dark:text-stone-500 max-w-md mx-auto">
                        {bankAccountsList.length === 0
                          ? 'Click "Add Bank Account" above to configure USD, PKR, or INR receiving accounts. Students will only see enabled accounts matching their order currency.'
                          : "Try switching the Currency or Status filter pills above, or add a new receiving bank account."}
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {visibleBankAccounts.map((acct) => {
                      const isDefault = Boolean(acct.isDefault || acct.isDefaultForCurrency) && !acct.isArchived;
                      const isRevealed = Boolean(revealedBankAccountIds[acct.id]);
                      const isBeingEdited = isBankAccountEditorOpen && editingBankAccount?.id === acct.id;
                      const refCount = typeof acct.referencedAttemptsCount === "number" ? acct.referencedAttemptsCount : 0;
                      const activeRefs = typeof acct.activeAttemptsCount === "number" ? acct.activeAttemptsCount : 0;
                      const completedRefs = typeof acct.completedAttemptsCount === "number" ? acct.completedAttemptsCount : 0;
                      const cancelledRefs = typeof acct.cancelledOrExpiredAttemptsCount === "number" ? acct.cancelledOrExpiredAttemptsCount : 0;
                      const isReceivingLive = Boolean(
                        acct.isReceivingLivePayments ??
                          (bankEnabled && acct.isEnabled && !acct.isArchived && acct.currencyVerified)
                      );
                      const canDeleteAccount = refCount === 0;
                      const isConfirmingDelete = confirmDeleteBankAccountId === acct.id;
                      const isBusy = busyBankAccountId === acct.id;

                      const displayedAccountNumber = isRevealed
                        ? acct.accountNumber
                        : acct.maskedAccountNumber || maskClientBankIdentifier(acct.accountNumber, false);
                      const displayedIban = isRevealed
                        ? acct.iban
                        : acct.maskedIban || maskClientBankIdentifier(acct.iban, true);

                      return (
                        <div
                          key={acct.id}
                          className={`p-5 rounded-xl border transition-all space-y-3.5 flex flex-col justify-between ${
                            isBeingEdited
                              ? "border-amber-500/60 bg-amber-950/10 ring-1 ring-amber-500/30"
                              : acct.isArchived
                              ? "dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50/40 opacity-75"
                              : acct.isEnabled
                              ? "border-emerald-500/30 bg-emerald-950/10"
                              : "dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50/70"
                          }`}
                        >
                          <div className="space-y-3">
                            {/* Card Header */}
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                      acct.currency === "USD"
                                        ? "bg-sky-500/20 text-sky-300 border-sky-500/30"
                                        : acct.currency === "INR"
                                        ? "bg-violet-500/20 text-violet-300 border-violet-500/30"
                                        : "bg-indigo-500/20 text-indigo-300 border-indigo-500/30"
                                    }`}
                                  >
                                    {acct.currency}
                                  </span>
                                  <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                                    {acct.nickname || acct.bankName}
                                  </span>
                                  {isDefault && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                      Default ({acct.currency})
                                    </span>
                                  )}
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                                      acct.currencyVerified
                                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                                        : "bg-rose-500/10 text-rose-300 border-rose-500/25"
                                    }`}
                                  >
                                    {acct.currencyVerified ? `Verified ${acct.currency}` : "Unverified Currency"}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border ${
                                      isReceivingLive
                                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                        : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200"
                                    }`}
                                  >
                                    {isReceivingLive ? "Actively Receiving Payments" : "Not Receiving"}
                                  </span>
                                  {isBeingEdited && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-500/20 text-amber-200 border border-amber-500/40">
                                      Editing Inline
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                                  {acct.bankName} &bull; <span className="text-stone-700 dark:text-stone-300">{acct.accountTitle}</span>
                                  {acct.localMethod ? ` • ${acct.localMethod}` : ""}
                                </p>
                              </div>

                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border shrink-0 ${
                                  acct.isArchived
                                    ? "bg-amber-950/60 text-amber-300 border-amber-700/40"
                                    : acct.isEnabled
                                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                    : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-300"
                                }`}
                              >
                                {acct.isArchived ? "Archived" : acct.isEnabled ? "Enabled" : "Disabled"}
                              </span>
                            </div>

                            {/* Masked Credentials Box */}
                            <div className="dark:bg-[#12121a] bg-stone-50/75 border dark:border-[#272732] border-stone-200 rounded-xl p-3 space-y-2 font-mono text-[11px]">
                              <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200/70 pb-1.5">
                                <span className="text-[9px] uppercase tracking-wider text-stone-400 dark:text-stone-500 font-sans font-semibold">
                                  Account Identifiers ({isRevealed ? "Full View" : "Masked"})
                                </span>
                                {(acct.accountNumber || acct.iban) && (
                                  <button
                                    type="button"
                                    onClick={() => toggleRevealBankAccount(acct.id)}
                                    className="text-[10px] font-sans font-semibold text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" />
                                    <span>{isRevealed ? "Mask Numbers" : "Reveal Numbers"}</span>
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {displayedAccountNumber && (
                                  <div>
                                    <span className="text-stone-400 dark:text-stone-500 block text-[9px] uppercase">Account Number</span>
                                    <span className="text-stone-800 dark:text-stone-200 font-bold">{displayedAccountNumber}</span>
                                  </div>
                                )}
                                {displayedIban && (
                                  <div className="sm:col-span-2">
                                    <span className="text-stone-400 dark:text-stone-500 block text-[9px] uppercase">IBAN</span>
                                    <span className="text-stone-800 dark:text-stone-200 break-all">{displayedIban}</span>
                                  </div>
                                )}
                                {acct.swiftCode && (
                                  <div>
                                    <span className="text-stone-400 dark:text-stone-500 block text-[9px] uppercase">SWIFT / BIC</span>
                                    <span className="text-stone-800 dark:text-stone-200">{acct.swiftCode}</span>
                                  </div>
                                )}
                                {acct.routingNumber && (
                                  <div>
                                    <span className="text-stone-400 dark:text-stone-500 block text-[9px] uppercase">Routing / IFSC</span>
                                    <span className="text-stone-800 dark:text-stone-200">{acct.routingNumber}</span>
                                  </div>
                                )}
                                {acct.raastId && (
                                  <div className="sm:col-span-2">
                                    <span className="text-stone-400 dark:text-stone-500 block text-[9px] uppercase">Raast / UPI / Fast Payment Alias</span>
                                    <span className="text-stone-800 dark:text-stone-200">{acct.raastId}</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Custom Instructions & Payment Reference Protection Metadata */}
                            <div className="space-y-2 text-[11px] text-stone-500 dark:text-stone-400">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="truncate max-w-md">
                                  {acct.instructions ? (
                                    <span title={acct.instructions} className="text-stone-500 dark:text-stone-400 italic">
                                      &ldquo;{acct.instructions}&rdquo;
                                    </span>
                                  ) : (
                                    <span className="text-stone-400 dark:text-stone-500">Uses global checkout instructions</span>
                                  )}
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono shrink-0 border ${
                                    refCount > 0
                                      ? "bg-purple-500/10 text-purple-300 border-purple-500/25"
                                      : "dark:bg-[#12121a] bg-stone-50 text-stone-500 dark:text-stone-400 dark:border-[#272732] border-stone-200"
                                  }`}
                                >
                                  {refCount > 0
                                    ? `Referenced by ${refCount} payment(s) (${activeRefs} active/review, ${completedRefs} completed, ${cancelledRefs} cancelled/expired)`
                                    : "0 payment references • Deletable"}
                                </span>
                              </div>
                              {refCount > 0 && (
                                <div className="p-2.5 rounded-lg dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-[10px] text-stone-500 dark:text-stone-400 leading-relaxed">
                                  {acct.deleteRestrictionReason ||
                                    "Permanent Delete is disabled because historical payment attempt records reference this account's snapshot. Use Archive to retire this account from student checkout while preserving audit history (archived accounts can be Restored into Disabled state at any time)."}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Per-Account Actions Bar: Edit, Enable/Disable, Set Default, Archive/Restore, Delete */}
                          {canEditRails && (
                            <div className="pt-3 border-t dark:border-[#272732] border-stone-200 space-y-2">
                              {isConfirmingDelete ? (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs">
                                  <span className="text-rose-200 font-medium">
                                    Permanently delete <strong>{acct.nickname || acct.bankName}</strong>? This cannot be undone.
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmDeleteBankAccountId(null)}
                                      className="px-2.5 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 text-[11px] font-semibold cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handlePermanentDeleteBankAccount(acct)}
                                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {isBusy ? "Deleting..." : "Confirm Permanent Delete"}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {/* 1. Edit Action */}
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => openEditBankAccountInline(acct)}
                                      className="px-2.5 py-1 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      <Edit2 className="w-3 h-3" />
                                      <span>Edit</span>
                                    </button>

                                    {/* 2. Enable / Disable Action (for non-archived accounts) */}
                                    {!acct.isArchived && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleToggleBankAccountEnabled(acct)}
                                        className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                                          acct.isEnabled
                                            ? "dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-stone-700 dark:text-stone-300 dark:border-[#272732] border-stone-300"
                                            : "bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border-emerald-500/40"
                                        }`}
                                      >
                                        {acct.isEnabled ? "Disable" : "Enable"}
                                      </button>
                                    )}

                                    {/* 3. Set Default Action (one default per currency) */}
                                    {!acct.isArchived && !isDefault && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleSetDefaultBankAccount(acct)}
                                        className="px-2.5 py-1 rounded-lg dark:bg-[#12121a] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 text-amber-300 border border-amber-500/30 font-semibold transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        Set Default ({acct.currency})
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {/* 4. Archive / Restore Action */}
                                    {acct.isArchived ? (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleRestoreBankAccount(acct)}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-700/50 font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        <RotateCcw className="w-3 h-3" />
                                        <span>Restore</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleArchiveBankAccount(acct)}
                                        className="px-2.5 py-1 rounded-lg bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border border-amber-800/40 font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        <Archive className="w-3 h-3" />
                                        <span>Archive</span>
                                      </button>
                                    )}

                                    {/* 5. Permanent Delete Action (only when never referenced by payments) */}
                                    <button
                                      type="button"
                                      disabled={isBusy || !canDeleteAccount}
                                      onClick={() => {
                                        if (!canDeleteAccount) return;
                                        setConfirmDeleteBankAccountId(acct.id);
                                      }}
                                      title={
                                        canDeleteAccount
                                          ? "Permanently delete this unreferenced bank account"
                                          : `Cannot permanently delete: referenced by ${refCount} historical payment attempt(s). Use Archive instead.`
                                      }
                                      className={`px-2.5 py-1 rounded-lg font-semibold border flex items-center gap-1 transition-colors ${
                                        canDeleteAccount
                                          ? "bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border-rose-800/40 cursor-pointer"
                                          : "dark:bg-[#12121a] bg-white text-zinc-600 dark:border-[#272732] border-stone-200 cursor-not-allowed"
                                      }`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Delete</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Editable Bank Transfer & Pricing Form */}
            <form onSubmit={handleSaveRailConfig} className="dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-2xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-4">
                <div>
                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-emerald-400" />
                    <span>Bank Transfer Rail & Instructions</span>
                  </h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Toggle checkout visibility and specify fallback banking credentials &amp; regional pricing rules.
                  </p>
                </div>

                {/* Master Bank Enable Toggle */}
                <label className="flex items-center gap-3 cursor-pointer self-start sm:self-auto dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 px-4 py-2 rounded-xl">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    {bankEnabled ? "Bank Transfer Enabled" : "Bank Transfer Disabled"}
                  </span>
                  <input
                    type="checkbox"
                    checked={bankEnabled}
                    onChange={(e) => setBankEnabled(e.target.checked)}
                    disabled={!canEditRails}
                    className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500 focus:ring-offset-zinc-950 dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-300 cursor-pointer"
                  />
                </label>
              </div>

              {railSaveSuccess && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{railSaveSuccess}</span>
                </div>
              )}

              {railSaveError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{railSaveError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">Fallback Bank / Institution Name</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. Meezan Bank, Chase, HBL..."
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">Fallback Account Title / Payee</label>
                  <input
                    type="text"
                    value={bankTitle}
                    onChange={(e) => setBankTitle(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. Edclipse Education Pvt Ltd"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">Fallback Account Number</label>
                  <input
                    type="text"
                    value={bankAccNumber}
                    onChange={(e) => setBankAccNumber(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. 01020304050607"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">Fallback IBAN (International)</label>
                  <input
                    type="text"
                    value={bankIban}
                    onChange={(e) => setBankIban(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. PK36MEZN0001020304050607"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">SWIFT / BIC Code (Optional)</label>
                  <input
                    type="text"
                    value={bankSwift}
                    onChange={(e) => setBankSwift(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. MEZNPKKA"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">Raast ID / Alias (Optional)</label>
                  <input
                    type="text"
                    value={bankRaast}
                    onChange={(e) => setBankRaast(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. payments@edclipse"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Instructions and Discord Fields */}
              <div className="space-y-4 pt-2 border-t dark:border-[#272732] border-stone-200 text-xs">
                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                    Student Checkout Bank Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={bankInstructions}
                    onChange={(e) => setBankInstructions(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="Instructions displayed to student on the checkout modal..."
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                      Discord Support URL
                    </label>
                    <input
                      type="text"
                      value={discordSupportUrl}
                      onChange={(e) => setDiscordSupportUrl(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="https://discord.gg/edclipse"
                      className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                      Discord Ticket Submission Instructions
                    </label>
                    <input
                      type="text"
                      value={ticketInstructions}
                      onChange={(e) => setTicketInstructions(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="e.g. Provide your Order ID and attach payment receipt."
                      className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2.5 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Payments 5.3.2: Exchange Rates & Settlement Conversion Controls */}
              <div className="space-y-4 pt-4 border-t dark:border-[#272732] border-stone-200 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Coins className="w-4 h-4 text-emerald-400" />
                      <h5 className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        Exchange Rates &amp; Cross-Currency Bank Settlement
                      </h5>
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                      Server-authoritative FX engine for catalog and bank settlement conversions. Supports automatic provider sync, per-pair manual overrides, freshness controls, and audit trails.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {fxRatesUpdatedAt && (
                      <span className="text-[10px] text-stone-500 dark:text-stone-400 font-mono px-2 py-1 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200">
                        Updated: {new Date(fxRatesUpdatedAt).toLocaleDateString()} {new Date(fxRatesUpdatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    )}
                    <select
                      value={pricingMode}
                      onChange={(e) => setPricingMode(e.target.value as "MANUAL" | "AUTO_FX")}
                      disabled={!canEditRails}
                      className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs font-bold text-stone-900 dark:text-stone-100 focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="MANUAL">Manual Pricing (Default)</option>
                      <option value="AUTO_FX">Admin-Configured FX Rate Conversion (AUTO_FX)</option>
                    </select>
                  </div>
                </div>

                {/* Live Provider Mode Card */}
                <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        id="fxAutoProviderCheckbox"
                        checked={fxAutoProviderEnabled}
                        onChange={(e) => setFxAutoProviderEnabled(e.target.checked)}
                        disabled={!canEditRails}
                        className="w-4 h-4 rounded dark:border-[#272732] border-stone-300 dark:bg-[#12121a] bg-stone-50 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                      />
                      <label htmlFor="fxAutoProviderCheckbox" className="font-semibold text-stone-800 dark:text-stone-200 cursor-pointer">
                        Enable Automatic Live Provider Sync (Open Exchange Rates / open.er-api.com)
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={!canEditRails || isSyncingRates}
                      onClick={handleSyncProviderRates}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-bold dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 border dark:border-[#272732] border-stone-300 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingRates ? "animate-spin text-emerald-400" : ""}`} />
                      <span>{isSyncingRates ? "Syncing Rates..." : "Sync Rates from Provider Now"}</span>
                    </button>
                  </div>
                  {fxAutoProviderEnabled && (
                    <div className="pt-2 border-t dark:border-[#272732] border-stone-200">
                      <label className="block text-[11px] text-stone-500 dark:text-stone-400 font-medium mb-1">
                        Provider Endpoint URL
                      </label>
                      <input
                        type="url"
                        value={fxAutoProviderUrl}
                        onChange={(e) => setFxAutoProviderUrl(e.target.value)}
                        disabled={!canEditRails}
                        placeholder="https://open.er-api.com/v6/latest/USD"
                        className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-xs text-stone-900 dark:text-stone-100"
                      />
                    </div>
                  )}
                </div>

                {/* FX Rates, Manual Overrides & Policy Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 p-4 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200">
                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                      1 USD &rarr; PKR Base Rate
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={fxRatePKR}
                      onChange={(e) => setFxRatePKR(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="e.g. 278.50"
                      className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-emerald-400 font-medium mb-1">
                      USD &rarr; PKR Override
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={fxManualOverridePKR}
                      onChange={(e) => setFxManualOverridePKR(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="Optional override"
                      className="w-full dark:bg-[#12121a] bg-stone-50 border border-emerald-500/30 rounded-xl px-3 py-2 font-mono text-emerald-300 placeholder:text-stone-400 dark:placeholder:text-stone-500"
                    />
                  </div>
                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                      1 USD &rarr; INR Base Rate
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={fxRateINR}
                      onChange={(e) => setFxRateINR(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="e.g. 84.00"
                      className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-emerald-400 font-medium mb-1">
                      USD &rarr; INR Override
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={fxManualOverrideINR}
                      onChange={(e) => setFxManualOverrideINR(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="Optional override"
                      className="w-full dark:bg-[#12121a] bg-stone-50 border border-emerald-500/30 rounded-xl px-3 py-2 font-mono text-emerald-300 placeholder:text-stone-400 dark:placeholder:text-stone-500"
                    />
                  </div>
                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                      Quote Duration (Min)
                    </label>
                    <input
                      type="number"
                      value={fxQuoteDurationMinutes}
                      onChange={(e) => setFxQuoteDurationMinutes(e.target.value)}
                      disabled={!canEditRails}
                      placeholder="15"
                      className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 font-mono text-stone-900 dark:text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                      Rounding Mode
                    </label>
                    <select
                      value={fxRoundingMode}
                      onChange={(e) => setFxRoundingMode(e.target.value as any)}
                      disabled={!canEditRails}
                      className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      <option value="NEAREST_UNIT">Nearest Whole Unit</option>
                      <option value="EXACT_MINOR">Exact Minor Unit</option>
                    </select>
                  </div>
                </div>

                {/* Conversion Preview Calculator */}
                {(() => {
                  const effectivePkrRate = Number(fxManualOverridePKR.trim() || fxRatePKR || 278.5);
                  const effectiveInrRate = Number(fxManualOverrideINR.trim() || fxRateINR || 84.0);
                  const usdVal = parseFloat(previewUsdAmount) || 0;
                  const convertedPkr = fxRoundingMode === "NEAREST_UNIT" ? Math.round(usdVal * effectivePkrRate) : (usdVal * effectivePkrRate).toFixed(2);
                  const convertedInr = fxRoundingMode === "NEAREST_UNIT" ? Math.round(usdVal * effectiveInrRate) : (usdVal * effectiveInrRate).toFixed(2);

                  return (
                    <div className="p-4 rounded-xl dark:bg-gradient-to-r dark:from-[#181824] dark:to-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-stone-900 dark:text-stone-100">Interactive FX Conversion Preview</span>
                        <span className="text-[11px] text-stone-400 dark:text-stone-500">Live fixed-point settlement preview</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className="block text-stone-500 dark:text-stone-400 text-[11px] mb-1">Input Amount (USD)</label>
                          <input
                            type="number"
                            step="0.01"
                            value={previewUsdAmount}
                            onChange={(e) => setPreviewUsdAmount(e.target.value)}
                            placeholder="7.49"
                            className="w-full dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-300 rounded-xl px-3 py-1.5 font-mono text-stone-900 dark:text-stone-100 text-sm font-bold"
                          />
                        </div>
                        <div className="p-2.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                          <span className="text-[10px] text-stone-500 dark:text-stone-400 uppercase tracking-wider block">PKR Settlement</span>
                          <span className="font-mono text-sm font-extrabold text-emerald-400">
                            Rs {convertedPkr}
                          </span>
                          <span className="text-[10px] text-stone-400 dark:text-stone-500 block">@ {effectivePkrRate.toFixed(2)} PKR/USD</span>
                        </div>
                        <div className="p-2.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
                          <span className="text-[10px] text-stone-500 dark:text-stone-400 uppercase tracking-wider block">INR Settlement</span>
                          <span className="font-mono text-sm font-extrabold text-sky-400">
                            ₹{convertedInr}
                          </span>
                          <span className="text-[10px] text-stone-400 dark:text-stone-500 block">@ {effectiveInrRate.toFixed(2)} INR/USD</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Audit Change Reason */}
                <div>
                  <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                    Audit Note / Reason for Rate Change (Logged to FxRateHistory)
                  </label>
                  <input
                    type="text"
                    value={fxSyncReason}
                    onChange={(e) => setFxSyncReason(e.target.value)}
                    disabled={!canEditRails}
                    placeholder="e.g. Weekly FX benchmark update or manual spread adjustment"
                    className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-emerald-500"
                  />
                </div>

                {/* FxRateHistory Audit Log Table */}
                <div className="space-y-2 pt-2 border-t dark:border-[#272732] border-stone-200">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-700 dark:text-stone-300">Exchange Rate Audit Trail (FxRateHistory)</span>
                    <span className="text-[11px] text-stone-400 dark:text-stone-500">{fxRateHistory.length} audit records</span>
                  </div>
                  {fxRateHistory.length === 0 ? (
                    <div className="p-4 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 text-center text-stone-400 dark:text-stone-500">
                      No historical exchange rate updates recorded yet. Rate adjustments will be logged here.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border dark:border-[#272732] border-stone-200">
                      <table className="w-full text-left text-stone-700 dark:text-stone-300 border-collapse">
                        <thead>
                          <tr className="border-b dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-100 text-[10px] font-bold text-stone-700 dark:text-stone-300 uppercase">
                            <th className="py-2 px-3">Date &amp; Time</th>
                            <th className="py-2 px-3">Pair</th>
                            <th className="py-2 px-3">Effective Rate</th>
                            <th className="py-2 px-3">Source</th>
                            <th className="py-2 px-3">Admin</th>
                            <th className="py-2 px-3">Audit Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y dark:divide-[#272732] divide-stone-200 font-mono text-[11px]">
                          {fxRateHistory.slice(0, 10).map((h) => (
                            <tr key={h.id} className="dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80 transition-colors">
                              <td className="py-2 px-3 text-stone-500 dark:text-stone-400">
                                {new Date(h.createdAt).toLocaleDateString()} {new Date(h.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </td>
                              <td className="py-2 px-3 font-bold text-stone-800 dark:text-stone-200">
                                {h.baseCurrency} / {h.targetCurrency}
                              </td>
                              <td className="py-2 px-3 text-emerald-400 font-bold">
                                {h.rate}
                              </td>
                              <td className="py-2 px-3">
                                <span className="px-1.5 py-0.5 rounded text-[10px] dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300">
                                  {h.source}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-stone-500 dark:text-stone-400 truncate max-w-[120px]">
                                {h.adminId || "SYSTEM"}
                              </td>
                              <td className="py-2 px-3 text-stone-700 dark:text-stone-300 font-sans truncate max-w-[200px]">
                                {h.reason || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-3 border-t dark:border-[#272732] border-stone-200 flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={isSavingRails || !canEditRails}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-lg shadow-emerald-600/30 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSavingRails ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Settings...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Payment Rail Settings</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <>
        {/* Search & Status Filter Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 p-3 rounded-2xl">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-stone-500 dark:text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student, course, order #, ref..."
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-amber-500 transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {(activePanel === "active" || activePanel === "bank_transfers") && (
              <>
                <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium">Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
                >
                  <option value="ALL">All Statuses</option>
                  {activePanel === "bank_transfers" && (
                    <option value="UNDER_REVIEW">Under Review</option>
                  )}
                  <option value="AWAITING_PAYMENT">Awaiting Payment</option>
                  {activePanel === "active" && (
                    <option value="UNDER_REVIEW">Under Review</option>
                  )}
                  <option value="VERIFIED">Verified / Completed</option>
                  <option value="REJECTED">Rejected</option>
                </select>

                {activePanel === "active" && (
                  <>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium ml-2">Method:</span>
                    <select
                      value={methodFilter}
                      onChange={(e) => setMethodFilter(e.target.value)}
                      className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3 py-1.5 text-xs text-stone-800 dark:text-stone-200 focus:border-amber-500 transition-colors"
                    >
                      <option value="ALL">All Methods</option>
                      <option value="CARD">Card (Safepay)</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="WALLET">Wallet</option>
                      <option value="CRYPTO">Crypto (NOWPayments)</option>
                    </select>
                  </>
                )}
              </>
            )}

            <button
              onClick={() => {
                if (!canExport) return;
                window.open(`/api/admin/payments?format=csv&panel=${activePanel}`, "_blank");
              }}
              disabled={!canExport}
              title={canExport ? "Export Ledger CSV" : "Export capability restricted"}
              className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                canExport
                  ? "dark:bg-[#181824] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 hover:text-white cursor-pointer"
                  : "dark:bg-[#181824] bg-stone-50/40 dark:border-[#272732] border-stone-200 text-zinc-600 cursor-not-allowed"
              }`}
            >
              <span>Export CSV</span>
            </button>

            <button
              onClick={() => loadData(activePanel)}
              title="Refresh payments"
              className="p-2 dark:bg-[#181824] bg-stone-50 hover:dark:bg-[#181824] hover:bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

      {/* Payments History Table */}
      <div className="rounded-2xl border dark:border-[#272732] border-stone-200 dark:bg-[#12121a] bg-white overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="dark:bg-[#181824] bg-stone-100 border-b dark:border-[#272732] border-stone-200 text-stone-700 dark:text-stone-300 uppercase font-mono text-[10px] tracking-wider font-bold">
              <tr>
                <th className="py-2.5 px-4 font-bold">Student</th>
                <th className="py-2.5 px-4 font-bold">Purpose</th>
                <th className="py-2.5 px-4 font-bold">Target / Item</th>
                <th className="py-2.5 px-4 font-bold">Amount</th>
                <th className="py-2.5 px-4 font-bold">Method</th>
                {activePanel === "active" && (
                  <>
                    <th className="py-2.5 px-4 font-bold">Reference</th>
                    <th className="py-2.5 px-4 font-bold">Date</th>
                    <th className="py-2.5 px-4 font-bold">Status</th>
                  </>
                )}
                {activePanel === "canceled" && (
                  <>
                    <th className="py-2.5 px-4 font-bold">Order #</th>
                    <th className="py-2.5 px-4 font-bold">Canceled By / Source</th>
                    <th className="py-2.5 px-4 font-bold">Reason</th>
                    <th className="py-2.5 px-4 font-bold">Date</th>
                  </>
                )}
                {activePanel === "voided" && (
                  <>
                    <th className="py-2.5 px-4 font-bold">Order #</th>
                    <th className="py-2.5 px-4 font-bold">Voided By</th>
                    <th className="py-2.5 px-4 font-bold">Void Reason</th>
                    <th className="py-2.5 px-4 font-bold">Date</th>
                  </>
                )}
                {activePanel === "bin" && (
                  <>
                    <th className="py-2.5 px-4 font-bold">Order #</th>
                    <th className="py-2.5 px-4 font-bold">Previous Status</th>
                    <th className="py-2.5 px-4 font-bold">Bin Reason</th>
                    <th className="py-2.5 px-4 font-bold">Binned Date</th>
                  </>
                )}
                {activePanel === "bank_transfers" && (
                  <>
                    <th className="py-2.5 px-4 font-bold">Receipt Proof</th>
                    <th className="py-2.5 px-4 font-bold">Date</th>
                    <th className="py-2.5 px-4 font-bold">Status</th>
                  </>
                )}
                <th className="py-2.5 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-stone-400 dark:text-stone-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-stone-500 dark:text-stone-400" />
                    <span>Loading {activePanel === "bank_transfers" ? "bank transfer" : activePanel} records...</span>
                  </td>
                </tr>
              ) : activePanel === "bank_transfers" ? (
                filteredBankOrders.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-stone-400 dark:text-stone-500">
                      No bank transfer orders found in queue.
                    </td>
                  </tr>
                ) : (
                  filteredBankOrders.map((bo) => {
                    const latest = bo.latestAttempt;
                    const isUnderReview = latest?.status === "UNDER_REVIEW";
                    const isFulfilled = bo.status === "FULFILLED" || latest?.status === "PAID";
                    const isFailed = bo.status === "FAILED" || latest?.status === "FAILED";

                    return (
                      <tr key={bo.id} className="dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80 transition-colors">
                        {/* Student */}
                        <td className="py-2 px-4">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-stone-800 dark:text-stone-200 block">
                                {bo.user?.name || "Anonymized / Deleted"}
                              </span>
                              {bo.orderNumber && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300 border border-purple-300 dark:border-purple-500/30">
                                  {bo.orderNumber}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                              {bo.user?.email || "—"}
                            </span>
                          </div>
                        </td>

                        {/* Purpose */}
                        <td className="py-2 px-4">
                          {bo.purpose === "COURSE_PURCHASE" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300 border border-violet-300 dark:border-violet-500/30">
                              <BookOpen className="w-3 h-3" />
                              <span>Course Buy</span>
                            </span>
                          )}
                          {bo.purpose === "SUBSCRIPTION_PURCHASE" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30">
                              <Calendar className="w-3 h-3" />
                              <span>Subscription</span>
                            </span>
                          )}
                          {bo.purpose === "WALLET_CREDIT" && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
                              <Wallet className="w-3 h-3" />
                              <span>Wallet Credit</span>
                            </span>
                          )}
                          {!["COURSE_PURCHASE", "SUBSCRIPTION_PURCHASE", "WALLET_CREDIT"].includes(bo.purpose) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300">
                              <Building2 className="w-3 h-3" />
                              <span>{bo.purpose}</span>
                            </span>
                          )}
                        </td>

                        {/* Item */}
                        <td className="py-2 px-4 text-stone-700 dark:text-stone-300">
                          <span className="font-medium text-stone-800 dark:text-stone-200 block truncate max-w-xs">{bo.productTitle}</span>
                          <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">Region: {bo.pricingRegion || "GLOBAL"}</span>
                        </td>

                        {/* Amount */}
                        <td className="py-2 px-4 font-mono font-bold text-emerald-400">
                          <div>{bo.amountFormatted}</div>
                          {bo.settlementCurrency && bo.settlementCurrency !== bo.currency && (
                            <div className="text-[10px] text-amber-300 font-mono mt-0.5">
                              Settles: {bo.settlementAmountFormatted} ({bo.settlementCurrency})
                            </div>
                          )}
                        </td>

                        {/* Method */}
                        <td className="py-2 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-purple-500/10 text-purple-300 border border-purple-500/30">
                            {bo.subMethod || "Bank Transfer"}
                          </span>
                          {latest?.bankAccountSnapshot?.nickname && (
                            <span className="block text-[10px] text-stone-500 dark:text-stone-400 font-mono mt-1">
                              {latest.bankAccountSnapshot.nickname} ({latest.bankAccountSnapshot.currency})
                            </span>
                          )}
                        </td>

                        {/* Receipt Proof */}
                        <td className="py-2 px-4">
                          {latest?.hasReceipt || latest?.receiptUrl ? (
                            <button
                              onClick={() => setPreviewReceiptModal(latest)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-purple-300 hover:text-purple-200 border border-purple-500/30 text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-purple-400" />
                              <span>View Receipt</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-stone-400 dark:text-stone-500 italic">No receipt yet</span>
                          )}
                        </td>

                        {/* Date */}
                        <td className="py-2 px-4 text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                          {new Date(bo.createdAt).toLocaleDateString()}
                        </td>

                        {/* Status */}
                        <td className="py-2 px-4">
                          {isUnderReview ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-purple-500/10 text-purple-300 border border-purple-500/30">
                              <Clock className="w-3 h-3 text-purple-400" />
                              <span>Under Review</span>
                            </span>
                          ) : isFulfilled ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              <span>Fulfilled</span>
                            </span>
                          ) : isFailed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-rose-500/10 text-rose-300 border border-rose-500/30">
                              <X className="w-3 h-3 text-rose-400" />
                              <span>Rejected</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-500/10 text-amber-300 border border-amber-500/30">
                              <Clock className="w-3 h-3 text-amber-400" />
                              <span>{bo.status}</span>
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="py-2 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(latest?.hasReceipt || latest?.receiptUrl) && (
                              <button
                                onClick={() => setPreviewReceiptModal(latest)}
                                title="View Receipt"
                                className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white transition-colors cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {(isUnderReview || (bo.status === "PENDING" && latest?.status !== "PAID")) && (
                              <>
                                {canVerify && (
                                  <button
                                    onClick={() => {
                                      setApproveTransferModal(bo);
                                      setApproveStaffNotes("");
                                      setApproveSettlementRef("");
                                      setApproveFundsConfirmed(false);
                                      setApproveTransferError("");
                                    }}
                                    disabled={isApprovingTransfer}
                                    title="Approve Bank Transfer & Fulfill Order"
                                    className="p-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 hover:text-emerald-200 border border-emerald-700/50 transition-colors cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                  </button>
                                )}
                                {canReject && (
                                  <button
                                    onClick={() => {
                                      setRejectTransferModal(bo);
                                      setRejectTransferReason("");
                                      setRejectTransferError("");
                                    }}
                                    disabled={isApprovingTransfer}
                                    title="Reject Bank Transfer Request"
                                    className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5 text-rose-400" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )
              ) : filteredPayments.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-stone-400 dark:text-stone-500">
                    No payment records found in {activePanel} panel.
                  </td>
                </tr>
              ) : (
                filteredPayments.map((p) => {
                  const isVoided = p.status === "VOIDED";

                  return (
                    <tr
                      key={p.id}
                      className={`dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80 transition-colors ${
                        isVoided ? "opacity-75 bg-rose-950/10" : ""
                      }`}
                    >
                      {/* Student */}
                      <td className="py-2 px-4">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-stone-800 dark:text-stone-200 block">
                              {p.user?.name || "Anonymized / Deleted"}
                            </span>
                            {p.orderNumber && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                                {p.orderNumber}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">
                            {p.user?.email || "—"}
                          </span>
                        </div>
                      </td>

                      {/* Purpose */}
                      <td className="py-2 px-4">
                        {p.purpose === "WALLET_CREDIT" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-amber-500/10 text-amber-300 border border-amber-500/30">
                            <Wallet className="w-3 h-3" />
                            <span>Wallet Credit</span>
                          </span>
                        )}
                        {p.purpose === "COURSE_PURCHASE" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-violet-500/10 text-violet-300 border border-violet-500/30">
                            <BookOpen className="w-3 h-3" />
                            <span>Course Buy</span>
                          </span>
                        )}
                        {p.purpose === "SUBSCRIPTION_PURCHASE" && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                            <Calendar className="w-3 h-3" />
                            <span>Subscription</span>
                          </span>
                        )}
                        {(!p.purpose || p.purpose === "MANUAL") && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono uppercase dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300">
                            <CreditCard className="w-3 h-3" />
                            <span>Manual</span>
                          </span>
                        )}
                      </td>

                      {/* Item */}
                      <td className="py-2 px-4 text-stone-700 dark:text-stone-300">
                        {p.offerNameSnapshot ? (
                          <div>
                            <span className="font-medium text-violet-300 block">{p.offerNameSnapshot}</span>
                            <span className="text-[10px] text-stone-400 dark:text-stone-500 font-mono">
                              {p.durationDaysSnapshot}d • {p.allowanceSnapshot} courses
                            </span>
                          </div>
                        ) : p.course?.title ? (
                          <span className="font-medium text-stone-800 dark:text-stone-200">{p.course.title}</span>
                        ) : p.purpose === "WALLET_CREDIT" ? (
                          <span className="text-stone-500 dark:text-stone-400 italic">Student Wallet Balance</span>
                        ) : (
                          <span className="text-stone-400 dark:text-stone-500">General Ledger</span>
                        )}
                      </td>

                      {/* Authoritative Amount */}
                      <td className="py-2 px-4 font-mono font-bold">
                        <span
                          className={
                            isVoided || p.status === "REJECTED" || p.status === "CANCELED"
                              ? "line-through text-stone-400 dark:text-stone-500"
                              : "text-emerald-400"
                          }
                        >
                          {formatMoney({ amountMinor: p.amountMinor, currency: p.currency, showFree: false })}
                        </span>
                      </td>

                      {/* Method */}
                      <td className="py-2 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300">
                          {p.paymentMethod}
                        </span>
                      </td>

                      {/* Panel-Specific Columns */}
                      {activePanel === "active" && (
                        <>
                          <td className="py-2 px-4 font-mono text-[11px] text-stone-500 dark:text-stone-400">
                            {p.externalReference || "—"}
                          </td>
                          <td className="py-2 px-4 font-mono text-stone-500 dark:text-stone-400">
                            {new Date(p.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-2 px-4">
                            {p.status === "REJECTED" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30">
                                <AlertCircle className="w-3 h-3" />
                                <span>REJECTED</span>
                              </span>
                            ) : p.status === "AWAITING_PAYMENT" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30 animate-pulse">
                                <Clock className="w-3 h-3" />
                                <span>AWAITING PAYMENT</span>
                              </span>
                            ) : p.status === "UNDER_REVIEW" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/30">
                                <Clock className="w-3 h-3" />
                                <span>UNDER REVIEW</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{p.status}</span>
                              </span>
                            )}
                          </td>
                        </>
                      )}

                      {activePanel === "canceled" && (
                        <>
                          <td className="py-2 px-4 font-mono text-stone-700 dark:text-stone-300">
                            {p.orderNumber || p.id.slice(-8)}
                          </td>
                          <td className="py-2 px-4 text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                            {p.canceledBy || p.user?.email || "Student"} • {p.cancellationSource || "USER"}
                          </td>
                          <td className="py-2 px-4 text-stone-500 dark:text-stone-400 max-w-xs truncate">
                            {p.cancellationReason || p.notes || "—"}
                          </td>
                          <td className="py-2 px-4 font-mono text-stone-500 dark:text-stone-400">
                            {p.canceledAt ? new Date(p.canceledAt).toLocaleDateString() : new Date(p.createdAt).toLocaleDateString()}
                          </td>
                        </>
                      )}

                      {activePanel === "voided" && (
                        <>
                          <td className="py-2 px-4 font-mono text-stone-700 dark:text-stone-300">
                            {p.orderNumber || p.id.slice(-8)}
                          </td>
                          <td className="py-2 px-4 text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                            {p.voidedByAdminId ? "Administrator" : "System"}
                          </td>
                          <td className="py-2 px-4 text-rose-300 max-w-xs truncate">
                            {p.voidReason || "—"}
                          </td>
                          <td className="py-2 px-4 font-mono text-stone-500 dark:text-stone-400">
                            {p.voidedAt ? new Date(p.voidedAt).toLocaleDateString() : "—"}
                          </td>
                        </>
                      )}

                      {activePanel === "bin" && (
                        <>
                          <td className="py-2 px-4 font-mono text-stone-700 dark:text-stone-300">
                            {p.orderNumber || p.id.slice(-8)}
                          </td>
                          <td className="py-2 px-4">
                            <span className="px-2 py-0.5 rounded text-[10px] font-mono dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300">
                              {p.previousStatus || "SUBMITTED"}
                            </span>
                          </td>
                          <td className="py-2 px-4 text-stone-500 dark:text-stone-400 max-w-xs truncate">
                            {p.binReason || "—"}
                          </td>
                          <td className="py-2 px-4 font-mono text-stone-500 dark:text-stone-400">
                            {p.binnedAt ? new Date(p.binnedAt).toLocaleDateString() : "—"}
                          </td>
                        </>
                      )}

                      {/* Actions */}
                      <td className="py-2 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* View button in all panels */}
                          <button
                            onClick={() => setViewPayment(p)}
                            title="View Details"
                            className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Active Panel Actions */}
                          {activePanel === "active" && (
                            <>
                              {(p.status === "AWAITING_PAYMENT" || p.status === "UNDER_REVIEW") && (
                                <>
                                  {canVerify && (
                                    <button
                                      onClick={() => handleVerifyPayment(p.id)}
                                      disabled={Boolean(isVerifyingPayment)}
                                      title="Verify Payment & Activate"
                                      className="p-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 hover:text-emerald-200 border border-emerald-700/50 transition-colors cursor-pointer"
                                    >
                                      {isVerifyingPayment === p.id ? (
                                        <span className="w-3.5 h-3.5 border-2 border-emerald-300/40 border-t-emerald-300 rounded-full animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                      )}
                                    </button>
                                  )}

                                  {canReject && (
                                    <button
                                      onClick={() => {
                                        setRejectPaymentModal(p);
                                        setRejectReason("");
                                        setRejectError("");
                                      }}
                                      disabled={Boolean(isVerifyingPayment)}
                                      title="Reject Payment Request"
                                      className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5 text-rose-400" />
                                    </button>
                                  )}
                                </>
                              )}

                              {canVerify && (
                                <button
                                  onClick={() => openEditModal(p)}
                                  disabled={isVoided}
                                  title={isVoided ? "Cannot edit voided payment" : "Edit Safe Fields"}
                                  className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {!isVoided && canVoid && (
                                <button
                                  onClick={() => openVoidModal(p)}
                                  title="Void Payment"
                                  className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Move to Bin */}
                              {canVoid && (
                                <button
                                  onClick={() => {
                                    setBinPaymentModal(p);
                                    setBinReason("");
                                    setBinError("");
                                  }}
                                  title="Move to Bin"
                                  className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-500 dark:text-stone-400 hover:text-amber-300 transition-colors cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}

                          {/* Canceled and Voided Panels: Move to Bin */}
                          {(activePanel === "canceled" || activePanel === "voided") && canVoid && (
                            <button
                              onClick={() => {
                                setBinPaymentModal(p);
                                setBinReason("");
                                setBinError("");
                              }}
                              title="Move to Bin"
                              className="p-1.5 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-500 dark:text-stone-400 hover:text-amber-300 transition-colors cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Bin Panel: Restore & Permanent Delete */}
                          {activePanel === "bin" && (
                            <>
                              {canRestore && (
                                <button
                                  onClick={() => {
                                    setRestorePaymentModal(p);
                                    setRestoreError("");
                                  }}
                                  title={`Restore to ${p.previousStatus || "SUBMITTED"}`}
                                  className="p-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 hover:text-emerald-200 border border-emerald-700/50 transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canVoid && (
                                <button
                                  onClick={() => {
                                    setPermanentDeleteModal(p);
                                    setPermanentDeleteError("");
                                  }}
                                  title="Permanently Delete (Protected records will be blocked)"
                                  className="p-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-200 border border-rose-800/40 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
    )}

      {/* Record Payment Modal */}
      <Modal
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        title="Record Payment & Choose Purpose"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
          {/* Purpose Selector */}
          <div>
            <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
              Payment Purpose
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => handlePurposeChange("WALLET_CREDIT")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "WALLET_CREDIT"
                    ? "bg-amber-500/10 border-amber-500 text-amber-300 font-semibold"
                    : "dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                }`}
              >
                <Wallet className="w-4 h-4 mx-auto mb-1 text-amber-400" />
                <span className="block text-[11px]">Wallet Credit</span>
              </button>

              <button
                type="button"
                onClick={() => handlePurposeChange("COURSE_PURCHASE")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "COURSE_PURCHASE"
                    ? "bg-violet-500/10 border-violet-500 text-violet-300 font-semibold"
                    : "dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                }`}
              >
                <BookOpen className="w-4 h-4 mx-auto mb-1 text-violet-400" />
                <span className="block text-[11px]">Course Buy</span>
              </button>

              <button
                type="button"
                onClick={() => handlePurposeChange("SUBSCRIPTION_PURCHASE")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "SUBSCRIPTION_PURCHASE"
                    ? "bg-emerald-500/10 border-emerald-500 text-emerald-300 font-semibold"
                    : "dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                }`}
              >
                <Calendar className="w-4 h-4 mx-auto mb-1 text-emerald-400" />
                <span className="block text-[11px]">Subscription</span>
              </button>

              <button
                type="button"
                onClick={() => handlePurposeChange("MANUAL")}
                className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  paymentPurpose === "MANUAL"
                    ? "dark:bg-[#181824] bg-stone-100 border-zinc-500 text-stone-800 dark:text-stone-200 font-semibold"
                    : "dark:bg-[#181824] bg-stone-50 dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
                }`}
              >
                <CreditCard className="w-4 h-4 mx-auto mb-1 text-stone-500 dark:text-stone-400" />
                <span className="block text-[11px]">Manual / Other</span>
              </button>
            </div>

            {/* Purpose explanation */}
            <div className="mt-2 p-2 rounded-lg dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-[11px] text-stone-500 dark:text-stone-400">
              {paymentPurpose === "WALLET_CREDIT" && (
                <p>
                  Adds funds directly to the student&apos;s wallet balance. <strong>Does not modify course enrollments or touch subscription allowances.</strong>
                </p>
              )}
              {paymentPurpose === "COURSE_PURCHASE" && (
                <p>
                  Grants paid access to the selected course (<code>enrollmentType: &quot;PAID&quot;</code>, <code>consumesFreeSlot: false</code>). <strong>Does not consume free course allowance.</strong>
                </p>
              )}
              {paymentPurpose === "SUBSCRIPTION_PURCHASE" && (
                <p>
                  Activates or renews the student&apos;s platform membership period and sets their included course allowance snapshot.
                </p>
              )}
              {paymentPurpose === "MANUAL" && (
                <p>
                  Records a general manual payment entry in the financial ledger without modifying enrollments or subscriptions.
                </p>
              )}
            </div>
          </div>

          {/* Student Selector */}
          <div>
            <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
              Select Student
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              required
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
            >
              {usersList.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
          </div>

          {/* Course Selector (Only when COURSE_PURCHASE) */}
          {paymentPurpose === "COURSE_PURCHASE" && (
            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Select Course to Grant
              </label>
              <select
                value={selectedCourseId}
                onChange={(e) => handleCourseChange(e.target.value)}
                required
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-violet-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              >
                {coursesList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} {c.priceMinor > 0 ? `($${(c.priceMinor / 100).toFixed(2)})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Offer Selector (Only when SUBSCRIPTION_PURCHASE) */}
          {paymentPurpose === "SUBSCRIPTION_PURCHASE" && (
            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Select Subscription Plan / Offer
              </label>
              <select
                value={selectedOfferId}
                onChange={(e) => handleOfferChange(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-emerald-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              >
                {offersList.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.durationDays} days, {o.baseAllowance + o.bonusAllowance} courses, ${((o.priceMinor || 0) / 100).toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Amount & Method */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Amount (USD $)
              </label>
              <input
                type="number"
                step="0.01"
                value={amountDollars}
                onChange={(e) => setAmountDollars(e.target.value)}
                required
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono transition-colors"
              />
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              >
                <option value="BANK_TRANSFER">Bank Transfer / Wire</option>
                <option value="CASH">Cash</option>
                <option value="PAYPAL">PayPal</option>
                <option value="STRIPE">Stripe</option>
                <option value="CRYPTO">Cryptocurrency</option>
                <option value="WALLET">Wallet Balance</option>
                <option value="OTHER">Other Manual</option>
              </select>
            </div>
          </div>

          {/* Duration Days (for courses or subscriptions) */}
          {(paymentPurpose === "COURSE_PURCHASE" || paymentPurpose === "SUBSCRIPTION_PURCHASE") && (
            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Access Duration (Days)
              </label>
              <input
                type="number"
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                min={1}
                max={3650}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              />
            </div>
          )}

          {/* External Reference */}
          <div>
            <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
              External Ref / Receipt #
            </label>
            <input
              type="text"
              value={externalReference}
              onChange={(e) => setExternalReference(e.target.value)}
              placeholder="e.g. TXN-948275 / Receipt #402"
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-colors"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
              Notes
            </label>
            <input
              type="text"
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              placeholder="e.g. Verified by Admin via wire transfer receipt"
              className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-colors"
            />
          </div>

          {submitError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsRecordModalOpen(false)}
              className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? "Recording..." : "Record Payment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Payment Modal */}
      {viewPayment && (
        <Modal
          isOpen={Boolean(viewPayment)}
          onClose={() => setViewPayment(null)}
          title="Payment Details"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400 font-mono text-[11px]">Payment ID:</span>
                <span className="font-mono text-stone-700 dark:text-stone-300 select-all">{viewPayment.id}</span>
              </div>
              {viewPayment.orderNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-stone-500 dark:text-stone-400 font-mono text-[11px]">Order #:</span>
                  <span className="font-mono font-bold text-amber-300 select-all">{viewPayment.orderNumber}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">Student:</span>
                <span className="font-medium text-stone-900 dark:text-stone-100">
                  {viewPayment.user?.name || "Anonymized"} ({viewPayment.user?.email || "—"})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">Purpose:</span>
                <span className="font-semibold text-amber-300">{viewPayment.purpose}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">Amount:</span>
                <span className="font-mono font-bold text-emerald-400 text-sm">
                  {formatMoney({ amountMinor: viewPayment.amountMinor, currency: viewPayment.currency, showFree: false })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">Method:</span>
                <span className="font-mono text-stone-800 dark:text-stone-200">{viewPayment.paymentMethod}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">External Ref:</span>
                <span className="font-mono text-stone-700 dark:text-stone-300">{viewPayment.externalReference || "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">Recorded Date:</span>
                <span className="font-mono text-stone-500 dark:text-stone-400">
                  {new Date(viewPayment.createdAt).toLocaleString()}
                </span>
              </div>
              {viewPayment.verifiedAt && (
                <div className="flex items-center justify-between">
                  <span className="text-stone-500 dark:text-stone-400">Verified Date:</span>
                  <span className="font-mono text-emerald-400">
                    {new Date(viewPayment.verifiedAt).toLocaleString()}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-stone-500 dark:text-stone-400">Status:</span>
                <span
                  className={`font-semibold ${
                    viewPayment.status === "VOIDED" || viewPayment.status === "REJECTED" || viewPayment.status === "CANCELED"
                      ? "text-rose-400 font-mono"
                      : viewPayment.status === "AWAITING_PAYMENT"
                      ? "text-amber-400 font-mono"
                      : "text-emerald-400"
                  }`}
                >
                  {viewPayment.status}
                </span>
              </div>
            </div>

            {viewPayment.offerNameSnapshot && (
              <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-1">
                <span className="text-violet-300 font-semibold block">Membership Plan Snapshot:</span>
                <p className="text-stone-800 dark:text-stone-200 font-medium">{viewPayment.offerNameSnapshot}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-500 dark:text-stone-400 font-mono pt-1">
                  <span>Duration: {viewPayment.durationDaysSnapshot} Days</span>
                  <span>Allowance: {viewPayment.allowanceSnapshot} Courses</span>
                </div>
              </div>
            )}

            {viewPayment.course && (
              <div className="p-3 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-1">
                <span className="text-violet-300 font-semibold block">Associated Course:</span>
                <p className="text-stone-800 dark:text-stone-200">{viewPayment.course.title}</p>
              </div>
            )}

            {viewPayment.notes && (
              <div className="p-3 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 space-y-1">
                <span className="text-stone-500 dark:text-stone-400 font-medium block">Notes:</span>
                <p className="text-stone-700 dark:text-stone-300">{viewPayment.notes}</p>
              </div>
            )}

            {viewPayment.status === "CANCELED" && (
              <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-800/40 space-y-1">
                <div className="flex items-center gap-1.5 text-amber-400 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Cancellation Information</span>
                </div>
                <p className="text-stone-700 dark:text-stone-300">
                  Reason: <strong>{viewPayment.cancellationReason || viewPayment.notes || "None provided"}</strong>
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-500 dark:text-stone-400 font-mono pt-1">
                  <span>Source: {viewPayment.cancellationSource || "USER"}</span>
                  <span>By: {viewPayment.canceledBy || viewPayment.user?.email || "Student"}</span>
                </div>
                {viewPayment.canceledAt && (
                  <p className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">
                    Canceled At: {new Date(viewPayment.canceledAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            {viewPayment.isBinned && (
              <div className="p-3 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-300 space-y-1">
                <div className="flex items-center gap-1.5 text-stone-700 dark:text-stone-300 font-semibold">
                  <Archive className="w-3.5 h-3.5 text-amber-400" />
                  <span>Bin Archival Information</span>
                </div>
                <p className="text-stone-700 dark:text-stone-300">
                  Bin Reason: <strong>{viewPayment.binReason || "None provided"}</strong>
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-500 dark:text-stone-400 font-mono pt-1">
                  <span>Previous Status: {viewPayment.previousStatus || "SUBMITTED"}</span>
                  <span>Binned At: {viewPayment.binnedAt ? new Date(viewPayment.binnedAt).toLocaleString() : "—"}</span>
                </div>
              </div>
            )}

            {viewPayment.status === "REJECTED" && (
              <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-800/40 space-y-1">
                <div className="flex items-center gap-1.5 text-rose-400 font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>Rejection Information</span>
                </div>
                <p className="text-stone-700 dark:text-stone-300">
                  Reason: <strong>{viewPayment.rejectionReason || "None provided"}</strong>
                </p>
                {viewPayment.rejectedAt && (
                  <p className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">
                    Rejected At: {new Date(viewPayment.rejectedAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            {viewPayment.status === "VOIDED" && (
              <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-800/40 space-y-1">
                <div className="flex items-center gap-1.5 text-rose-400 font-semibold">
                  <Ban className="w-3.5 h-3.5" />
                  <span>Void Information</span>
                </div>
                <p className="text-stone-700 dark:text-stone-300">
                  Reason: <strong>{viewPayment.voidReason || "None provided"}</strong>
                </p>
                {viewPayment.voidedAt && (
                  <p className="text-stone-400 dark:text-stone-500 text-[11px] font-mono">
                    Voided At: {new Date(viewPayment.voidedAt).toLocaleString()}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t dark:border-[#272732] border-stone-200">
              {(viewPayment.status === "AWAITING_PAYMENT" || viewPayment.status === "UNDER_REVIEW") ? (
                <div className="flex items-center gap-2">
                  {canVerify && (
                    <button
                      type="button"
                      onClick={() => handleVerifyPayment(viewPayment.id)}
                      disabled={Boolean(isVerifyingPayment)}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isVerifyingPayment === viewPayment.id ? (
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>Verify &amp; Activate</span>
                    </button>
                  )}

                  {canReject && (
                    <button
                      type="button"
                      onClick={() => {
                        setRejectPaymentModal(viewPayment);
                        setRejectReason("");
                        setRejectError("");
                      }}
                      disabled={Boolean(isVerifyingPayment)}
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  )}
                </div>
              ) : <div />}

              <button
                type="button"
                onClick={() => setViewPayment(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 rounded-xl transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Payment Modal */}
      {rejectPaymentModal && (
        <Modal
          isOpen={Boolean(rejectPaymentModal)}
          onClose={() => setRejectPaymentModal(null)}
          title="Reject Payment Request"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleRejectPayment} className="p-6 space-y-4">
            <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
              Reject external payment request for{" "}
              <strong className="text-stone-900 dark:text-stone-100">{rejectPaymentModal.user?.name || "Student"}</strong>{" "}
              ({rejectPaymentModal.orderNumber || rejectPaymentModal.id}).
            </p>

            <div>
              <label className="block text-xs font-medium text-stone-500 dark:text-stone-400 mb-1">
                Rejection Reason <span className="text-rose-400">*</span>
              </label>
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Payment not received in Discord support ticket, incorrect transaction ID..."
                rows={4}
                required
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-rose-500 transition-colors resize-y"
              />
            </div>

            {rejectError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{rejectError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setRejectPaymentModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRejectingPayment}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isRejectingPayment ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Confirm Rejection</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Edit Payment Modal */}
      {editPayment && (
        <Modal
          isOpen={Boolean(editPayment)}
          onClose={() => setEditPayment(null)}
          title="Edit Payment Details"
        >
          <form onSubmit={handleUpdatePayment} className="space-y-4 text-xs">
            <p className="text-stone-500 dark:text-stone-400 text-[11px]">
              You can modify safe administrative payment fields (amount, payment method, reference, notes). Core relations remain immutable.
            </p>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Amount (USD $)
              </label>
              <input
                type="number"
                step="0.01"
                value={editAmountDollars}
                onChange={(e) => setEditAmountDollars(e.target.value)}
                required
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono transition-colors"
              />
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Payment Method
              </label>
              <select
                value={editPaymentMethod}
                onChange={(e) => setEditPaymentMethod(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              >
                <option value="BANK_TRANSFER">Bank Transfer / Wire</option>
                <option value="CASH">Cash</option>
                <option value="PAYPAL">PayPal</option>
                <option value="STRIPE">Stripe</option>
                <option value="CRYPTO">Cryptocurrency</option>
                <option value="WALLET">Wallet Balance</option>
                <option value="OTHER">Other Manual</option>
              </select>
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                External Reference / Receipt #
              </label>
              <input
                type="text"
                value={editReference}
                onChange={(e) => setEditReference(e.target.value)}
                placeholder="TXN or receipt number"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              />
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1">
                Notes
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Administrative notes"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-amber-500 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              />
            </div>

            {editError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {editError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditPayment(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdating}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isUpdating ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Void Payment Modal */}
      {voidPayment && (
        <Modal
          isOpen={Boolean(voidPayment)}
          onClose={() => setVoidPayment(null)}
          title="Void Payment & Reverse Grants"
        >
          <form onSubmit={handleVoidPayment} className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Financial Ledger Reversal Warning</span>
              </div>
              <p>
                Voiding this payment will mark its status as <strong>VOIDED</strong>.
                {voidPayment.purpose === "WALLET_CREDIT" && (
                  <span>
                    {" "}Dependent wallet credit ({formatMoney({ amountMinor: voidPayment.amountMinor, currency: voidPayment.currency, showFree: false })}) will be safely reversed from student&apos;s wallet ledger.
                  </span>
                )}
                {voidPayment.purpose === "COURSE_PURCHASE" && (
                  <span> Any course access granted by this payment will be automatically revoked.</span>
                )}
                {voidPayment.purpose === "SUBSCRIPTION_PURCHASE" && (
                  <span> The associated subscription period will be cancelled and membership expired.</span>
                )}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Payment records are never hard-deleted; a full audit history is preserved.
              </p>
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-medium mb-1">
                Void Reason (Required)
              </label>
              <textarea
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
                rows={3}
                placeholder="e.g. Student requested bank refund / chargeback / mistaken duplicate entry"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 focus:border-rose-500 rounded-xl p-3 text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-colors"
              />
            </div>

            {voidError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {voidError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidPayment(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isVoiding || !voidReason.trim()}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg shadow-rose-600/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isVoiding ? "Voiding..." : "Confirm Void"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Move to Bin Modal */}
      {binPaymentModal && (
        <Modal
          isOpen={Boolean(binPaymentModal)}
          onClose={() => setBinPaymentModal(null)}
          title="Move Payment to Bin"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleConfirmBin} className="p-6 space-y-4">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs space-y-1">
              <span className="font-bold block">Soft-Delete to Bin</span>
              <p>
                Moving payment <strong>{binPaymentModal.orderNumber || binPaymentModal.id}</strong> (
                {formatMoney({ amountMinor: binPaymentModal.amountMinor, currency: binPaymentModal.currency, showFree: false })}
                ) to the Bin will hide it from the active ledger while preserving all financial transactions and audit history.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-500 dark:text-stone-400 mb-1">
                Reason for Binning
              </label>
              <textarea
                value={binReason}
                onChange={(e) => setBinReason(e.target.value)}
                placeholder="e.g. Obsolete test payment, duplicate record, or customer request"
                rows={3}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl px-3.5 py-2 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-amber-500 transition-colors"
              />
            </div>

            {binError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {binError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setBinPaymentModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBinning}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isBinning ? "Moving to Bin..." : "Confirm Move to Bin"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Restore Payment Modal */}
      {restorePaymentModal && (
        <Modal
          isOpen={Boolean(restorePaymentModal)}
          onClose={() => setRestorePaymentModal(null)}
          title="Restore Payment from Bin"
          maxWidth="max-w-md"
        >
          <div className="p-6 space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 space-y-1">
              <span className="font-bold block">Smart Restoration</span>
              <p>
                This payment will be restored to its previous state:{" "}
                <strong className="underline">{restorePaymentModal.previousStatus || "SUBMITTED"}</strong>.
              </p>
            </div>

            <p className="text-stone-700 dark:text-stone-300">
              Are you sure you want to restore payment <strong>{restorePaymentModal.orderNumber || restorePaymentModal.id}</strong> (
              {formatMoney({ amountMinor: restorePaymentModal.amountMinor, currency: restorePaymentModal.currency, showFree: false })}
              ) back to the active ledger?
            </p>

            {restoreError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {restoreError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setRestorePaymentModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={isRestoring}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isRestoring ? "Restoring..." : "Confirm Restore"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Permanent Delete Modal */}
      {permanentDeleteModal && (
        <Modal
          isOpen={Boolean(permanentDeleteModal)}
          onClose={() => setPermanentDeleteModal(null)}
          title="Permanently Delete Payment"
          maxWidth="max-w-md"
        >
          <div className="p-6 space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-1">
              <span className="font-bold block">Financial Ledger Safety</span>
              <p>
                Financial records linked to completed purchases, wallet credits, active enrollments, or subscriptions CANNOT be permanently deleted. Only unfulfilled draft / orphaned test records can be deleted.
              </p>
            </div>

            <p className="text-stone-700 dark:text-stone-300">
              Attempt permanent deletion for payment <strong>{permanentDeleteModal.orderNumber || permanentDeleteModal.id}</strong> (
              {formatMoney({ amountMinor: permanentDeleteModal.amountMinor, currency: permanentDeleteModal.currency, showFree: false })}
              )?
            </p>

            {permanentDeleteError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs leading-relaxed">
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>Deletion Blocked</span>
                </div>
                <span>{permanentDeleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setPermanentDeleteModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPermanentDelete}
                disabled={isDeletingPermanently}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isDeletingPermanently ? "Deleting..." : "Permanently Delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Receipt Preview Modal */}
      {previewReceiptModal && (
        <Modal
          isOpen={Boolean(previewReceiptModal)}
          onClose={() => setPreviewReceiptModal(null)}
          title="Bank Transfer Receipt"
          maxWidth="max-w-2xl"
        >
          <div className="p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-stone-500 dark:text-stone-400">
                Uploaded Receipt Document
              </span>
              {previewReceiptModal.receiptUrl && (
                <a
                  href={previewReceiptModal.receiptUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-800 dark:text-stone-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Full Size</span>
                </a>
              )}
            </div>

            <div className="rounded-2xl border dark:border-[#272732] border-stone-200 dark:bg-[#181824] bg-stone-50 p-2 overflow-hidden flex items-center justify-center min-h-[300px] max-h-[65vh]">
              {previewReceiptModal.receiptUrl ? (
                previewReceiptModal.receiptUrl.toLowerCase().endsWith(".pdf") ? (
                  <iframe
                    src={previewReceiptModal.receiptUrl}
                    className="w-full h-[60vh] rounded-xl border-0"
                    title="PDF Receipt"
                  />
                ) : (
                  <img
                    src={previewReceiptModal.receiptUrl}
                    alt="Receipt Upload"
                    className="max-h-[60vh] max-w-full object-contain rounded-xl"
                  />
                )
              ) : (
                <div className="text-stone-400 dark:text-stone-500 py-12">No receipt document available.</div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setPreviewReceiptModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Approve Bank Transfer Modal */}
      {approveTransferModal && (
        <Modal
          isOpen={Boolean(approveTransferModal)}
          onClose={() => setApproveTransferModal(null)}
          title="Approve Bank Transfer & Fulfill Order"
          maxWidth="max-w-md"
        >
          <div className="p-6 space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 space-y-1">
              <span className="font-bold block">Authoritative Settlement Verification</span>
              <p>
                Approving this transfer will atomically fulfill order{" "}
                <strong className="underline">{approveTransferModal.orderNumber}</strong>, activate course/membership entitlements, and generate a tamper-evident audit record.
              </p>
            </div>

            <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-3 space-y-1.5 text-stone-700 dark:text-stone-300">
              <div className="flex justify-between">
                <span className="text-stone-400 dark:text-stone-500">Student:</span>
                <span className="font-medium">{approveTransferModal.user?.name} ({approveTransferModal.user?.email})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400 dark:text-stone-500">Item:</span>
                <span className="font-medium">{approveTransferModal.productTitle}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400 dark:text-stone-500">Order Base Amount:</span>
                <span className="font-mono font-bold text-emerald-400">{approveTransferModal.amountFormatted}</span>
              </div>
              {approveTransferModal.settlementCurrency &&
                approveTransferModal.settlementCurrency !== approveTransferModal.currency && (
                  <div className="flex justify-between pt-1 border-t dark:border-[#272732] border-stone-200">
                    <span className="text-stone-400 dark:text-stone-500">Locked Settlement Amount:</span>
                    <span className="font-mono font-bold text-amber-300">
                      {approveTransferModal.settlementAmountFormatted} ({approveTransferModal.settlementCurrency})
                    </span>
                  </div>
                )}
              {approveTransferModal.latestAttempt?.bankAccountSnapshot?.nickname && (
                <div className="flex justify-between pt-1 border-t dark:border-[#272732] border-stone-200">
                  <span className="text-stone-400 dark:text-stone-500">Selected Receiving Account:</span>
                  <span className="font-mono font-semibold text-indigo-300">
                    {approveTransferModal.latestAttempt.bankAccountSnapshot.nickname} ({approveTransferModal.latestAttempt.bankAccountSnapshot.currency})
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                Bank Statement / Settlement Reference (Required) <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={approveSettlementRef}
                onChange={(e) => setApproveSettlementRef(e.target.value)}
                placeholder="e.g. RAAST-99887766 or UTR/Wire ID (enforced unique across orders)"
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-2.5 text-xs font-mono text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-emerald-500 transition-colors"
              />
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                Staff Review Notes (Optional)
              </label>
              <textarea
                value={approveStaffNotes}
                onChange={(e) => setApproveStaffNotes(e.target.value)}
                placeholder="Bank reference number or verification memo..."
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-2.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-amber-500 transition-colors"
                rows={2}
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 cursor-pointer">
              <input
                type="checkbox"
                checked={approveFundsConfirmed}
                onChange={(e) => setApproveFundsConfirmed(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded text-emerald-500 dark:bg-[#12121a] bg-stone-50 dark:border-[#272732] border-stone-300"
              />
              <span className="text-[11px] text-stone-700 dark:text-stone-300 leading-relaxed">
                I have verified the official bank statement and confirm that{" "}
                <strong className="text-emerald-400">
                  {approveTransferModal.settlementAmountFormatted || approveTransferModal.amountFormatted}
                </strong>{" "}
                has actually settled in our receiving bank account (a screenshot alone is not sufficient).
              </span>
            </label>

            {approveTransferError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {approveTransferError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setApproveTransferModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApproveTransfer}
                disabled={isApprovingTransfer || !approveFundsConfirmed || !approveSettlementRef.trim()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isApprovingTransfer ? "Approving & Fulfilling..." : "Confirm Approval"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Bank Transfer Modal */}
      {rejectTransferModal && (
        <Modal
          isOpen={Boolean(rejectTransferModal)}
          onClose={() => setRejectTransferModal(null)}
          title="Reject Bank Transfer"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleRejectTransfer} className="p-6 space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 space-y-1">
              <span className="font-bold block">Payment Rejection</span>
              <p>
                Rejecting this payment will mark the attempt as failed. The student will be notified with your explanation.
              </p>
            </div>

            <div className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-3 space-y-1.5 text-stone-700 dark:text-stone-300">
              <div className="flex justify-between">
                <span className="text-stone-400 dark:text-stone-500">Order:</span>
                <span className="font-mono font-bold text-stone-900 dark:text-stone-100">{rejectTransferModal.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-400 dark:text-stone-500">Student:</span>
                <span className="font-medium">{rejectTransferModal.user?.name}</span>
              </div>
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-medium mb-1.5">
                Rejection Reason (Required) <span className="text-rose-400">*</span>
              </label>
              <textarea
                value={rejectTransferReason}
                onChange={(e) => setRejectTransferReason(e.target.value)}
                placeholder="Reason (e.g. Unreadable receipt, amount does not match statement, invalid transaction reference)..."
                required
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl p-2.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:text-stone-500 focus:border-rose-500 transition-colors"
                rows={3}
              />
            </div>

            {rejectTransferError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
                {rejectTransferError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
              <button
                type="button"
                onClick={() => setRejectTransferModal(null)}
                className="px-4 py-2 dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isRejectingTransfer}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
              >
                {isRejectingTransfer ? "Rejecting..." : "Reject Transfer"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
