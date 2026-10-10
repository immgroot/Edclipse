"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  CreditCard,
  Wallet,
  Building2,
  Copy,
  Check,
  Upload,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
  ShieldCheck,
  FileText,
  RefreshCw,
  ExternalLink,
  Coins,
  MessageSquare,
  PlusCircle,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatMoney } from "@/lib/payments/regional";
import { isTrustedSafepayRedirectUrl } from "@/lib/payments/safepay-config";
import { isTrustedNowpaymentsRedirectUrl } from "@/lib/payments/nowpayments-config";

export interface CheckoutItem {
  title: string;
  priceMinor: number;
  currency: string;
  formattedPrice?: string;
  purpose: "COURSE_PURCHASE" | "SUBSCRIPTION_PURCHASE" | "WALLET_TOP_UP";
  courseId?: string;
  courseSlug?: string;
  tierId?: string;
  offerId?: string;
}

interface SettlementQuoteInfo {
  baseAmountMinor: number;
  baseCurrency: string;
  baseFormatted: string;
  settlementAmountMinor: number;
  settlementCurrency: string;
  settlementFormatted: string;
  fxRate: number;
  fxRateMicros: number;
  fxRateSource: string;
  fxRoundingMode: string;
  quoteExpiresAt: string;
}

interface BankInstructions {
  bankAccountId?: string | null;
  subMethod?: string | null;
  nickname?: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban?: string | null;
  swiftCode?: string | null;
  raastId?: string | null;
  routingNumber?: string | null;
  localMethod?: string | null;
  currency?: string;
  baseAmountMinor?: number;
  baseCurrency?: string;
  settlementAmountMinor?: number;
  settlementCurrency?: string;
  settlementQuote?: SettlementQuoteInfo | null;
  paymentReference: string;
  narrativeInstructions: string;
}

export interface BankAccountOption {
  id: string;
  nickname: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber: string | null;
  iban: string | null;
  swiftCode: string | null;
  raastId: string | null;
  routingNumber: string | null;
  localMethod: string | null;
  currency: string;
  instructions: string | null;
  isDefault: boolean;
  subMethod?: string;
  settlementQuote?: SettlementQuoteInfo | null;
}

export interface MethodCatalogItem {
  key: string;
  label: string;
  shortLabel: string;
  category: "WALLET" | "ONLINE_GATEWAY" | "MANUAL_TRANSFER" | "TELEGRAM_STARS" | "SUPPORT_TICKET";
  legacyMethod: "WALLET" | "CARD" | "CRYPTO" | "BANK_TRANSFER" | "TELEGRAM_STARS" | "DISCORD_TICKET";
  currencyScope: string;
  description: string;
  adminStatus: "AVAILABLE" | "COMING_SOON" | "UNDER_MAINTENANCE" | "CURRENTLY_UNAVAILABLE" | "HIDDEN";
  effectiveStatus: "AVAILABLE" | "COMING_SOON" | "UNDER_MAINTENANCE" | "CURRENTLY_UNAVAILABLE" | "HIDDEN";
  isReady: boolean;
  isSelectable: boolean;
  isVisibleToStudent: boolean;
  isHidden: boolean;
  publicMessage: string;
  readinessReason: string;
  eligibleAccountsCount?: number;
  settlementQuote?: SettlementQuoteInfo | null;
}

export interface PaymentRailConfig {
  id: string;
  name: string;
  provider: string;
  enabled: boolean;
  available: boolean;
  description: string;
  environment?: string;
  status?: string;
  availabilityStatus?: string;
  publicMessage?: string;
  bankAccounts?: BankAccountOption[];
}

export interface PaymentConfigResponse {
  WALLET?: PaymentRailConfig;
  CARD?: PaymentRailConfig;
  BANK_TRANSFER?: PaymentRailConfig;
  CRYPTO?: PaymentRailConfig;
  TELEGRAM_STARS?: PaymentRailConfig;
}

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: CheckoutItem | null;
  userWalletBalanceMinor?: number | null;
  onSuccess?: (result: any) => void;
  onAddFunds?: (shortfallMinor: number) => void;
}

export function CheckoutModal({
  isOpen,
  onClose,
  item,
  userWalletBalanceMinor,
  onSuccess,
  onAddFunds,
}: CheckoutModalProps) {
  const [selectedMethod, setSelectedMethod] = useState<"WALLET" | "BANK_TRANSFER" | "CARD" | "CRYPTO" | null>(null);
  const [selectedSubMethod, setSelectedSubMethod] = useState<string | null>(null);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigResponse | null>(null);
  const [methodCatalog, setMethodCatalog] = useState<MethodCatalogItem[]>([]);
  const [eligibleBankAccounts, setEligibleBankAccounts] = useState<BankAccountOption[]>([]);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>("");
  const [activeSettlementQuote, setActiveSettlementQuote] = useState<SettlementQuoteInfo | null>(null);
  const [discordSupportUrl, setDiscordSupportUrl] = useState("https://discord.gg/edclipse");
  const [isInitializing, setIsInitializing] = useState(false);
  const [initError, setInitError] = useState("");
  const [order, setOrder] = useState<any>(null);
  const [hasNoOperationalMethods, setHasNoOperationalMethods] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Bank Transfer flow state
  const [bankInstructions, setBankInstructions] = useState<BankInstructions | null>(null);
  const [isCreatingAttempt, setIsCreatingAttempt] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [studentNotes, setStudentNotes] = useState("");
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [quoteExpiredRequiresRefresh, setQuoteExpiredRequiresRefresh] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  // Wallet flow state
  const [isProcessingWallet, setIsProcessingWallet] = useState(false);
  const [walletError, setWalletError] = useState("");
  const [walletSuccess, setWalletSuccess] = useState(false);

  // Card flow state
  const [isProcessingCard, setIsProcessingCard] = useState(false);
  const [cardError, setCardError] = useState("");
  const [cardRedirectUrl, setCardRedirectUrl] = useState<string | null>(null);
  const [isPollingStatus, setIsPollingStatus] = useState(false);
  const [cardSuccess, setCardSuccess] = useState(false);

  // Crypto flow state
  const [isProcessingCrypto, setIsProcessingCrypto] = useState(false);
  const [cryptoError, setCryptoError] = useState("");
  const [cryptoRedirectUrl, setCryptoRedirectUrl] = useState<string | null>(null);
  const [isPollingCryptoStatus, setIsPollingCryptoStatus] = useState(false);
  const [cryptoSuccess, setCryptoSuccess] = useState(false);

  // Reset state on open
  useEffect(() => {
    if (isOpen && item) {
      setSelectedMethod(null);
      setSelectedSubMethod(null);
      setMethodCatalog([]);
      setEligibleBankAccounts([]);
      setSelectedBankAccountId("");
      setActiveSettlementQuote(null);
      setInitError("");
      setOrder(null);
      setHasNoOperationalMethods(false);
      setIsSubmitting(false);
      setBankInstructions(null);
      setSelectedFile(null);
      setStudentNotes("");
      setUploadError("");
      setQuoteExpiredRequiresRefresh(false);
      setUploadSuccess(false);
      setWalletError("");
      setWalletSuccess(false);
      setIsProcessingCard(false);
      setCardError("");
      setCardRedirectUrl(null);
      setIsPollingStatus(false);
      setCardSuccess(false);
      setIsProcessingCrypto(false);
      setCryptoError("");
      setCryptoRedirectUrl(null);
      setIsPollingCryptoStatus(false);
      setCryptoSuccess(false);
      initializeOrder();
    }
  }, [isOpen, item]);

  const handleAddFunds = () => {
    if (!item) return;
    const shortfallMinor = Math.max(0, item.priceMinor - (userWalletBalanceMinor || 0));
    const isCardOp = Boolean(paymentConfig?.CARD?.available);
    const isBankOp = Boolean(paymentConfig?.BANK_TRANSFER?.available);
    const isCryptoOp = Boolean(paymentConfig?.CRYPTO?.available);
    const hasExternalOp = isCardOp || isBankOp || isCryptoOp;
    const preferredPathway = hasExternalOp ? "AUTOMATED" : "MANUAL_DISCORD";
    const currentPath = typeof window !== "undefined" ? window.location.pathname : "/subscribe";

    try {
      sessionStorage.setItem(
        "edclipse_pending_checkout",
        JSON.stringify({
          item,
          shortfallMinor,
          returnUrl: currentPath,
          preferredPathway,
          timestamp: Date.now(),
        })
      );
    } catch {}

    if (onAddFunds) {
      onAddFunds(shortfallMinor);
      return;
    }

    const targetSlug = item.tierId || item.courseSlug || item.courseId || "";
    window.location.href = `/wallet?needed=${shortfallMinor}&plan=${encodeURIComponent(targetSlug)}&returnUrl=${encodeURIComponent(currentPath)}&pathway=${preferredPathway}`;
  };

  const initializeOrder = async () => {
    if (!item) return;
    try {
      setIsInitializing(true);
      setInitError("");
      setHasNoOperationalMethods(false);

      // Step 1: Retrieve eligible operational methods BEFORE initiating payable orders
      const currencyQuery = item.currency ? `&currency=${encodeURIComponent(item.currency)}` : "";
      const amountQuery = typeof item.priceMinor === "number" ? `&amountMinor=${item.priceMinor}` : "";
      const configRes = await fetch(
        `/api/checkout/config?purpose=${item.purpose}${currencyQuery}${amountQuery}`,
        { cache: "no-store" }
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      if (configRes?.methods) {
        setPaymentConfig(configRes.methods);
      }
      if (Array.isArray(configRes?.methodCatalog)) {
        setMethodCatalog(configRes.methodCatalog);
      }
      const configBanks = Array.isArray(configRes?.settlementBankAccounts)
        ? configRes.settlementBankAccounts
        : Array.isArray(configRes?.bankAccounts)
        ? configRes.bankAccounts
        : [];
      if (configBanks.length > 0) {
        setEligibleBankAccounts(configBanks);
        const defAcc =
          configBanks.find((a: BankAccountOption) => a.isDefault) ||
          configBanks[0];
        if (defAcc) {
          setSelectedBankAccountId(defAcc.id);
        }
      }
      if (configRes?.discordSupportUrl) {
        setDiscordSupportUrl(configRes.discordSupportUrl);
      }

      // Check operational availability
      const isCardOperational = Boolean(configRes?.methods?.CARD?.available);
      const isBankOperational = Boolean(configRes?.methods?.BANK_TRANSFER?.available);
      const isCryptoOperational = Boolean(configRes?.methods?.CRYPTO?.available);
      const hasOperationalExternal = isCardOperational || isBankOperational || isCryptoOperational;
      const isWalletAllowed =
        item.purpose !== "WALLET_TOP_UP" && configRes?.methods?.WALLET?.available !== false;
      const hasSufficientWallet =
        typeof userWalletBalanceMinor === "number" && userWalletBalanceMinor >= item.priceMinor;

      // Invariant: Do NOT create an unpaid order simply to show a no-methods-available message
      // or merely to display the Add Funds recovery option when wallet balance is insufficient.
      if (!hasOperationalExternal && (!isWalletAllowed || !hasSufficientWallet)) {
        if (!isWalletAllowed) {
          setHasNoOperationalMethods(true);
        } else {
          // Membership or course purchase with insufficient wallet balance and zero external rails:
          // Surface the Wallet shortfall & Add Funds recovery view without creating an unpaid order.
          setSelectedMethod("WALLET");
        }
        setIsInitializing(false);
        return;
      }

      // Step 2: Eligible operational method(s) exist! Now initiate or resume order
      const orderRes = await fetch("/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: item.purpose,
          courseId: item.courseId,
          courseSlug: item.courseSlug,
          tierId: item.tierId,
          offerId: item.offerId,
          amountMinor: item.priceMinor,
        }),
      });

      const data = await orderRes.json();
      if (!orderRes.ok) {
        if (data.code === "NO_PAYMENT_METHODS_AVAILABLE") {
          if (!isWalletAllowed) {
            setHasNoOperationalMethods(true);
          } else {
            setSelectedMethod("WALLET");
          }
          return;
        }
        setInitError(data.error || "Failed to initialize checkout.");
        return;
      }

      setOrder(data.order);
      if (Array.isArray(data.order?.methodCatalog) && data.order.methodCatalog.length > 0) {
        setMethodCatalog(data.order.methodCatalog);
      }
      const orderBanks = Array.isArray(data.order?.settlementBankAccounts)
        ? data.order.settlementBankAccounts
        : Array.isArray(data.order?.eligibleBankAccounts)
        ? data.order.eligibleBankAccounts
        : [];
      if (orderBanks.length > 0) {
        setEligibleBankAccounts(orderBanks);
        const defAcc =
          orderBanks.find((a: BankAccountOption) => a.isDefault) ||
          orderBanks[0];
        if (defAcc) {
          setSelectedBankAccountId(defAcc.id);
        }
      }
      if (data.order?.activeAttempt) {
        if (data.order.activeAttempt.method === "BANK_TRANSFER") {
          setSelectedMethod("BANK_TRANSFER");
          if (data.order.activeAttempt.subMethod) {
            setSelectedSubMethod(data.order.activeAttempt.subMethod);
          }
          if (data.order.activeAttempt.bankAccountId) {
            setSelectedBankAccountId(data.order.activeAttempt.bankAccountId);
          }
          if (data.order.activeAttempt.status === "UNDER_REVIEW") {
            setUploadSuccess(true);
          }
        } else if (data.order.activeAttempt.method === "CARD") {
          setSelectedMethod("CARD");
          if (data.order.status === "FULFILLED" || data.order.status === "PAID") {
            setCardSuccess(true);
          }
        } else if (data.order.activeAttempt.method === "CRYPTO") {
          setSelectedMethod("CRYPTO");
          if (data.order.status === "FULFILLED" || data.order.status === "PAID") {
            setCryptoSuccess(true);
          }
        }
      }
    } catch {
      setInitError("Network error. Please try again.");
    } finally {
      setIsInitializing(false);
    }
  };

  const handleSelectBankTransfer = async (
    explicitBankAccountId?: string,
    subMethodKey?: string,
    refreshQuote?: boolean
  ) => {
    if (isSubmitting || isCreatingAttempt) return;
    setSelectedMethod("BANK_TRANSFER");
    if (subMethodKey) {
      setSelectedSubMethod(subMethodKey);
    }
    if (!order) return;

    let targetBankId =
      typeof explicitBankAccountId === "string" && explicitBankAccountId
        ? explicitBankAccountId
        : selectedBankAccountId || undefined;

    if (!explicitBankAccountId && subMethodKey) {
      const matchingAccounts = eligibleBankAccounts.filter((a) => a.subMethod === subMethodKey);
      const preferred = matchingAccounts.find((a) => a.isDefault) || matchingAccounts[0];
      if (preferred) {
        targetBankId = preferred.id;
        setSelectedBankAccountId(preferred.id);
      }
    } else if (typeof explicitBankAccountId === "string" && explicitBankAccountId) {
      setSelectedBankAccountId(explicitBankAccountId);
    }

    try {
      setIsSubmitting(true);
      setIsCreatingAttempt(true);
      setUploadError("");
      setQuoteExpiredRequiresRefresh(false);

      const res = await fetch("/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          method: "BANK_TRANSFER",
          bankAccountId: targetBankId,
          subMethod: subMethodKey || selectedSubMethod || undefined,
          refreshQuote: Boolean(refreshQuote),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error || "Failed to initiate bank transfer.");
        if (data.code === "FX_QUOTE_EXPIRED" || data.requiresRequote) {
          setQuoteExpiredRequiresRefresh(true);
        }
        return;
      }

      if (data.attempt?.settlementQuote) {
        setActiveSettlementQuote(data.attempt.settlementQuote);
      } else if (data.attempt?.instructions?.settlementQuote) {
        setActiveSettlementQuote(data.attempt.instructions.settlementQuote);
      } else {
        setActiveSettlementQuote(null);
      }

      if (data.attempt?.subMethod) {
        setSelectedSubMethod(data.attempt.subMethod);
      }

      if (data.attempt?.instructions) {
        setBankInstructions(data.attempt.instructions);
        if (data.attempt.instructions.bankAccountId) {
          setSelectedBankAccountId(data.attempt.instructions.bankAccountId);
        }
      }
      if (data.attempt?.status === "UNDER_REVIEW") {
        setUploadSuccess(true);
      }
    } catch {
      setUploadError("Failed to initiate bank transfer details.");
    } finally {
      setIsCreatingAttempt(false);
      setIsSubmitting(false);
    }
  };

  const handleSelectCard = async () => {
    if (isSubmitting || isProcessingCard) return;
    setSelectedMethod("CARD");
    if (!order) return;

    try {
      setIsSubmitting(true);
      setIsProcessingCard(true);
      setCardError("");

      const res = await fetch("/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          method: "CARD",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setCardError(data.error || "Failed to initiate card payment.");
        return;
      }

      if (data.redirectUrl) {
        if (!isTrustedSafepayRedirectUrl(data.redirectUrl)) {
          setCardError("Untrusted payment gateway redirect URL rejected.");
          return;
        }
        setCardRedirectUrl(data.redirectUrl);
      } else {
        setCardError("Missing payment gateway redirect link from Safepay.");
      }
    } catch {
      setCardError("Network error while connecting to card gateway.");
    } finally {
      setIsProcessingCard(false);
      setIsSubmitting(false);
    }
  };

  const handleCheckCardPaymentStatus = async () => {
    if (!order) return;
    try {
      setIsPollingStatus(true);
      setCardError("");

      const res = await fetch(`/api/orders/${order.id}`);
      const data = await res.json();
      if (res.ok && data?.order) {
        if (data.order.status === "FULFILLED" || data.order.status === "PAID") {
          setCardSuccess(true);
          if (onSuccess) onSuccess(data.order);
          setTimeout(() => {
            onClose();
            window.location.reload();
          }, 1500);
        } else {
          setCardError("Payment is still processing or awaiting completion. If you just completed the payment, please allow a few moments for the webhook confirmation.");
        }
      } else {
        setCardError("Unable to verify payment status at this moment.");
      }
    } catch {
      setCardError("Network error while checking payment status.");
    } finally {
      setIsPollingStatus(false);
    }
  };

  const handleSelectCrypto = async () => {
    if (isSubmitting || isProcessingCrypto) return;
    setSelectedMethod("CRYPTO");
    if (!order) return;

    try {
      setIsSubmitting(true);
      setIsProcessingCrypto(true);
      setCryptoError("");

      const res = await fetch("/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          method: "CRYPTO",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setCryptoError(data.error || "Failed to initiate cryptocurrency payment.");
        return;
      }

      if (data.redirectUrl) {
        if (!isTrustedNowpaymentsRedirectUrl(data.redirectUrl)) {
          setCryptoError("Untrusted payment gateway redirect URL rejected.");
          return;
        }
        setCryptoRedirectUrl(data.redirectUrl);
      } else {
        setCryptoError("Missing payment gateway redirect link from NOWPayments.");
      }
    } catch {
      setCryptoError("Network error while connecting to cryptocurrency gateway.");
    } finally {
      setIsProcessingCrypto(false);
      setIsSubmitting(false);
    }
  };

  const handleCheckCryptoPaymentStatus = async () => {
    if (!order) return;
    try {
      setIsPollingCryptoStatus(true);
      setCryptoError("");

      const res = await fetch(`/api/orders/${order.id}`);
      const data = await res.json();
      if (res.ok && data?.order) {
        if (data.order.status === "FULFILLED" || data.order.status === "PAID") {
          setCryptoSuccess(true);
          if (onSuccess) onSuccess(data.order);
          setTimeout(() => {
            onClose();
            window.location.reload();
          }, 1500);
        } else {
          setCryptoError("Payment is still confirming on the blockchain. Once the transaction reaches network confirmations, your access will be activated automatically.");
        }
      } else {
        setCryptoError("Unable to verify cryptocurrency payment status at this moment.");
      }
    } catch {
      setCryptoError("Network error while checking cryptocurrency payment status.");
    } finally {
      setIsPollingCryptoStatus(false);
    }
  };

  const handleWalletPayment = async () => {
    if (!order || isSubmitting || isProcessingWallet) return;
    try {
      setIsSubmitting(true);
      setIsProcessingWallet(true);
      setWalletError("");

      const res = await fetch("/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          method: "WALLET",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setWalletError(data.error || "Wallet purchase failed.");
        return;
      }

      setWalletSuccess(true);
      try {
        sessionStorage.removeItem("edclipse_pending_checkout");
      } catch {}
      if (onSuccess) {
        onSuccess(data);
      }
      setTimeout(() => {
        onClose();
        window.location.reload();
      }, 1200);
    } catch {
      setWalletError("Network error while processing wallet payment.");
    } finally {
      setIsProcessingWallet(false);
      setIsSubmitting(false);
    }
  };

  const handleUploadReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !selectedFile) {
      setUploadError("Please select a valid payment proof receipt file.");
      return;
    }

    try {
      setIsUploadingReceipt(true);
      setUploadError("");

      const formData = new FormData();
      formData.append("file", selectedFile);
      if (studentNotes) {
        formData.append("notes", studentNotes);
      }

      const res = await fetch(`/api/orders/${order.id}/receipt`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error || "Failed to upload receipt.");
        if (data.code === "FX_QUOTE_EXPIRED") {
          setQuoteExpiredRequiresRefresh(true);
        }
        return;
      }

      setUploadSuccess(true);
      if (onSuccess) {
        onSuccess(data);
      }
    } catch {
      setUploadError("Network error while uploading receipt.");
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const copyReference = () => {
    const textToCopy = bankInstructions?.paymentReference || order?.orderNumber;
    if (textToCopy) {
      navigator.clipboard.writeText(textToCopy);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    }
  };

  if (!isOpen || !item) return null;

  const currentPriceFormatted = order?.formattedPrice || item.formattedPrice || formatMoney({ amountMinor: item.priceMinor, currency: item.currency });
  const hasSufficientWallet = typeof userWalletBalanceMinor === "number" && userWalletBalanceMinor >= (order?.amountMinor || item.priceMinor);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Complete Your Purchase" maxWidth="max-w-xl">
      <div className="space-y-6 text-gray-100">
        {/* Order Summary Header */}
        <div className="rounded-xl border border-gray-800 bg-gray-900/60 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs font-semibold tracking-wider text-purple-400 uppercase">
                {item.purpose === "COURSE_PURCHASE"
                  ? "Course Purchase"
                  : item.purpose === "WALLET_TOP_UP"
                  ? "Wallet Top-Up"
                  : "Membership Plan"}
              </span>
              <h3 className="text-lg font-bold text-white mt-0.5">{order?.productTitle || item.title}</h3>
              {order?.orderNumber && (
                <div className="flex items-center gap-1.5 text-xs text-gray-400 mt-1 font-mono">
                  <span>Order:</span>
                  <span className="text-gray-200">{order.orderNumber}</span>
                </div>
              )}
            </div>
            <div className="text-right">
              <span className="text-xs text-gray-400 block">Total Due</span>
              <span className="text-xl font-extrabold text-white">{currentPriceFormatted}</span>
            </div>
          </div>
        </div>

        {/* Initialization Error */}
        {initError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-400 flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to proceed</p>
              <p className="text-xs mt-0.5">{initError}</p>
            </div>
          </div>
        )}

        {isInitializing && (
          <div className="py-8 flex flex-col items-center justify-center text-gray-400 gap-3">
            <RefreshCw className="w-6 h-6 animate-spin text-purple-400" />
            <p className="text-sm">Preparing secure checkout quote...</p>
          </div>
        )}

        {!isInitializing && !initError && (
          <>
            {/* Step 1: Payment Method Selection */}
            {!selectedMethod && (() => {
              const isWalletAllowed = item.purpose !== "WALLET_TOP_UP" && (!paymentConfig || paymentConfig.WALLET?.available !== false);
              const isCardEnabled = !paymentConfig || paymentConfig.CARD?.enabled !== false;
              const isCardOperational = paymentConfig ? Boolean(paymentConfig.CARD?.available) : true;

              const isBankEnabled = !paymentConfig || paymentConfig.BANK_TRANSFER?.enabled !== false;
              const isBankOperational = paymentConfig ? Boolean(paymentConfig.BANK_TRANSFER?.available) : true;

              const isCryptoEnabled = !paymentConfig || paymentConfig.CRYPTO?.enabled !== false;
              const isCryptoOperational = paymentConfig ? Boolean(paymentConfig.CRYPTO?.available) : true;

              const visibleCatalog = methodCatalog.filter(
                (m) =>
                  m.isVisibleToStudent &&
                  m.effectiveStatus !== "HIDDEN" &&
                  m.category !== "SUPPORT_TICKET" &&
                  (item.purpose !== "WALLET_TOP_UP" || m.category !== "WALLET")
              );

              const selectableCatalogCount = visibleCatalog.filter((m) => m.isSelectable).length;

              const totalActiveRails =
                visibleCatalog.length > 0
                  ? selectableCatalogCount
                  : (isWalletAllowed ? 1 : 0) +
                    (isCardEnabled && isCardOperational ? 1 : 0) +
                    (isBankEnabled && isBankOperational ? 1 : 0) +
                    (isCryptoEnabled && isCryptoOperational ? 1 : 0);

              if (hasNoOperationalMethods || totalActiveRails === 0) {
                return (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-6 text-center space-y-4">
                    <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mx-auto">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-base font-bold text-white">No Automated Payment Methods Currently Available</h4>
                      <p className="text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
                        {item.purpose === "WALLET_TOP_UP"
                          ? "Online payment rails are currently undergoing maintenance or awaiting configuration. You can easily fund your wallet or complete purchases through our direct Discord payment ticket support."
                          : "Automated payment checkout is temporarily offline or undergoing maintenance. Our payment support staff is available on Discord to help you complete this order manually."}
                      </p>
                    </div>

                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                      <a
                        href={discordSupportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4752C4] text-white text-xs font-semibold transition-all shadow-lg shadow-[#5865F2]/20"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>Open Discord Payment Ticket</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                      </a>
                      <button
                        type="button"
                        onClick={onClose}
                        className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 text-xs font-medium transition-all cursor-pointer"
                      >
                        Close
                      </button>
                    </div>

                    {order?.orderNumber && (
                      <p className="text-[11px] text-zinc-500 font-mono pt-1">
                        Reference Order: <span className="text-zinc-300 font-bold">{order.orderNumber}</span>
                      </p>
                    )}
                  </div>
                );
              }

              const renderStatusBadge = (m: MethodCatalogItem) => {
                if (m.effectiveStatus === "AVAILABLE") {
                  if (m.category === "WALLET") {
                    return (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        Account Balance
                      </span>
                    );
                  }
                  if (m.category === "ONLINE_GATEWAY") {
                    return (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                        Instant Automated
                      </span>
                    );
                  }
                  return (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Available ({m.currencyScope})
                    </span>
                  );
                }
                if (m.effectiveStatus === "COMING_SOON") {
                  return (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                      Coming Soon
                    </span>
                  );
                }
                if (m.effectiveStatus === "UNDER_MAINTENANCE") {
                  return (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      Under Maintenance
                    </span>
                  );
                }
                return (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700">
                    Unavailable
                  </span>
                );
              };

              const walletItems = visibleCatalog.filter((m) => m.category === "WALLET");
              const onlineGateways = visibleCatalog.filter((m) => m.category === "ONLINE_GATEWAY");
              const manualTransfers = visibleCatalog.filter((m) => m.category === "MANUAL_TRANSFER");
              const telegramStarsItems = visibleCatalog.filter((m) => m.category === "TELEGRAM_STARS");

              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                      Select Payment Method
                    </label>
                    <span className="text-[11px] text-zinc-500 font-medium">
                      {totalActiveRails} {totalActiveRails === 1 ? "method" : "methods"} available
                    </span>
                  </div>

                  {visibleCatalog.length > 0 ? (
                    <div className="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
                      {/* Group 1: Edclipse Wallet */}
                      {walletItems.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                            <Wallet className="w-3.5 h-3.5" />
                            <span>Edclipse Account Balance</span>
                          </div>
                          <div className="grid grid-cols-1 gap-2.5">
                            {walletItems.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                disabled={!m.isSelectable}
                                onClick={() => setSelectedMethod("WALLET")}
                                className={`flex flex-col items-start p-3.5 rounded-xl border transition-all text-left group ${
                                  !m.isSelectable
                                    ? "border-gray-800/50 bg-gray-900/20 opacity-60 cursor-not-allowed"
                                    : "border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-purple-500/50 cursor-pointer"
                                }`}
                              >
                                <div className="flex items-center gap-2 w-full justify-between">
                                  <span className="font-semibold text-white text-sm">{m.label}</span>
                                  {renderStatusBadge(m)}
                                </div>
                                <span className="text-xs text-gray-400 mt-1">
                                  {!m.isSelectable
                                    ? m.publicMessage
                                    : typeof userWalletBalanceMinor === "number"
                                    ? `Available Balance: ${formatMoney({ amountMinor: userWalletBalanceMinor, currency: item.currency })}`
                                    : m.description}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Group 2: Manual Bank & Local Transfers (PKR / USD / INR) */}
                      {manualTransfers.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                            <Building2 className="w-3.5 h-3.5" />
                            <span>Direct Bank & Local Transfers (Staff-Verified)</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {manualTransfers.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                disabled={!m.isSelectable}
                                onClick={() => handleSelectBankTransfer(undefined, m.key)}
                                className={`flex flex-col items-start p-3.5 rounded-xl border transition-all text-left group ${
                                  !m.isSelectable
                                    ? "border-gray-800/50 bg-gray-900/20 opacity-60 cursor-not-allowed"
                                    : "border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-emerald-500/50 cursor-pointer"
                                }`}
                              >
                                <div className="flex items-center gap-1.5 w-full justify-between">
                                  <span className="font-semibold text-white text-xs sm:text-sm truncate">{m.shortLabel || m.label}</span>
                                  {renderStatusBadge(m)}
                                </div>
                                {m.isSelectable && m.settlementQuote ? (
                                  <div className="mt-1.5 w-full rounded-lg bg-emerald-950/30 border border-emerald-500/20 px-2.5 py-1.5 text-[11px]">
                                    <div className="flex items-center justify-between text-emerald-300 font-bold font-mono">
                                      <span>Payable in {m.settlementQuote.settlementCurrency}:</span>
                                      <span>{m.settlementQuote.settlementFormatted}</span>
                                    </div>
                                    <div className="text-[10px] text-zinc-400 mt-0.5">
                                      Rate: 1 {m.settlementQuote.baseCurrency} = {m.settlementQuote.fxRate} {m.settlementQuote.settlementCurrency}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-gray-400 mt-1 leading-relaxed">
                                    {m.isSelectable ? m.description : m.publicMessage}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Group 3: Online Automated Gateways */}
                      {onlineGateways.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>Online Payment Gateways</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {onlineGateways.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                disabled={!m.isSelectable}
                                onClick={() => {
                                  if (m.legacyMethod === "CARD") handleSelectCard();
                                  else if (m.legacyMethod === "CRYPTO") handleSelectCrypto();
                                }}
                                className={`flex flex-col items-start p-3.5 rounded-xl border transition-all text-left group ${
                                  !m.isSelectable
                                    ? "border-gray-800/50 bg-gray-900/20 opacity-60 cursor-not-allowed"
                                    : "border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-blue-500/50 cursor-pointer"
                                }`}
                              >
                                <div className="flex items-center gap-1.5 w-full justify-between">
                                  <span className="font-semibold text-white text-xs sm:text-sm truncate">{m.shortLabel || m.label}</span>
                                  {renderStatusBadge(m)}
                                </div>
                                <span className="text-[11px] text-gray-400 mt-1 leading-relaxed">
                                  {m.isSelectable ? m.description : m.publicMessage}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Group 4: Telegram Stars (XTR) */}
                      {telegramStarsItems.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                            <Coins className="w-3.5 h-3.5" />
                            <span>Telegram Mini-App / Bot Payments (XTR)</span>
                          </div>
                          <div className="grid grid-cols-1 gap-2">
                            {telegramStarsItems.map((m) => (
                              <button
                                key={m.key}
                                type="button"
                                disabled={!m.isSelectable}
                                className="flex flex-col items-start p-3 rounded-xl border border-gray-800/50 bg-gray-900/20 opacity-60 cursor-not-allowed text-left"
                              >
                                <div className="flex items-center gap-1.5 w-full justify-between">
                                  <span className="font-semibold text-white text-xs sm:text-sm">{m.label}</span>
                                  {renderStatusBadge(m)}
                                </div>
                                <span className="text-[11px] text-gray-400 mt-1">
                                  {m.publicMessage || m.description}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Fallback legacy grid if methodCatalog is empty */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {isWalletAllowed && (
                        <button
                          type="button"
                          onClick={() => setSelectedMethod("WALLET")}
                          className="flex flex-col items-start p-4 rounded-xl border border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-purple-500/50 transition-all text-left group"
                        >
                          <div className="w-10 h-10 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                            <Wallet className="w-5 h-5" />
                          </div>
                          <div className="flex items-center gap-1.5 w-full justify-between">
                            <span className="font-semibold text-white text-sm">Edclipse Wallet</span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                              Account Balance
                            </span>
                          </div>
                          <span className="text-xs text-gray-400 mt-1">
                            {typeof userWalletBalanceMinor === "number"
                              ? `Balance: ${formatMoney({ amountMinor: userWalletBalanceMinor, currency: item.currency })}`
                              : "Instant checkout from balance"}
                          </span>
                        </button>
                      )}

                      {isCardEnabled && (
                        <button
                          type="button"
                          onClick={handleSelectCard}
                          disabled={!isCardOperational}
                          className={`flex flex-col items-start p-4 rounded-xl border transition-all text-left group ${
                            !isCardOperational
                              ? "border-gray-800/50 bg-gray-900/20 opacity-50 cursor-not-allowed"
                              : "border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-blue-500/50"
                          }`}
                        >
                          <div className="w-10 h-10 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                            <CreditCard className="w-5 h-5" />
                          </div>
                          <div className="flex items-center gap-1.5 w-full justify-between">
                            <span className="font-semibold text-white text-sm">Credit / Debit Card</span>
                            {isCardOperational ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                Instant Automated
                              </span>
                            ) : (
                              <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Unavailable</span>
                            )}
                          </div>
                          <span className="text-xs text-gray-400 mt-1">
                            Visa, Mastercard, PayPak via Safepay
                          </span>
                        </button>
                      )}

                      {isBankEnabled && (
                        <button
                          type="button"
                          onClick={() => handleSelectBankTransfer()}
                          disabled={!isBankOperational}
                          className={`flex flex-col items-start p-4 rounded-xl border transition-all text-left group ${
                            !isBankOperational
                              ? "border-gray-800/50 bg-gray-900/20 opacity-50 cursor-not-allowed"
                              : "border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-emerald-500/50"
                          }`}
                        >
                          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div className="flex items-center gap-1.5 w-full justify-between">
                            <span className="font-semibold text-white text-sm">Bank Transfer</span>
                            {isBankOperational ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                Manual Staff Review
                              </span>
                            ) : (
                              <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Unavailable</span>
                            )}
                          </div>
                          <span className="text-xs text-gray-400 mt-1">
                            {eligibleBankAccounts.length > 1
                              ? `${eligibleBankAccounts.length} bank accounts available`
                              : "Wire, Raast, IBAN + receipt upload"}
                          </span>
                        </button>
                      )}

                      {isCryptoEnabled && (
                        <button
                          type="button"
                          onClick={handleSelectCrypto}
                          disabled={!isCryptoOperational}
                          className={`flex flex-col items-start p-4 rounded-xl border transition-all text-left group ${
                            !isCryptoOperational
                              ? "border-gray-800/50 bg-gray-900/20 opacity-50 cursor-not-allowed"
                              : "border-gray-800 bg-gray-900/40 hover:bg-gray-800/60 hover:border-amber-500/50"
                          }`}
                        >
                          <div className="w-10 h-10 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                            <Coins className="w-5 h-5" />
                          </div>
                          <div className="flex items-center gap-1.5 w-full justify-between">
                            <span className="font-semibold text-white text-sm">Cryptocurrency</span>
                            {isCryptoOperational ? (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                Instant Automated
                              </span>
                            ) : (
                              <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-semibold">Unavailable</span>
                            )}
                          </div>
                          <span className="text-xs text-gray-400 mt-1">
                            BTC, ETH, USDT, SOL via NOWPayments
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Insufficient Wallet Shortfall & Direct Recovery Callout in Method Selection */}
                  {isWalletAllowed && !hasSufficientWallet && (
                    <div className="mt-2 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>
                            Wallet Shortfall:{" "}
                            <strong className="font-mono font-bold">
                              {formatMoney({
                                amountMinor: Math.max(0, item.priceMinor - (userWalletBalanceMinor || 0)),
                                currency: item.currency,
                              })}
                            </strong>
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Fund your wallet via{" "}
                          {isCardOperational || isBankOperational || isCryptoOperational
                            ? "online top-up or manual Discord ticket"
                            : "our manual Discord funding workflow"}{" "}
                          and return right here to complete your order.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddFunds}
                        className="px-3.5 py-2 rounded-lg font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <PlusCircle className="w-3.5 h-3.5" />
                        <span>
                          Add Funds ({formatMoney({
                            amountMinor: Math.max(0, item.priceMinor - (userWalletBalanceMinor || 0)),
                            currency: item.currency,
                          })})
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Manual Discord Fallback Footer */}
                  <div className="mt-3 rounded-xl border border-zinc-800/80 bg-zinc-900/40 p-3 flex items-center justify-between text-xs text-zinc-400">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Prefer custom or manual payment?</span>
                    </div>
                    <a
                      href={discordSupportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1 shrink-0 ml-2"
                    >
                      <span>Discord Ticket</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })()}

            {/* Step 2A: Wallet Checkout View */}
            {selectedMethod === "WALLET" && (
              <div className="space-y-4 rounded-xl border border-purple-500/20 bg-purple-950/10 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-purple-300">
                    <Wallet className="w-4 h-4 text-purple-400" />
                    <span>Pay with Edclipse Wallet</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMethod(null)}
                    className="text-xs text-gray-400 hover:text-gray-200 underline cursor-pointer"
                  >
                    Change Method
                  </button>
                </div>

                <div className="rounded-lg bg-gray-900/60 border border-gray-800 p-3.5 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Current Balance:</span>
                    <span className="font-semibold text-white">
                      {formatMoney({ amountMinor: userWalletBalanceMinor ?? 0, currency: item.currency })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Order Total:</span>
                    <span className="font-semibold text-white">{currentPriceFormatted}</span>
                  </div>
                  {hasSufficientWallet && typeof userWalletBalanceMinor === "number" && (
                    <div className="flex justify-between text-xs text-zinc-400 pt-1.5 border-t border-zinc-800">
                      <span>Remaining Balance after Payment:</span>
                      <span className="font-semibold text-emerald-400">
                        {formatMoney({
                          amountMinor: userWalletBalanceMinor - item.priceMinor,
                          currency: item.currency,
                        })}
                      </span>
                    </div>
                  )}
                </div>

                {walletError && (
                  <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{walletError}</span>
                  </div>
                )}

                {walletSuccess ? (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-4 text-center text-emerald-300 flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 animate-bounce" />
                    <span className="font-bold">Purchase Successful!</span>
                    <span className="text-xs text-emerald-400/80">Activating your access now...</span>
                  </div>
                ) : hasSufficientWallet ? (
                  <button
                    type="button"
                    disabled={isProcessingWallet || isSubmitting}
                    onClick={handleWalletPayment}
                    className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-purple-600 hover:bg-purple-500 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-purple-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isProcessingWallet || isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Processing Wallet Payment...</span>
                      </>
                    ) : (
                      <>
                        <span>Confirm & Pay {currentPriceFormatted} from Wallet</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 space-y-1 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>Insufficient Wallet Balance</span>
                      </div>
                      <p className="text-zinc-300 leading-relaxed text-[11px]">
                        Remaining amount required:{" "}
                        <strong className="text-amber-300 font-mono font-bold">
                          {formatMoney({
                            amountMinor: Math.max(0, item.priceMinor - (userWalletBalanceMinor || 0)),
                            currency: item.currency,
                          })}
                        </strong>
                      </p>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={handleAddFunds}
                        className="w-full py-3 px-4 rounded-xl font-bold text-xs sm:text-sm bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4" />
                        <span>
                          Add Funds ({formatMoney({
                            amountMinor: Math.max(0, item.priceMinor - (userWalletBalanceMinor || 0)),
                            currency: item.currency,
                          })}) & Complete Order
                        </span>
                      </button>

                      {(() => {
                        const isCardOp = paymentConfig ? Boolean(paymentConfig.CARD?.available) : false;
                        const isBankOp = paymentConfig ? Boolean(paymentConfig.BANK_TRANSFER?.available) : false;
                        const isCryptoOp = paymentConfig ? Boolean(paymentConfig.CRYPTO?.available) : false;
                        const hasOtherMethods = isCardOp || isBankOp || isCryptoOp;
                        if (!hasOtherMethods) {
                          return (
                            <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2.5 text-[11px] text-zinc-400 leading-relaxed">
                              Automated external payment gateways are currently offline. Clicking{" "}
                              <strong className="text-zinc-200">Add Funds</strong> opens the wallet&apos;s manual Discord funding workflow while saving this purchase so you can return and confirm once credited.
                            </div>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={() => setSelectedMethod(null)}
                            className="w-full py-2 px-3 rounded-lg text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                          >
                            Or Select Another Payment Method
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Step 2B: Bank Transfer View */}
            {selectedMethod === "BANK_TRANSFER" && (() => {
              const displayedQuote = activeSettlementQuote || bankInstructions?.settlementQuote || null;
              const filteredAccounts = selectedSubMethod
                ? eligibleBankAccounts.filter((a) => !a.subMethod || a.subMethod === selectedSubMethod)
                : eligibleBankAccounts;
              const accountsToShow = filteredAccounts.length > 0 ? filteredAccounts : eligibleBankAccounts;

              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
                      <Building2 className="w-4 h-4" />
                      <span>Direct Bank & Local Transfer Instructions</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMethod(null);
                        setSelectedSubMethod(null);
                      }}
                      className="text-xs text-gray-400 hover:text-gray-200 underline cursor-pointer"
                    >
                      Change Method
                    </button>
                  </div>

                  {/* Cross-Currency Settlement Quote Banner (e.g. USD Order -> PKR Bank Account) */}
                  {displayedQuote && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
                        <span className="font-bold text-emerald-300 uppercase tracking-wider text-[10px]">
                          Locked Settlement Currency Conversion ({displayedQuote.baseCurrency} &rarr; {displayedQuote.settlementCurrency})
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 font-mono text-[10px] font-bold">
                          1 {displayedQuote.baseCurrency} = {displayedQuote.fxRate} {displayedQuote.settlementCurrency}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <div>
                          <span className="text-[10px] text-zinc-400 block uppercase">Order Price ({displayedQuote.baseCurrency})</span>
                          <span className="font-mono font-bold text-zinc-200 text-sm">{displayedQuote.baseFormatted}</span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-emerald-300 block uppercase font-semibold">
                            Exact Amount to Transfer ({displayedQuote.settlementCurrency})
                          </span>
                          <span className="font-mono font-extrabold text-emerald-300 text-base">
                            {displayedQuote.settlementFormatted}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1 border-t border-emerald-500/15">
                        <span>Source: {displayedQuote.fxRateSource} ({displayedQuote.fxRoundingMode})</span>
                        <span>Quote Lock Expires: {new Date(displayedQuote.quoteExpiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                      </div>
                    </div>
                  )}

                  {/* Receiving Bank Account Selector (when multiple accounts exist) */}
                  {!uploadSuccess && accountsToShow.length > 1 && (
                    <div className="space-y-2">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 block">
                        Select Receiving Account
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {accountsToShow.map((acc) => {
                          const isSelected =
                            selectedBankAccountId === acc.id ||
                            bankInstructions?.bankAccountId === acc.id;
                          return (
                            <button
                              key={acc.id}
                              type="button"
                              disabled={isCreatingAttempt}
                              onClick={() => handleSelectBankTransfer(acc.id, acc.subMethod || selectedSubMethod || undefined)}
                              className={`p-3 rounded-xl border text-left transition-all text-xs cursor-pointer ${
                                isSelected
                                  ? "border-emerald-500 bg-emerald-500/15 text-white shadow-sm"
                                  : "border-gray-800 bg-gray-900/60 text-gray-300 hover:border-gray-700"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold truncate">
                                  {acc.nickname || acc.bankName}
                                </span>
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                                  {acc.currency}
                                </span>
                              </div>
                              <span className="text-[11px] text-gray-400 block truncate mt-0.5">
                                {acc.bankName} • {acc.accountTitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isCreatingAttempt ? (
                    <div className="py-6 flex items-center justify-center text-gray-400 gap-2">
                      <RefreshCw className="w-5 h-5 animate-spin text-emerald-400" />
                      <span className="text-xs">Fetching bank account details...</span>
                    </div>
                  ) : bankInstructions ? (
                    <>
                      {/* Bank Details Card */}
                      <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/10 p-4 space-y-3 text-xs">
                        <div className="flex items-center justify-between border-b border-emerald-500/15 pb-2">
                          <span className="font-bold text-emerald-300">
                            {bankInstructions.nickname || bankInstructions.bankName}
                          </span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {bankInstructions.currency || order?.currency || item.currency} Account
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-gray-300">
                          <div>
                            <span className="text-gray-500 block uppercase tracking-wider text-[10px]">Bank / Provider Name</span>
                            <span className="font-semibold text-white">{bankInstructions.bankName}</span>
                          </div>
                          <div>
                            <span className="text-gray-500 block uppercase tracking-wider text-[10px]">Account Title</span>
                            <span className="font-semibold text-white">{bankInstructions.accountTitle}</span>
                          </div>
                          {bankInstructions.accountNumber && (
                            <div className="col-span-2">
                              <span className="text-gray-500 block uppercase tracking-wider text-[10px]">Account / Mobile Wallet Number</span>
                              <span className="font-mono font-bold text-emerald-300 text-sm select-all">
                                {bankInstructions.accountNumber}
                              </span>
                            </div>
                          )}
                          {bankInstructions.iban && (
                            <div className="col-span-2">
                              <span className="text-gray-500 block uppercase tracking-wider text-[10px]">IBAN</span>
                              <span className="font-mono text-gray-200 select-all">{bankInstructions.iban}</span>
                            </div>
                          )}
                          {bankInstructions.swiftCode && (
                            <div>
                              <span className="text-gray-500 block uppercase tracking-wider text-[10px]">SWIFT / BIC</span>
                              <span className="font-mono text-gray-200 select-all">{bankInstructions.swiftCode}</span>
                            </div>
                          )}
                          {bankInstructions.routingNumber && (
                            <div>
                              <span className="text-gray-500 block uppercase tracking-wider text-[10px]">Routing / IFSC / UPI</span>
                              <span className="font-mono text-gray-200 select-all">{bankInstructions.routingNumber}</span>
                            </div>
                          )}
                          {bankInstructions.raastId && (
                            <div>
                              <span className="text-gray-500 block uppercase tracking-wider text-[10px]">Raast ID</span>
                              <span className="font-mono text-emerald-300 select-all">{bankInstructions.raastId}</span>
                            </div>
                          )}
                          {bankInstructions.localMethod && (
                            <div>
                              <span className="text-gray-500 block uppercase tracking-wider text-[10px]">Transfer Method</span>
                              <span className="font-mono text-gray-200">{bankInstructions.localMethod}</span>
                            </div>
                          )}
                        </div>

                        {bankInstructions.narrativeInstructions && (
                          <div className="text-[11px] text-gray-300 bg-gray-900/40 rounded-lg p-2.5 border border-gray-800">
                            {bankInstructions.narrativeInstructions}
                          </div>
                        )}

                        {/* Authoritative Reference Card with Copy Button */}
                        <div className="mt-3 pt-3 border-t border-emerald-500/20 flex items-center justify-between bg-gray-900/60 p-2.5 rounded-lg">
                          <div>
                            <span className="text-[10px] uppercase font-bold text-purple-400 block">
                              Required Transfer Reference / Narration:
                            </span>
                            <span className="font-mono font-extrabold text-sm text-white">
                              {bankInstructions.paymentReference}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={copyReference}
                            className="py-1.5 px-3 rounded-lg bg-purple-600/30 hover:bg-purple-600/50 text-purple-300 border border-purple-500/30 text-xs font-semibold flex items-center gap-1.5 transition-all"
                          >
                            {copiedRef ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span className="text-emerald-400">Copied!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy Ref</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                    {/* Receipt Submission Form or Review Status */}
                    {uploadSuccess ? (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-5 text-center space-y-2">
                        <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto animate-pulse" />
                        <h4 className="font-bold text-white text-base">Receipt Submitted for Review</h4>
                        <p className="text-xs text-gray-300 max-w-md mx-auto">
                          Our staff verifies incoming bank transfers during operating hours. Once matched with our
                          bank statement, your access will be activated automatically.
                        </p>
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={onClose}
                            className="py-2 px-5 rounded-lg bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-white transition-all"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleUploadReceipt} className="space-y-3">
                        <label className="text-xs font-semibold uppercase tracking-wider text-gray-400 block">
                          Upload Proof of Payment (Receipt / Screenshot)
                        </label>

                        <div className="relative border-2 border-dashed border-gray-700 hover:border-purple-500/60 rounded-xl p-4 text-center cursor-pointer transition-colors bg-gray-900/30">
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => {
                              if (e.target.files?.[0]) {
                                setSelectedFile(e.target.files[0]);
                                setUploadError("");
                              }
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                          />
                          <div className="flex flex-col items-center gap-1.5 pointer-events-none">
                            <Upload className="w-6 h-6 text-purple-400" />
                            {selectedFile ? (
                              <span className="text-xs font-bold text-emerald-400 truncate max-w-xs">
                                Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                              </span>
                            ) : (
                              <>
                                <span className="text-xs font-semibold text-gray-200">
                                  Click or drag & drop transfer receipt
                                </span>
                                <span className="text-[10px] text-gray-500">
                                  Supported: JPG, PNG, WEBP, PDF (Max 5 MB)
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div>
                          <input
                            type="text"
                            placeholder="Optional: Bank sender name or transaction ID..."
                            value={studentNotes}
                            onChange={(e) => setStudentNotes(e.target.value)}
                            className="w-full text-xs rounded-lg border border-gray-800 bg-gray-900/60 px-3 py-2 text-gray-200 placeholder-gray-500 focus:outline-none focus:border-purple-500/60"
                          />
                        </div>

                        {uploadError && (
                          <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 space-y-2">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{uploadError}</span>
                            </div>
                            {quoteExpiredRequiresRefresh && (
                              <button
                                type="button"
                                disabled={isCreatingAttempt}
                                onClick={() =>
                                  handleSelectBankTransfer(
                                    selectedBankAccountId || undefined,
                                    selectedSubMethod || undefined,
                                    true
                                  )
                                }
                                className="w-full py-2 px-3 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Refresh FX Quote &amp; Generate New Payment Attempt</span>
                              </button>
                            )}
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={!selectedFile || isUploadingReceipt}
                          className="w-full py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2"
                        >
                          {isUploadingReceipt ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Uploading & Submitting Receipt...</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4" />
                              <span>Submit Receipt for Staff Verification</span>
                            </>
                          )}
                        </button>
                      </form>
                    )}
                    </>
                  ) : uploadError ? (
                    <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3 space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{uploadError}</span>
                      </div>
                      {quoteExpiredRequiresRefresh && (
                        <button
                          type="button"
                          disabled={isCreatingAttempt}
                          onClick={() =>
                            handleSelectBankTransfer(
                              selectedBankAccountId || undefined,
                              selectedSubMethod || undefined,
                              true
                            )
                          }
                          className="w-full py-2 px-3 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Refresh FX Quote &amp; Generate New Payment Attempt</span>
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })()}

            {/* Step 2C: Safepay Card Checkout View */}
            {selectedMethod === "CARD" && (
              <div className="space-y-4 rounded-xl border border-blue-500/20 bg-blue-950/10 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-blue-300">
                    <CreditCard className="w-4 h-4 text-blue-400" />
                    <span>Pay with Credit / Debit Card</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMethod(null);
                      setCardError("");
                      setCardRedirectUrl(null);
                    }}
                    className="text-xs text-gray-400 hover:text-gray-200 underline"
                  >
                    Change Method
                  </button>
                </div>

                <div className="rounded-lg bg-gray-900/60 border border-gray-800 p-3.5 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Order Reference:</span>
                    <span className="font-mono text-white text-xs">{order?.orderNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Total Due:</span>
                    <span className="font-bold text-white">{currentPriceFormatted}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Payment Gateway:</span>
                    <span className="font-semibold text-blue-400 text-xs">Safepay (Visa, Mastercard, PayPak)</span>
                  </div>
                </div>

                {cardError && (
                  <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{cardError}</span>
                  </div>
                )}

                {cardSuccess ? (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-4 text-center text-emerald-300 flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 animate-bounce" />
                    <span className="font-bold">Card Payment Confirmed!</span>
                    <span className="text-xs text-emerald-400/80">Activating your access now...</span>
                  </div>
                ) : isProcessingCard ? (
                  <div className="py-6 flex flex-col items-center justify-center text-gray-400 gap-2">
                    <RefreshCw className="w-5 h-5 animate-spin text-blue-400" />
                    <span className="text-xs">Preparing secure Safepay checkout session...</span>
                  </div>
                ) : cardRedirectUrl ? (
                  <div className="space-y-3">
                    <a
                      href={cardRedirectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
                    >
                      <span>Proceed to Safepay Checkout</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-800">
                      <span className="text-xs text-gray-400">Completed your card payment?</span>
                      <button
                        type="button"
                        disabled={isPollingStatus}
                        onClick={handleCheckCardPaymentStatus}
                        className="py-1.5 px-3 rounded-lg text-xs font-semibold bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {isPollingStatus ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-400" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>Verify Status</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleSelectCard}
                    className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20 transition-all flex items-center justify-center gap-2"
                  >
                    <span>Initiate Card Payment</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Step 2D: NOWPayments Crypto Checkout View */}
            {selectedMethod === "CRYPTO" && (
              <div className="space-y-4 rounded-xl border border-amber-500/20 bg-amber-950/10 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                    <Coins className="w-4 h-4 text-amber-400" />
                    <span>Pay with Cryptocurrency</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMethod(null);
                      setCryptoError("");
                      setCryptoRedirectUrl(null);
                    }}
                    className="text-xs text-gray-400 hover:text-gray-200 underline"
                  >
                    Change Method
                  </button>
                </div>

                <div className="rounded-lg bg-gray-900/60 border border-gray-800 p-3.5 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Order Reference:</span>
                    <span className="font-mono text-white text-xs">{order?.orderNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Total Due:</span>
                    <span className="font-bold text-white">{currentPriceFormatted}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Payment Gateway:</span>
                    <span className="font-semibold text-amber-400 text-xs">NOWPayments (BTC, ETH, USDT, SOL)</span>
                  </div>
                </div>

                {cryptoError && (
                  <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{cryptoError}</span>
                  </div>
                )}

                {cryptoSuccess ? (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-4 text-center text-emerald-300 flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400 animate-bounce" />
                    <span className="font-bold">Crypto Payment Confirmed!</span>
                    <span className="text-xs text-emerald-400/80">Activating your access now...</span>
                  </div>
                ) : isProcessingCrypto ? (
                  <div className="py-6 flex flex-col items-center justify-center text-gray-400 gap-2">
                    <RefreshCw className="w-5 h-5 animate-spin text-amber-400" />
                    <span className="text-xs">Preparing secure NOWPayments invoice...</span>
                  </div>
                ) : cryptoRedirectUrl ? (
                  <div className="space-y-3">
                    <a
                      href={cryptoRedirectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-600/20 transition-all flex items-center justify-center gap-2"
                    >
                      <span>Proceed to NOWPayments Checkout</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-800">
                      <span className="text-xs text-gray-400">Sent your crypto payment?</span>
                      <button
                        type="button"
                        disabled={isPollingCryptoStatus}
                        onClick={handleCheckCryptoPaymentStatus}
                        className="py-1.5 px-3 rounded-lg text-xs font-semibold bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        {isPollingCryptoStatus ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>Verify Status</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleSelectCrypto}
                    className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-600/20 transition-all flex items-center justify-center gap-2"
                  >
                    <span>Initiate Crypto Payment</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
