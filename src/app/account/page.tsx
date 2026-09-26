"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import {
  User,
  Shield,
  Clock,
  Calendar,
  Key,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Layers,
  ArrowRight,
  ExternalLink,
  Sparkles,
  Copy,
  Check,
  Gift,
  Award,
  Share2,
  Zap,
  Target,
  Wallet,
  CreditCard,
  FileText,
  Printer,
  MessageSquare,
  HelpCircle,
  X,
  Smartphone,
  Monitor,
  Globe,
  ShieldCheck,
  ShieldAlert,
  Laptop,
  Lock,
  RefreshCw,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";

interface SessionItem {
  id: string;
  isCurrent: boolean;
  browserFamily: string;
  osFamily: string;
  deviceCategory: string;
  countryName: string;
  lastSeenAt: string;
  createdAt: string;
}

interface AccountData {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    status: string;
    referralCode?: string;
    referredByCode?: string;
    loyaltyPoints?: number;
    mfaEnabled?: boolean;
    devicePolicy?: "SINGLE_DEVICE" | "TWO_DEVICES";
    membership: {
      type: string;
      isActive: boolean;
      isUnlimited: boolean;
      startedAt: string | null;
      expiresAt: string | null;
      daysRemaining: number;
    };
    activeSubscription?: {
      id: string;
      offerName: string;
      durationDays: number;
      totalAllowance: number;
      startedAt: string;
      expiresAt: string;
    } | null;
    freeCourseAllowance: {
      total: number;
      used: number;
      remaining: number;
      isUnlimited: boolean;
      offerName?: string | null;
    };
    trial?: {
      used: boolean;
      courseId: string | null;
      startedAt: string | null;
      expiresAt: string | null;
      isActive: boolean;
    };
    walletBalanceMinor?: number;
    enrolledCoursesCount: number;
    mustChangePassword?: boolean;
  };
}

interface LoyaltyData {
  loyaltyPoints: number;
  referralCode: string | null;
  referralLink: string | null;
  hasActiveSubscription?: boolean;
  activeSubscriptionExpiresAt?: string | null;
  loyaltySetting?: {
    referralProgramEnabled: boolean;
    pointsPerQualifiedReferral: number;
  };
  stats: {
    totalReferrals: number;
    qualifiedReferrals: number;
    pendingReferrals: number;
  };
  rewards: Array<{
    id: string;
    name: string;
    description: string | null;
    badge?: string | null;
    costPoints: number;
    rewardType: string;
    fulfillmentType?: string;
    durationDays?: number | null;
    courseAllowance?: number | null;
    instructions?: string | null;
    status?: string;
  }>;
  redemptions?: Array<{
    id: string;
    rewardNameSnapshot: string;
    pointsSpent: number;
    fulfillmentType: string;
    status: string;
    createdAt: string;
    fulfilledAt?: string | null;
  }>;
}

interface OfferOption {
  id: string;
  name: string;
  badge: string | null;
  studentDescription: string | null;
  durationDays: number;
  baseAllowance: number;
  bonusAllowance: number;
  priceMinor: number;
  bonusLoyaltyPoints: number;
  eligibility: string;
}

interface EnrolledCourse {
  id: string;
  courseId: string;
  title: string;
  slug: string;
  thumbnailUrl?: string;
  category?: string;
  isEnrolled: boolean;
  hasAccess: boolean;
  accessStatus: "ACTIVE" | "EXPIRED" | "REVOKED" | "NOT_ENROLLED";
  enrollmentType: string;
  grantedAt?: string | null;
  expiresAt?: string | null;
  isUnlimited: boolean;
  consumesFreeSlot: boolean;
  totalLectures: number;
  completedLectures: number;
  progressPercentage: number;
  lastWatchedLecture?: {
    id: string;
    title: string;
    sectionTitle: string;
  } | null;
  entitlement?: {
    enrollmentType: string;
    expiresAt: string | null;
    isUnlimited: boolean;
    status: string;
    consumesFreeSlot: boolean;
  } | null;
}

interface WalletData {
  walletBalanceMinor: number;
  walletBalanceFormatted: string;
  transactions: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    type: string;
    status: string;
    source: string;
    description?: string | null;
    createdAt: string;
  }>;
}

interface StudentOrder {
  id: string;
  orderNumber: string;
  displayType: string;
  isVerifiedReceipt: boolean;
  description: string;
  amountMinor: number;
  amountFormatted: string;
  currency: string;
  purpose: string;
  status: string;
  paymentMethod: string;
  durationDays?: number | null;
  allowance?: number | null;
  loyaltyBonus?: number | null;
  rejectionReason?: string | null;
  verifiedAt?: string | null;
  rejectedAt?: string | null;
  createdAt: string;
}

interface SiteSettingsData {
  discordSupportUrl: string;
  paymentInstructions: string;
  paymentTicketInstructions: string;
}

export default function AccountPage() {
  const router = useRouter();
  const [account, setAccount] = useState<AccountData | null>(null);
  const [enrolledCourses, setEnrolledCourses] = useState<EnrolledCourse[]>([]);
  const [loyaltyData, setLoyaltyData] = useState<LoyaltyData | null>(null);
  const [availableOffers, setAvailableOffers] = useState<OfferOption[]>([]);
  const [walletData, setWalletData] = useState<WalletData | null>(null);
  const [orders, setOrders] = useState<StudentOrder[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettingsData | null>(null);

  // Modals state
  const [selectedOfferForPurchase, setSelectedOfferForPurchase] = useState<OfferOption | null>(null);
  const [isQuickPurchasing, setIsQuickPurchasing] = useState(false);
  const [orderConfirmation, setOrderConfirmation] = useState<any | null>(null);
  const [selectedReceiptOrder, setSelectedReceiptOrder] = useState<any | null>(null);
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(false);

  const [copiedLink, setCopiedLink] = useState(false);
  const [isRedeeming, setIsRedeeming] = useState<string | null>(null);
  const [isSubscribing, setIsSubscribing] = useState<string | null>(null);
  const [isPurchasingOfferWithWallet, setIsPurchasingOfferWithWallet] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<{
    type: "success" | "error" | null;
    message: string;
  }>({ type: null, message: "" });
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Active Sessions & Multi-Device Policy state
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [devicePolicy, setDevicePolicy] = useState<"SINGLE_DEVICE" | "TWO_DEVICES">("SINGLE_DEVICE");
  const [isUpdatingPolicy, setIsUpdatingPolicy] = useState(false);
  const [isRevokingSession, setIsRevokingSession] = useState<string | null>(null);
  const [isRevokingAllOther, setIsRevokingAllOther] = useState(false);

  // Student TOTP 2FA state
  const [isMfaEnabled, setIsMfaEnabled] = useState(false);
  const [isMfaModalOpen, setIsMfaModalOpen] = useState(false);
  const [mfaSetupData, setMfaSetupData] = useState<{
    secret: string;
    otpAuthUrl: string;
    qrSvg: string;
    qrDataUrl: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [isEnablingMfa, setIsEnablingMfa] = useState(false);
  const [mfaError, setMfaError] = useState("");
  const [copiedMfaSecret, setCopiedMfaSecret] = useState(false);

  // Disable 2FA modal state
  const [isDisableMfaModalOpen, setIsDisableMfaModalOpen] = useState(false);
  const [disableMfaPassword, setDisableMfaPassword] = useState("");
  const [isDisablingMfa, setIsDisablingMfa] = useState(false);
  const [disableMfaError, setDisableMfaError] = useState("");

  const loadSessions = async () => {
    try {
      const res = await fetch("/api/auth/sessions", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch {
      // ignore
    }
  };

  const handleUpdateDevicePolicy = async (newPolicy: "SINGLE_DEVICE" | "TWO_DEVICES") => {
    if (isUpdatingPolicy || newPolicy === devicePolicy) return;
    try {
      setIsUpdatingPolicy(true);
      const res = await fetch("/api/auth/device-policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policy: newPolicy }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setDevicePolicy(newPolicy);
        setActionNotice({ type: "success", text: data.message || "Device login policy updated." });
        await loadSessions();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to update device policy." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error updating device policy." });
    } finally {
      setIsUpdatingPolicy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    if (isRevokingSession) return;
    try {
      setIsRevokingSession(sessionId);
      const res = await fetch(`/api/auth/sessions/${sessionId}/revoke`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: "Session remotely revoked." });
        await loadSessions();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to revoke session." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error revoking session." });
    } finally {
      setIsRevokingSession(null);
    }
  };

  const handleRevokeAllOtherSessions = async () => {
    if (isRevokingAllOther) return;
    try {
      setIsRevokingAllOther(true);
      const res = await fetch("/api/auth/sessions/revoke-all", {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: "All other devices have been signed out." });
        await loadSessions();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to sign out other devices." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error signing out other devices." });
    } finally {
      setIsRevokingAllOther(false);
    }
  };

  const handleOpenMfaModal = async () => {
    setIsMfaModalOpen(true);
    setMfaError("");
    setMfaCode("");
    try {
      const res = await fetch("/api/auth/mfa/setup", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMfaSetupData(data);
      } else {
        setMfaError("Failed to initiate 2FA setup.");
      }
    } catch {
      setMfaError("Network error setting up 2FA.");
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isEnablingMfa || !mfaSetupData || !mfaCode.trim()) return;
    try {
      setIsEnablingMfa(true);
      setMfaError("");
      const res = await fetch("/api/auth/mfa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: mfaCode.trim(), secret: mfaSetupData.secret }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsMfaModalOpen(false);
        setIsMfaEnabled(true);
        setActionNotice({ type: "success", text: "Two-Factor Authentication is now enabled on your account!" });
        await loadAccountData();
      } else {
        setMfaError(data.error || "Invalid verification code.");
      }
    } catch {
      setMfaError("Network error verifying code.");
    } finally {
      setIsEnablingMfa(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDisablingMfa || !disableMfaPassword) return;
    try {
      setIsDisablingMfa(true);
      setDisableMfaError("");
      const res = await fetch("/api/auth/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disableMfaPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsDisableMfaModalOpen(false);
        setIsMfaEnabled(false);
        setDisableMfaPassword("");
        setActionNotice({ type: "success", text: "Two-Factor Authentication has been disabled." });
        await loadAccountData();
      } else {
        setDisableMfaError(data.error || "Incorrect password.");
      }
    } catch {
      setDisableMfaError("Network error disabling 2FA.");
    } finally {
      setIsDisablingMfa(false);
    }
  };

  const loadAccountData = async () => {
    try {
      const [meRes, coursesRes, loyaltyRes, offersRes, walletRes, ordersRes, settingsRes, sessionsRes, policyRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/courses", { cache: "no-store" }),
        fetch("/api/loyalty", { cache: "no-store" }),
        fetch("/api/offers", { cache: "no-store" }),
        fetch("/api/wallet", { cache: "no-store" }).catch(() => null),
        fetch("/api/orders", { cache: "no-store" }).catch(() => null),
        fetch("/api/settings", { cache: "no-store" }).catch(() => null),
        fetch("/api/auth/sessions", { cache: "no-store" }).catch(() => null),
        fetch("/api/auth/device-policy", { cache: "no-store" }).catch(() => null),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setAccount(meData);
        if (typeof meData.user?.mfaEnabled === "boolean") {
          setIsMfaEnabled(meData.user.mfaEnabled);
        }
        if (meData.user?.devicePolicy) {
          setDevicePolicy(meData.user.devicePolicy);
        }
      } else {
        router.push("/login");
        return;
      }

      if (coursesRes.ok) {
        const coursesData = await coursesRes.json();
        const enrolled = (coursesData.courses || []).filter(
          (c: EnrolledCourse) => c.isEnrolled
        );
        setEnrolledCourses(enrolled);
      }

      if (loyaltyRes.ok) {
        const loyaltyJson = await loyaltyRes.json();
        setLoyaltyData(loyaltyJson);
      }

      if (offersRes.ok) {
        const offersJson = await offersRes.json();
        setAvailableOffers(offersJson.offers || []);
      }

      if (walletRes && walletRes.ok) {
        const walletJson = await walletRes.json();
        setWalletData(walletJson);
      }

      if (ordersRes && ordersRes.ok) {
        const ordersJson = await ordersRes.json();
        setOrders(ordersJson.orders || []);
      }

      if (settingsRes && settingsRes.ok) {
        const settingsJson = await settingsRes.json();
        setSiteSettings(settingsJson);
      }

      if (sessionsRes && sessionsRes.ok) {
        const sessionsData = await sessionsRes.json();
        setSessions(sessionsData.sessions || []);
      }

      if (policyRes && policyRes.ok) {
        const policyData = await policyRes.json();
        if (policyData.devicePolicy) {
          setDevicePolicy(policyData.devicePolicy);
        }
      }
    } catch (err) {
      console.error("Account load error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAccountData();
  }, [router]);

  const handleCopyReferral = () => {
    if (!loyaltyData?.referralLink) return;
    navigator.clipboard.writeText(loyaltyData.referralLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleRedeemReward = async (rewardId: string, rewardName: string) => {
    if (isRedeeming) return;
    try {
      setIsRedeeming(rewardId);
      setActionNotice(null);
      const res = await fetch("/api/loyalty/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rewardId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: `Redeemed ${rewardName} successfully!` });
        await loadAccountData();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to redeem reward." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error redeeming reward." });
    } finally {
      setIsRedeeming(null);
    }
  };

  const handleSubscribeOffer = async (offerId: string, offerName: string) => {
    if (isSubscribing) return;
    try {
      setIsSubscribing(offerId);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offerId}/subscribe`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({ type: "success", text: `Subscribed to ${offerName} successfully!` });
        await loadAccountData();
      } else {
        setActionNotice({ type: "error", text: data.error || "Failed to activate subscription." });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error activating offer." });
    } finally {
      setIsSubscribing(null);
    }
  };

  const handlePurchaseOfferWithWallet = async (offerId: string, offerName: string) => {
    if (isPurchasingOfferWithWallet) return;
    try {
      setIsPurchasingOfferWithWallet(offerId);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offerId}/purchase-with-wallet`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionNotice({
          type: "success",
          text: `Successfully activated ${offerName} using your wallet balance!`,
        });
        await loadAccountData();
      } else {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to purchase subscription with wallet.",
        });
      }
    } catch {
      setActionNotice({ type: "error", text: "Network error processing wallet purchase." });
    } finally {
      setIsPurchasingOfferWithWallet(null);
    }
  };

  const handleQuickPurchase = async (offerId: string) => {
    if (isQuickPurchasing) return;
    try {
      setIsQuickPurchasing(true);
      setActionNotice(null);
      const res = await fetch(`/api/offers/${offerId}/quick-purchase`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setActionNotice({
          type: "error",
          text: data.error || "Failed to create quick purchase request.",
        });
        return;
      }

      setSelectedOfferForPurchase(null);
      setOrderConfirmation(data);
      await loadAccountData();
    } catch {
      setActionNotice({ type: "error", text: "Network error creating quick purchase order." });
    } finally {
      setIsQuickPurchasing(false);
    }
  };

  const handleViewReceipt = async (orderId: string) => {
    try {
      setIsLoadingReceipt(true);
      const res = await fetch(`/api/orders/${orderId}`);
      if (!res.ok) {
        setActionNotice({ type: "error", text: "Failed to load order receipt details." });
        return;
      }
      const data = await res.json();
      setSelectedReceiptOrder(data);
    } catch {
      setActionNotice({ type: "error", text: "Network error loading receipt details." });
    } finally {
      setIsLoadingReceipt(false);
    }
  };

  const handleCopyOrderId = (orderNum: string) => {
    navigator.clipboard.writeText(orderNum);
    setCopiedOrderId(true);
    setTimeout(() => setCopiedOrderId(false), 2000);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChangingPassword) return;

    if (!currentPassword) {
      setPasswordStatus({ type: "error", message: "Enter your current password." });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordStatus({
        type: "error",
        message: "New password must be at least 6 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: "error", message: "New passwords do not match." });
      return;
    }

    setIsChangingPassword(true);
    setPasswordStatus({ type: null, message: "" });

    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setPasswordStatus({
          type: "error",
          message: data.error || "Failed to update password.",
        });
      } else {
        setPasswordStatus({
          type: "success",
          message: "Password updated successfully!",
        });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } catch {
      setPasswordStatus({
        type: "error",
        message: "Failed to connect to server.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      // ignore
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100">
        <Navbar />
        <main className="max-w-4xl mx-auto px-4 py-12 space-y-6 animate-pulse">
          <div className="h-8 w-48 bg-zinc-800 rounded" />
          <div className="h-40 bg-zinc-900 border border-zinc-800 rounded-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="h-48 bg-zinc-900 border border-zinc-800 rounded-2xl" />
            <div className="h-48 bg-zinc-900 border border-zinc-800 rounded-2xl" />
          </div>
        </main>
      </div>
    );
  }

  const user = account?.user;
  const membership = user?.membership;
  const allowance = user?.freeCourseAllowance;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      <Navbar user={user ? { userId: user.id, email: user.email, name: user.name, role: user.role as any, status: user.status as any, sessionVersion: 1 } : null} />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
              Account &amp; Membership
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Manage your private LMS account profile, membership duration, and security settings.
            </p>
          </div>

          <button
            onClick={handleLogout}
            className="self-start sm:self-auto px-3.5 py-2 text-xs font-medium text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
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
              className="text-zinc-400 hover:text-zinc-200 text-sm font-bold px-1"
            >
              ×
            </button>
          </div>
        )}

        {/* User Profile Card */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center text-white text-xl font-bold shadow-lg shadow-violet-500/25">
              {user?.name ? user.name[0].toUpperCase() : "U"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-zinc-100">{user?.name}</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {user?.status}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/30">
                  {user?.role}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5 font-mono">{user?.email}</p>
            </div>
          </div>
        </div>

        {/* Membership, Free Allowance & Wallet Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Membership Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                <span>Platform Membership</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${
                  membership?.isUnlimited
                    ? "bg-violet-500/10 text-violet-300 border-violet-500/30"
                    : membership?.isActive
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                    : membership?.type === "NONE" || !membership?.expiresAt
                    ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                    : "bg-rose-500/10 text-rose-300 border-rose-500/30"
                }`}
              >
                {membership?.isUnlimited
                  ? "Unlimited"
                  : membership?.isActive
                  ? "Active"
                  : membership?.type === "NONE" || !membership?.expiresAt
                  ? "Free Tier"
                  : "Expired"}
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-zinc-100 tracking-tight">
                {membership?.isUnlimited ? (
                  "Unlimited Access"
                ) : membership?.isActive ? (
                  <>
                    {membership?.daysRemaining}{" "}
                    <span className="text-sm font-normal text-zinc-400">
                      days remaining
                    </span>
                  </>
                ) : (
                  "Free Tier"
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {membership?.isUnlimited
                  ? "Permanent access granted by administrator."
                  : membership?.isActive && membership?.expiresAt
                  ? `Access valid until ${new Date(
                      membership.expiresAt
                    ).toLocaleDateString()}`
                  : user?.trial?.isActive && user.trial.expiresAt
                  ? `24-Hour Trial Active until ${new Date(user.trial.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
                  : !user?.trial?.used
                  ? "1 Free 24-Hour Course Trial available for activation."
                  : "Trial expired. Purchase an offer or course to unlock access."}
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Subscription Plan:</span>
              <span className="font-medium text-violet-300 truncate max-w-[180px] text-right">
                {user?.activeSubscription?.offerName || (membership?.isActive ? "Standard Membership" : "Free Tier (Pay-As-You-Go)")}
              </span>
            </div>

            <Link
              href="/subscribe"
              className="w-full py-2 px-3 text-center rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-md shadow-violet-900/30 transition-all flex items-center justify-center gap-1.5 active:scale-98"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>{membership?.isActive ? "Manage Plan / View All Plans" : "Browse Membership Plans"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Free Course Allowance Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold uppercase tracking-wider">
                <BookOpen className="w-4 h-4" />
                <span>Free Course Allowance</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 whitespace-nowrap">
                {allowance?.isUnlimited ? "Unlimited" : `${allowance?.total ?? 0} Allowance`}
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-zinc-100 tracking-tight">
                {allowance?.isUnlimited ? (
                  "Unlimited"
                ) : (
                  <>
                    {allowance?.used ?? 0}{" "}
                    <span className="text-sm font-normal text-zinc-400">
                      of {allowance?.total ?? 0} used
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                {allowance?.isUnlimited
                  ? "You can enroll in any course without consuming free slots."
                  : `${allowance?.remaining ?? 0} free course enrollment slot(s) remaining.`}
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Remaining Slots:</span>
              <span className="font-mono text-zinc-300 font-semibold">
                {allowance?.isUnlimited ? "∞" : allowance?.remaining ?? 0}
              </span>
            </div>
          </div>

          {/* Edclipse Wallet Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
                <Wallet className="w-4 h-4" />
                <span>Edclipse Wallet</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 whitespace-nowrap">
                Stored Balance
              </span>
            </div>

            <div>
              <div className="text-3xl font-extrabold text-emerald-400 tracking-tight font-mono">
                {walletData?.walletBalanceFormatted || "$0.00"}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Available to purchase courses or activate memberships anytime.
              </p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>Ledger Records:</span>
              <span className="font-mono text-zinc-300 font-semibold">
                {walletData?.transactions?.length ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* Loyalty & Referral Rewards */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <span>Loyalty &amp; Referral Rewards</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                    {loyaltyData?.loyaltyPoints ?? 0} Pts
                  </span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Earn {loyaltyData?.loyaltySetting?.pointsPerQualifiedReferral || 50} points whenever a referred friend activates an eligible platform subscription.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-zinc-950/80 border border-zinc-800 px-3 py-1.5 rounded-xl text-xs">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-zinc-400">Balance:</span>
              <span className="font-bold text-amber-300 font-mono">
                {loyaltyData?.loyaltyPoints ?? 0}
              </span>
              <span className="text-zinc-500 text-[11px]">pts</span>
            </div>
          </div>

          {/* Referral Progress UX Banner */}
          {(() => {
            const subReward = loyaltyData?.rewards?.find((r) => r.rewardType === "FREE_SUBSCRIPTION") || {
              name: "Free 45-Day Subscription",
              costPoints: 250,
            };
            const goalPoints = subReward.costPoints || 250;
            const currentPoints = loyaltyData?.loyaltyPoints ?? 0;
            const pointsPerRef = loyaltyData?.loyaltySetting?.pointsPerQualifiedReferral || 50;
            const qualifiedCount = loyaltyData?.stats?.qualifiedReferrals ?? 0;
            const targetRefs = Math.ceil(goalPoints / pointsPerRef);
            const remainingRefs = Math.max(0, Math.ceil((goalPoints - currentPoints) / pointsPerRef));
            const progressPct = Math.min(100, Math.round((currentPoints / goalPoints) * 100));

            return (
              <div className="p-4 rounded-xl bg-gradient-to-br from-violet-950/30 via-zinc-950/60 to-amber-950/20 border border-zinc-800/90 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-zinc-300 font-medium">Next Milestone Reward:</span>
                    <strong className="text-zinc-100 font-semibold">{subReward.name}</strong>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-mono">
                    <span className="text-zinc-400">
                      Qualified: <strong className="text-amber-300">{qualifiedCount}/{targetRefs}</strong>
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-zinc-400">
                      Points: <strong className="text-amber-300">{currentPoints}/{goalPoints} pts</strong>
                    </span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-zinc-800/80 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-amber-500 via-violet-500 to-emerald-400 h-full rounded-full transition-all duration-500 shadow-sm"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-0.5">
                  <span>
                    {currentPoints >= goalPoints ? (
                      <span className="text-emerald-400 font-medium flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        You have earned enough points to claim {subReward.name}!
                      </span>
                    ) : (
                      <span>
                        <strong className="text-amber-300">{remainingRefs}</strong> more successful referral{remainingRefs === 1 ? "" : "s"} to earn this reward
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-zinc-500">{progressPct}%</span>
                </div>
              </div>
            );
          })()}

          {/* Referral Link & Authoritative Counts */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-2">
              <label className="block text-xs font-medium text-zinc-400">
                Your Personal Referral Link &amp; Code ({loyaltyData?.referralCode || "Generating..."})
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={loyaltyData?.referralLink || ""}
                  className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-zinc-300 select-all"
                />
                <button
                  onClick={handleCopyReferral}
                  disabled={!loyaltyData?.referralLink}
                  className="px-3.5 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-violet-600/20 shrink-0"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500">
                Share this link with friends. Anti-abuse verification applies: points award upon eligible subscription activation.
              </p>
            </div>

            {/* Authoritative Referral Counts */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-zinc-950/60 border border-zinc-800/80 rounded-xl text-center">
              <div>
                <span className="text-[10px] text-zinc-500 uppercase block font-medium">Invites</span>
                <span className="text-base font-bold text-zinc-200 font-mono">
                  {loyaltyData?.stats?.totalReferrals ?? 0}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-emerald-400 uppercase block font-medium">Qualified</span>
                <span className="text-base font-bold text-emerald-300 font-mono">
                  {loyaltyData?.stats?.qualifiedReferrals ?? 0}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-amber-400 uppercase block font-medium">Pending</span>
                <span className="text-base font-bold text-amber-300 font-mono">
                  {loyaltyData?.stats?.pendingReferrals ?? 0}
                </span>
              </div>
            </div>
          </div>

          {/* Reward Catalog */}
          <div className="space-y-3 pt-2 border-t border-zinc-800/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5 text-violet-400" />
              <span>Redeem Rewards</span>
            </h4>

            {(!loyaltyData?.rewards || loyaltyData.rewards.length === 0) ? (
              <p className="text-xs text-zinc-500 italic">No rewards currently configured in the catalog.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {loyaltyData.rewards.map((reward) => {
                  const userPoints = loyaltyData.loyaltyPoints ?? 0;
                  const canAfford = userPoints >= reward.costPoints;
                  const isBeingRedeemed = isRedeeming === reward.id;
                  const isSubReward = reward.rewardType === "FREE_SUBSCRIPTION";
                  const hasActiveSub = Boolean(loyaltyData.hasActiveSubscription);

                  // Anti-stacking rule for subscriptions
                  const isBlockedByActiveSub = isSubReward && hasActiveSub;

                  return (
                    <div
                      key={reward.id}
                      className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/80 flex flex-col justify-between space-y-3 hover:border-zinc-700/60 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-zinc-100">{reward.name}</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            {reward.costPoints} Pts
                          </span>
                        </div>
                        {reward.description && (
                          <p className="text-[11px] text-zinc-400 leading-relaxed">
                            {reward.description}
                          </p>
                        )}
                        {reward.instructions && reward.rewardType === "CUSTOM" && (
                          <p className="text-[10px] text-zinc-500 italic">
                            Fulfillment: {reward.instructions}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <button
                          onClick={() => handleRedeemReward(reward.id, reward.name)}
                          disabled={!canAfford || Boolean(isRedeeming) || isBlockedByActiveSub}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                            isBlockedByActiveSub
                              ? "bg-zinc-800/40 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                              : canAfford
                              ? "bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 cursor-pointer"
                              : "bg-zinc-800/40 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                          }`}
                        >
                          {isBeingRedeemed ? (
                            <span className="w-3.5 h-3.5 border-2 border-amber-300/40 border-t-amber-300 rounded-full animate-spin" />
                          ) : isBlockedByActiveSub ? (
                            <span>Available after current subscription expires</span>
                          ) : canAfford ? (
                            <>
                              <Gift className="w-3.5 h-3.5" />
                              <span>Redeem Reward</span>
                            </>
                          ) : (
                            <span>Need {reward.costPoints - userPoints} more pts</span>
                          )}
                        </button>

                        {isBlockedByActiveSub && loyaltyData.activeSubscriptionExpiresAt && (
                          <p className="text-[10px] text-zinc-500 text-center">
                            Your active subscription expires on{" "}
                            <span className="font-mono text-zinc-400">
                              {new Date(loyaltyData.activeSubscriptionExpiresAt).toLocaleDateString()}
                            </span>
                            . Subscriptions cannot be stacked.
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Edclipse Wallet & Transaction History */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <span>Edclipse Wallet &amp; Balance</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
                    {walletData?.walletBalanceFormatted || "$0.00"}
                  </span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Stored funds you can use to purchase courses directly or activate platform memberships.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-400">Available:</span>
              <span className="text-lg font-extrabold text-emerald-400 font-mono">
                {walletData?.walletBalanceFormatted || "$0.00"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <BookOpen className="w-4 h-4 text-violet-400" />
                <span>Buy Individual Courses</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                On any course page, click <strong>&quot;Buy with Balance&quot;</strong> to gain paid access without touching your subscription free course allowance.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Zap className="w-4 h-4 text-amber-400" />
                <span>Activate Memberships</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                When your subscription expires, activate new membership plans instantly using your stored balance below.
              </p>
            </div>
          </div>

          {/* Wallet Transaction Ledger */}
          <div className="space-y-2 pt-2">
            <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
              Recent Wallet Transactions
            </span>

            {(!walletData?.transactions || walletData.transactions.length === 0) ? (
              <p className="text-xs text-zinc-500 italic py-2">
                No wallet transactions recorded yet. Contact an administrator to add funds to your wallet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-950 text-zinc-400 font-mono text-[10px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 font-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {walletData.transactions.slice(0, 10).map((tx) => (
                      <tr key={tx.id} className="hover:bg-zinc-900/40">
                        <td className="py-2.5 px-3 font-mono text-zinc-400 text-[11px]">
                          {new Date(tx.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-zinc-800 text-zinc-300 border border-zinc-700">
                            {tx.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-zinc-300 max-w-xs truncate">
                          {tx.description || tx.source}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold">
                          <span className={tx.amountMinor >= 0 ? "text-emerald-400" : "text-rose-400"}>
                            {tx.amountMinor >= 0 ? "+" : ""}${(tx.amountMinor / 100).toFixed(2)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[10px] text-zinc-400">
                          {tx.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Payment & Order History */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-zinc-800/80">
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <FileText className="w-4 h-4 text-violet-400" />
                <span>Payment &amp; Order History</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/30 font-mono">
                  {orders.length}
                </span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Review your subscription requests, payment receipts, and order statuses.
              </p>
            </div>
          </div>

          {orders.length === 0 ? (
            <p className="text-xs text-zinc-500 italic py-2">
              No orders or payments recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-950 text-zinc-400 font-mono text-[10px] uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Order #</th>
                    <th className="py-2.5 px-3">Plan / Purpose</th>
                    <th className="py-2.5 px-3">Amount</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {orders.map((o) => {
                    const isReceipt = o.isVerifiedReceipt;
                    const isRejected = o.status === "REJECTED";

                    return (
                      <tr key={o.id} className="hover:bg-zinc-900/40">
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">
                          {o.orderNumber}
                        </td>
                        <td className="py-2.5 px-3 text-zinc-200 font-medium">
                          {o.description}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-400">
                          {o.amountFormatted}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-zinc-400 text-[11px]">
                          {new Date(o.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 px-3">
                          {isReceipt ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>VERIFIED</span>
                            </span>
                          ) : isRejected ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/30">
                              <AlertCircle className="w-3 h-3" />
                              <span>REJECTED</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                              <Clock className="w-3 h-3" />
                              <span>AWAITING PAYMENT</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => handleViewReceipt(o.id)}
                            disabled={isLoadingReceipt}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-medium transition-colors cursor-pointer"
                          >
                            View Receipt / Request
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Membership Subscription / Renewal Options */}
        {(!membership?.isActive || !user?.activeSubscription) && availableOffers.length > 0 && (
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-violet-400" />
                  <span>Choose a Membership Plan</span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Select a subscription plan to unlock course allowances and full catalog access.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              {availableOffers.map((offer) => {
                const isSubbingThis = isSubscribing === offer.id;
                const totalAllowed = offer.baseAllowance + offer.bonusAllowance;
                const priceDollars = (offer.priceMinor || 0) / 100;

                return (
                  <div
                    key={offer.id}
                    className="p-5 rounded-xl bg-zinc-950/70 border border-zinc-800 hover:border-violet-500/40 transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-100">{offer.name}</span>
                        {offer.badge && (
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 border border-violet-500/30">
                            {offer.badge}
                          </span>
                        )}
                      </div>

                      {offer.studentDescription && (
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          {offer.studentDescription}
                        </p>
                      )}

                      <div className="pt-2 border-t border-zinc-800/60 grid grid-cols-3 gap-2 text-[11px] text-zinc-400 font-mono">
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Price</span>
                          <span className="text-emerald-400 font-bold">
                            {offer.priceMinor === 0 ? "Free" : `$${priceDollars.toFixed(2)}`}
                          </span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Duration</span>
                          <span>{offer.durationDays} Days</span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Allowance</span>
                          <span>{totalAllowed} Courses</span>
                        </div>
                      </div>

                      {offer.bonusLoyaltyPoints > 0 && (
                        <div className="text-[11px] text-amber-300 font-medium flex items-center gap-1">
                          <Award className="w-3 h-3 text-amber-400" />
                          <span>Includes +{offer.bonusLoyaltyPoints} Bonus Loyalty Points</span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <button
                        onClick={() => {
                          if (offer.priceMinor === 0) {
                            handleSubscribeOffer(offer.id, offer.name);
                          } else {
                            setSelectedOfferForPurchase(offer);
                          }
                        }}
                        disabled={Boolean(isSubscribing || isPurchasingOfferWithWallet || isQuickPurchasing)}
                        className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold shadow-md bg-violet-600 hover:bg-violet-500 text-white shadow-violet-600/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isSubbingThis ? (
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <span>
                              {offer.priceMinor === 0
                                ? `Activate ${offer.name} (Free)`
                                : `Subscribe — $${priceDollars.toFixed(2)}`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>

                      {offer.priceMinor > 0 && (
                        <div className="flex items-center justify-between text-[10px] text-zinc-500 px-1">
                          <span>Wallet: {walletData?.walletBalanceFormatted || "$0.00"}</span>
                          <span>Discord / Card / Crypto accepted</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Enrolled Courses */}
        <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-violet-400" />
              <span>Enrolled Courses ({enrolledCourses.length})</span>
            </h3>
            <Link
              href="/"
              className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1"
            >
              <span>Explore All Courses</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {enrolledCourses.length === 0 ? (
            <div className="p-6 rounded-xl bg-zinc-950/50 border border-dashed border-zinc-800 text-center">
              <p className="text-xs text-zinc-400">
                You are not enrolled in any courses yet.
              </p>
              <Link
                href="/"
                className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-medium"
              >
                <span>Browse Courses</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enrolledCourses.map((c) => {
                const enrollmentType = c.enrollmentType || c.entitlement?.enrollmentType || "ENROLLED";
                const isUnlimited = c.isUnlimited ?? c.entitlement?.isUnlimited ?? false;
                const expiresAt = c.expiresAt || c.entitlement?.expiresAt;
                const grantedAt = c.grantedAt;
                const status = c.accessStatus || (c.hasAccess ? "ACTIVE" : "EXPIRED");

                return (
                  <div
                    key={c.id}
                    className="p-5 rounded-xl bg-zinc-950/70 border border-zinc-800 hover:border-zinc-700/80 transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400 bg-violet-950/50 px-2 py-0.5 rounded border border-violet-800/40">
                          {enrollmentType.replace(/_/g, " ")}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                            status === "ACTIVE"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                              : status === "EXPIRED"
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                              : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                          }`}
                        >
                          {status}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-zinc-100 line-clamp-1">
                        {c.title}
                      </h4>

                      {/* Progress bar */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>Progress</span>
                          <span className="font-semibold text-zinc-200">
                            {c.progressPercentage}%
                            {c.totalLectures > 0 && (
                              <span className="text-zinc-500 font-normal">
                                {" "}({c.completedLectures || 0}/{c.totalLectures})
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-violet-600 to-indigo-500 transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, c.progressPercentage))}%` }}
                          />
                        </div>
                      </div>

                      {/* Dates meta */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 pt-2 border-t border-zinc-800/60 font-mono">
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Granted</span>
                          <span>{grantedAt ? new Date(grantedAt).toLocaleDateString() : "Active"}</span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[10px] uppercase">Expires</span>
                          <span>
                            {isUnlimited
                              ? "Unlimited"
                              : expiresAt
                              ? new Date(expiresAt).toLocaleDateString()
                              : "No expiry"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex items-center justify-between">
                      <Link
                        href={`/courses/${c.slug}`}
                        className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                      >
                        Course Details
                      </Link>
                      <Link
                        href={
                          c.lastWatchedLecture?.id
                            ? `/learn/${c.slug}/${c.lastWatchedLecture.id}`
                            : `/courses/${c.slug}`
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-violet-900/30 transition-colors"
                      >
                        <span>Continue Course</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Security, Devices & Sessions Section */}
        <div className="space-y-6">
          <div className="pb-2 border-b border-zinc-800">
            <h3 className="text-lg font-bold text-zinc-100 flex items-center gap-2">
              <Shield className="w-5 h-5 text-violet-400" />
              <span>Account Security &amp; Devices</span>
            </h3>
            <p className="text-xs text-zinc-400">
              Manage multi-factor authentication, active login sessions, and sign-in device limits.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 1. Two-Factor Authentication (TOTP) Card */}
            <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-200 text-sm font-bold">
                    <ShieldCheck className={`w-4 h-4 ${isMfaEnabled ? "text-emerald-400" : "text-zinc-400"}`} />
                    <span>Two-Factor Authentication (2FA)</span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                      isMfaEnabled
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-zinc-800 text-zinc-400 border-zinc-700"
                    }`}
                  >
                    {isMfaEnabled ? "Active" : "Disabled"}
                  </span>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">
                  Protect your account with a 6-digit TOTP security code from your authenticator app (Google Authenticator, Apple Passwords, 1Password, or Bitwarden) during login.
                </p>
              </div>

              <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500 font-mono">
                  {isMfaEnabled ? "Algorithm: SHA1 • Period: 30s" : "Status: Not configured"}
                </span>
                {isMfaEnabled ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDisableMfaError("");
                      setDisableMfaPassword("");
                      setIsDisableMfaModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-700/50 border border-zinc-700 text-zinc-300 transition-colors cursor-pointer"
                  >
                    Disable 2FA
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenMfaModal}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/30 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Enable 2FA</span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. Device Login Policy Card */}
            <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-zinc-200 text-sm font-bold">
                    <Laptop className="w-4 h-4 text-violet-400" />
                    <span>Device Sign-In Policy</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-violet-500/10 text-violet-300 border border-violet-500/30">
                    {devicePolicy === "TWO_DEVICES" ? "MAX 2 DEVICES" : "SINGLE DEVICE"}
                  </span>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">
                  Control how many simultaneous devices you can remain signed into.
                </p>

                <div className="space-y-2 pt-1">
                  {/* Option 1: Single Device */}
                  <label
                    onClick={() => handleUpdateDevicePolicy("SINGLE_DEVICE")}
                    className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      devicePolicy === "SINGLE_DEVICE"
                        ? "bg-violet-950/30 border-violet-700/60 text-zinc-100"
                        : "bg-zinc-950/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="devicePolicy"
                      checked={devicePolicy === "SINGLE_DEVICE"}
                      onChange={() => handleUpdateDevicePolicy("SINGLE_DEVICE")}
                      className="mt-0.5 text-violet-600 focus:ring-violet-500"
                    />
                    <div className="text-xs">
                      <span className="font-semibold block text-zinc-200">
                        Single Device (Recommended)
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Signing in from a new browser or device immediately logs out previous sessions.
                      </span>
                    </div>
                  </label>

                  {/* Option 2: Up to Two Devices */}
                  <label
                    onClick={() => handleUpdateDevicePolicy("TWO_DEVICES")}
                    className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      devicePolicy === "TWO_DEVICES"
                        ? "bg-violet-950/30 border-violet-700/60 text-zinc-100"
                        : "bg-zinc-950/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="devicePolicy"
                      checked={devicePolicy === "TWO_DEVICES"}
                      onChange={() => handleUpdateDevicePolicy("TWO_DEVICES")}
                      className="mt-0.5 text-violet-600 focus:ring-violet-500"
                    />
                    <div className="text-xs">
                      <span className="font-semibold block text-zinc-200">
                        Up to Two Devices
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Stay signed in on 2 devices simultaneously (e.g. desktop + mobile). A 3rd sign-in logs out the oldest device.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {isUpdatingPolicy && (
                <div className="text-[11px] text-violet-400 flex items-center gap-1.5 animate-pulse">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Updating policy...</span>
                </div>
              )}
            </div>

            {/* 3. Active Devices & Sessions Card */}
            <div className="lg:col-span-2 p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-800">
                <div className="flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-violet-400" />
                  <h4 className="text-sm font-bold text-zinc-100">
                    Active Devices &amp; Sessions ({sessions.length})
                  </h4>
                </div>

                {sessions.filter((s) => !s.isCurrent).length > 0 && (
                  <button
                    type="button"
                    onClick={handleRevokeAllOtherSessions}
                    disabled={isRevokingAllOther}
                    className="self-start sm:self-auto px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-rose-950/60 hover:text-rose-300 hover:border-rose-700/50 border border-zinc-700 text-zinc-300 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isRevokingAllOther ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LogOut className="w-3.5 h-3.5" />
                    )}
                    <span>Sign Out All Other Devices</span>
                  </button>
                )}
              </div>

              {sessions.length === 0 ? (
                <p className="text-xs text-zinc-500 italic py-2">
                  No active session history found.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {sessions.map((sess) => {
                    const isMobile = sess.deviceCategory?.toLowerCase() === "mobile";
                    const isTablet = sess.deviceCategory?.toLowerCase() === "tablet";
                    const DeviceIcon = isMobile ? Smartphone : isTablet ? Smartphone : Monitor;

                    return (
                      <div
                        key={sess.id}
                        className={`p-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                          sess.isCurrent
                            ? "bg-violet-950/20 border-violet-700/40"
                            : "bg-zinc-950/60 border-zinc-800/80"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`p-2.5 rounded-xl ${sess.isCurrent ? "bg-violet-600/20 text-violet-400" : "bg-zinc-800/80 text-zinc-400"}`}>
                            <DeviceIcon className="w-4 h-4" />
                          </div>

                          <div className="min-w-0 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-zinc-100 truncate">
                                {sess.browserFamily} on {sess.osFamily}
                              </span>
                              {sess.isCurrent && (
                                <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                  THIS DEVICE
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-zinc-400 mt-0.5 truncate">
                              <span className="flex items-center gap-1">
                                <Globe className="w-3 h-3 text-zinc-500" />
                                <span>{sess.countryName || "Unknown Location"}</span>
                              </span>
                              <span>•</span>
                              <span>
                                {new Date(sess.lastSeenAt).toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                          </div>
                        </div>

                        {!sess.isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleRevokeSession(sess.id)}
                            disabled={isRevokingSession === sess.id}
                            className="px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-400 hover:text-rose-300 hover:bg-rose-950/40 border border-transparent hover:border-rose-800/50 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                            title="Sign out this device"
                          >
                            {isRevokingSession === sess.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              "Sign Out"
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Change Password Form Card */}
            <div className="lg:col-span-2 p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-4">
              <div className="flex items-center gap-2 text-zinc-200 text-sm font-bold pb-2 border-b border-zinc-800">
                <Key className="w-4 h-4 text-violet-400" />
                <span>Change Account Password</span>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    required
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    New Password (min 6 characters)
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    required
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    required
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                  />
                </div>

                {passwordStatus.message && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                      passwordStatus.type === "success"
                        ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                        : "bg-rose-500/10 border border-rose-500/30 text-rose-300"
                    }`}
                  >
                    {passwordStatus.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    )}
                    <span>{passwordStatus.message}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isChangingPassword}
                  className="px-4 py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl shadow-lg shadow-violet-600/20 transition-all flex items-center gap-2 cursor-pointer"
                >
                  {isChangingPassword ? (
                    <span>Updating...</span>
                  ) : (
                    <>
                      <Key className="w-3.5 h-3.5" />
                      <span>Update Password</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Subscribe & Payment Choice Modal */}
        {selectedOfferForPurchase && (
          <Modal
            isOpen={Boolean(selectedOfferForPurchase)}
            onClose={() => setSelectedOfferForPurchase(null)}
            title={`Subscribe to ${selectedOfferForPurchase.name}`}
            maxWidth="max-w-md"
          >
            <div className="p-6 space-y-5">
              {/* Offer details snapshot */}
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">
                    {selectedOfferForPurchase.name}
                  </span>
                  <span className="text-sm font-bold text-emerald-400 font-mono">
                    ${(selectedOfferForPurchase.priceMinor / 100).toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 font-mono">
                  <div>
                    <span className="text-zinc-500 block text-[10px] uppercase">Duration</span>
                    <span>{selectedOfferForPurchase.durationDays} Days</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[10px] uppercase">Course Slots</span>
                    <span>{selectedOfferForPurchase.baseAllowance + selectedOfferForPurchase.bonusAllowance} Courses</span>
                  </div>
                </div>
              </div>

              {/* Option A: Pay with Wallet */}
              {(() => {
                const offerPriceMinor = selectedOfferForPurchase.priceMinor;
                const walletBal = walletData?.walletBalanceMinor ?? 0;
                const canAfford = walletBal >= offerPriceMinor;
                const diffDollars = ((offerPriceMinor - walletBal) / 100).toFixed(2);

                return (
                  <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-200">
                        <Wallet className="w-4 h-4 text-emerald-400" />
                        <span>Option A: Edclipse Wallet</span>
                      </div>
                      <span className="text-xs font-mono font-semibold text-emerald-400">
                        {walletData?.walletBalanceFormatted || "$0.00"}
                      </span>
                    </div>

                    {canAfford ? (
                      <button
                        onClick={async () => {
                          await handlePurchaseOfferWithWallet(selectedOfferForPurchase.id, selectedOfferForPurchase.name);
                          setSelectedOfferForPurchase(null);
                        }}
                        disabled={Boolean(isPurchasingOfferWithWallet)}
                        className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-emerald-600/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {isPurchasingOfferWithWallet ? (
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Confirm &amp; Pay ${(offerPriceMinor / 100).toFixed(2)} from Wallet</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <div className="space-y-1.5">
                        <button
                          disabled
                          className="w-full py-2.5 px-3 bg-zinc-800/60 text-zinc-500 border border-zinc-800 rounded-xl text-xs font-semibold cursor-not-allowed flex items-center justify-center gap-1.5"
                        >
                          <Wallet className="w-3.5 h-3.5 text-zinc-600" />
                          <span>Need ${diffDollars} More Balance</span>
                        </button>
                        <p className="text-[10px] text-zinc-500 text-center">
                          Wallet balance: {walletData?.walletBalanceFormatted || "$0.00"}. Use Quick Purchase below.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Divider */}
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-zinc-800" />
                <span className="flex-shrink mx-3 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                  OR
                </span>
                <div className="flex-grow border-t border-zinc-800" />
              </div>

              {/* Option B: Quick Purchase / Discord External Payment */}
              <div className="p-4 rounded-xl bg-violet-950/20 border border-violet-800/40 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-violet-300">
                  <CreditCard className="w-4 h-4 text-violet-400" />
                  <span>Option B: Quick Purchase (Discord / External)</span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Pay externally via PayPal, Crypto, Card, or Bank Transfer. An instant Order ID will be generated for you to submit to our Discord support desk.
                </p>

                <button
                  onClick={() => handleQuickPurchase(selectedOfferForPurchase.id)}
                  disabled={isQuickPurchasing}
                  className="w-full py-2.5 px-3 bg-violet-600 hover:bg-violet-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-violet-600/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isQuickPurchasing ? (
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Request Quick Purchase Order</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Quick Purchase Order Confirmation Modal */}
        {orderConfirmation && (
          <Modal
            isOpen={Boolean(orderConfirmation)}
            onClose={() => setOrderConfirmation(null)}
            title="Order Created • Awaiting Payment"
            maxWidth="max-w-lg"
          >
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                  <Clock className="w-3.5 h-3.5" />
                  <span>AWAITING PAYMENT</span>
                </span>
                <span className="text-lg font-mono font-extrabold text-emerald-400">
                  {orderConfirmation.order?.amountFormatted || "$5.99"}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-2">
                <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                  Your Unique Order ID
                </span>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-xl sm:text-2xl font-mono font-black text-amber-400 tracking-wider">
                    {orderConfirmation.order?.orderNumber}
                  </span>
                  <button
                    onClick={() => handleCopyOrderId(orderConfirmation.order?.orderNumber)}
                    className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors cursor-pointer"
                    title="Copy Order ID"
                  >
                    {copiedOrderId ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  Plan: <strong>{orderConfirmation.order?.offerName}</strong> • {orderConfirmation.order?.durationDays} Days • {orderConfirmation.order?.allowance} Course Slots
                </p>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-2.5 text-xs">
                <h4 className="font-semibold text-zinc-200 flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4 text-indigo-400" />
                  <span>Payment Instructions:</span>
                </h4>
                <ol className="list-decimal list-inside space-y-1.5 text-zinc-400 text-[11px] leading-relaxed">
                  <li>Copy your Order ID: <strong className="font-mono text-amber-300">{orderConfirmation.order?.orderNumber}</strong></li>
                  <li>Join the Edclipse Discord server via the button below.</li>
                  <li>Open a payment support ticket and send your Order ID.</li>
                  <li>Complete payment using PayPal, Crypto, Card, or Bank Transfer.</li>
                  <li>An Administrator will verify your payment and activate your membership immediately.</li>
                </ol>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                <a
                  href={orderConfirmation.discordSupportUrl || siteSettings?.discordSupportUrl || "https://discord.gg/edclipse"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:flex-1 py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Open Edclipse Discord Support</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <button
                  onClick={() => setOrderConfirmation(null)}
                  className="w-full sm:w-auto py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Order / Receipt Detail Modal */}
        {selectedReceiptOrder && (
          <Modal
            isOpen={Boolean(selectedReceiptOrder)}
            onClose={() => setSelectedReceiptOrder(null)}
            title={selectedReceiptOrder.order?.isVerifiedReceipt ? "Payment Receipt" : "Payment Request"}
            maxWidth="max-w-2xl"
          >
            <div className="p-6 space-y-6">
              {/* Header Document Badge */}
              <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
                <div>
                  <span className="text-xs font-mono uppercase tracking-wider text-zinc-500 block">
                    Edclipse LMS Billing
                  </span>
                  <h3 className="text-xl font-black text-zinc-100">
                    {selectedReceiptOrder.order?.documentTitle || "ORDER CONFIRMATION"}
                  </h3>
                </div>

                <div>
                  {selectedReceiptOrder.order?.isVerifiedReceipt ? (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>VERIFIED / PAID</span>
                    </span>
                  ) : selectedReceiptOrder.order?.status === "REJECTED" ? (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-500/10 text-rose-400 border border-rose-500/30 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4" />
                      <span>REJECTED</span>
                    </span>
                  ) : (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center gap-1.5">
                      <Clock className="w-4 h-4" />
                      <span>PAYMENT REQUEST</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Document Notice */}
              {!selectedReceiptOrder.order?.isVerifiedReceipt && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p>
                    <strong>Notice:</strong> This is a payment request document, not a verified receipt of payment. Your subscription benefits and course allowances will be activated once verified by an administrator.
                  </p>
                </div>
              )}

              {selectedReceiptOrder.order?.status === "REJECTED" && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <strong>Rejection Reason:</strong>
                    <p className="mt-0.5">{selectedReceiptOrder.order?.rejectionReason || "Payment could not be verified."}</p>
                  </div>
                </div>
              )}

              {/* Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-zinc-950 border border-zinc-800 font-mono text-xs">
                <div>
                  <span className="text-zinc-500 text-[10px] uppercase block">Order #</span>
                  <span className="text-zinc-200 font-bold">{selectedReceiptOrder.order?.orderNumber}</span>
                </div>
                <div>
                  <span className="text-zinc-500 text-[10px] uppercase block">Date</span>
                  <span className="text-zinc-300">
                    {selectedReceiptOrder.order?.createdAt ? new Date(selectedReceiptOrder.order.createdAt).toLocaleDateString() : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-500 text-[10px] uppercase block">Method</span>
                  <span className="text-zinc-300">{selectedReceiptOrder.order?.paymentMethod || "EXTERNAL"}</span>
                </div>
                <div>
                  <span className="text-zinc-500 text-[10px] uppercase block">Status</span>
                  <span className="text-zinc-300">{selectedReceiptOrder.order?.status}</span>
                </div>
              </div>

              {/* Student Info */}
              <div className="text-xs text-zinc-400 space-y-1">
                <div>Student: <strong className="text-zinc-200">{selectedReceiptOrder.order?.studentName}</strong></div>
                <div>Email: <strong className="text-zinc-200 font-mono">{selectedReceiptOrder.order?.studentEmail}</strong></div>
              </div>

              {/* Line Items Table */}
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-950 text-zinc-400 font-mono text-[10px] uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Item / Description</th>
                      <th className="py-2.5 px-3">Duration</th>
                      <th className="py-2.5 px-3">Allowance</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    <tr>
                      <td className="py-3 px-3 text-zinc-200 font-medium">
                        {selectedReceiptOrder.order?.planName}
                      </td>
                      <td className="py-3 px-3 text-zinc-400 font-mono">
                        {selectedReceiptOrder.order?.durationDays ? `${selectedReceiptOrder.order.durationDays} Days` : "—"}
                      </td>
                      <td className="py-3 px-3 text-zinc-400 font-mono">
                        {selectedReceiptOrder.order?.courseAllowance ? `${selectedReceiptOrder.order.courseAllowance} Courses` : "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-400">
                        {selectedReceiptOrder.order?.amountFormatted}
                      </td>
                    </tr>
                  </tbody>
                  <tfoot className="border-t border-zinc-800 bg-zinc-950/60 font-semibold">
                    <tr>
                      <td colSpan={3} className="py-3 px-3 text-zinc-300 text-right">Total:</td>
                      <td className="py-3 px-3 text-right font-mono text-sm text-emerald-400 font-extrabold">
                        {selectedReceiptOrder.order?.amountFormatted}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* If Awaiting Payment, show instructions & Discord CTA */}
              {!selectedReceiptOrder.order?.isVerifiedReceipt && selectedReceiptOrder.order?.status !== "REJECTED" && (
                <div className="p-4 rounded-xl bg-indigo-950/20 border border-indigo-800/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-300">Need help completing this payment?</span>
                    <a
                      href={selectedReceiptOrder.discordSupportUrl || siteSettings?.discordSupportUrl || "https://discord.gg/edclipse"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <span>Discord Support</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Provide Order ID <strong className="font-mono text-amber-300">{selectedReceiptOrder.order?.orderNumber}</strong> in your ticket.
                  </p>
                </div>
              )}

              {/* Modal Actions */}
              <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Save PDF</span>
                </button>

                <button
                  onClick={() => setSelectedReceiptOrder(null)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </Modal>
        )}

        {/* Student 2FA Setup Modal */}
        {isMfaModalOpen && (
          <Modal
            isOpen={isMfaModalOpen}
            onClose={() => setIsMfaModalOpen(false)}
            title="Setup Two-Factor Authentication (TOTP)"
            maxWidth="max-w-md"
          >
            <div className="p-6 space-y-5">
              <div className="space-y-1">
                <p className="text-xs text-zinc-300">
                  Scan this QR code with your authenticator app (Google Authenticator, Apple Passwords, 1Password, Bitwarden, etc.):
                </p>
              </div>

              {mfaSetupData?.qrDataUrl ? (
                <div className="flex flex-col items-center justify-center p-4 bg-zinc-950 rounded-2xl border border-zinc-800">
                  <div className="p-3 bg-white rounded-xl shadow-md">
                    <img
                      src={mfaSetupData.qrDataUrl}
                      alt="Two-Factor Authentication QR Code"
                      className="w-44 h-44 object-contain"
                    />
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono mt-2">
                    ISO/IEC 18004 Compliant TOTP Matrix
                  </span>
                </div>
              ) : (
                <div className="h-48 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-zinc-500 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mr-2" />
                  Generating secure secret...
                </div>
              )}

              {/* Manual Secret String */}
              {mfaSetupData?.secret && (
                <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 text-center space-y-1.5">
                  <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">
                    Can't scan? Enter this key manually:
                  </span>
                  <div className="flex items-center justify-center gap-2">
                    <code className="text-xs font-mono font-bold text-amber-300 tracking-wider">
                      {mfaSetupData.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(mfaSetupData.secret);
                        setCopiedMfaSecret(true);
                        setTimeout(() => setCopiedMfaSecret(false), 2000);
                      }}
                      className="p-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded transition-colors cursor-pointer"
                      title="Copy Key"
                    >
                      {copiedMfaSecret ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Code Verification Form */}
              <form onSubmit={handleEnableMfa} className="space-y-4 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Enter the 6-digit code from your app:
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    required
                    className="w-full text-center tracking-[0.3em] font-mono font-extrabold text-xl py-2.5 bg-zinc-950 border border-zinc-800 focus:border-violet-500 rounded-xl text-zinc-100 placeholder:text-zinc-700 transition-colors"
                  />
                </div>

                {mfaError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{mfaError}</span>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={isEnablingMfa || mfaCode.length !== 6}
                    className="flex-1 py-2.5 px-4 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-violet-900/30 transition-all cursor-pointer"
                  >
                    {isEnablingMfa ? "Verifying..." : "Verify & Enable 2FA"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsMfaModalOpen(false)}
                    className="py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </Modal>
        )}

        {/* Disable 2FA Password Confirmation Modal */}
        {isDisableMfaModalOpen && (
          <Modal
            isOpen={isDisableMfaModalOpen}
            onClose={() => setIsDisableMfaModalOpen(false)}
            title="Disable Two-Factor Authentication"
            maxWidth="max-w-md"
          >
            <div className="p-6 space-y-4">
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p>
                  Disabling two-factor authentication will remove the extra security check required during login.
                </p>
              </div>

              <form onSubmit={handleDisableMfa} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Enter your account password to confirm:
                  </label>
                  <input
                    type="password"
                    value={disableMfaPassword}
                    onChange={(e) => setDisableMfaPassword(e.target.value)}
                    placeholder="Enter password"
                    required
                    className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 transition-colors"
                  />
                </div>

                {disableMfaError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{disableMfaError}</span>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={isDisablingMfa || !disableMfaPassword}
                    className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-950/40 transition-all cursor-pointer"
                  >
                    {isDisablingMfa ? "Disabling..." : "Confirm & Disable 2FA"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsDisableMfaModalOpen(false)}
                    className="py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </Modal>
        )}
      </main>
    </div>
  );
}
