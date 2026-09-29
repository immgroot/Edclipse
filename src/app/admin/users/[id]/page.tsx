"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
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
  ArrowLeft,
  RefreshCw,
  Plus,
  Trash2,
  ExternalLink,
  ShieldAlert,
  Sparkles,
  CreditCard,
  AlertTriangle,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Zap,
  Globe,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatCountryName } from "@/lib/geoip-format";

interface EnrollmentItem {
  id: string;
  courseId: string;
  enrollmentType: string;
  grantedAt: string;
  expiresAt: string | null;
  isUnlimited: boolean;
  status: string;
  consumesFreeSlot: boolean;
  notes?: string | null;
  progressPercentage?: number;
  completedLectures?: number;
  totalLectures?: number;
  authoritativeAccessStatus?: string;
  course: {
    id: string;
    title: string;
    slug: string;
    thumbnailUrl?: string;
    priceMinor: number;
  };
}

interface UserDetail {
  id: string;
  email: string;
  name: string;
  role: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
  sessionVersion: number;
  membershipType: string;
  membershipStartedAt: string | null;
  membershipExpiresAt: string | null;
  freeCourseAllowance: number;
  isUnlimitedFreeCourses: boolean;
  freeCoursesUsed: number;
  freeCoursesRemaining: number;
  pricingRegion?: string;
  detectedRegistrationCountry?: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  suspensionReason?: string | null;
  suspendedAt?: string | null;
  emailVerifiedAt?: string | null;
  membership: {
    isActive: boolean;
    isUnlimited: boolean;
    daysRemaining: number;
    planName?: string;
    isFreeTier?: boolean;
  };
  accessTier?: "FREE_TIER" | "PAID_MEMBERSHIP" | "UNLIMITED";
  hasActiveMembership?: boolean;
  planName?: string;
  trial?: {
    status: "AVAILABLE" | "ACTIVE" | "EXPIRED";
    used: boolean;
    allowanceUsed: number;
    allowanceTotal: number;
    allowanceFormatted: string;
    courseId?: string | null;
    courseTitle?: string;
    courseSlug?: string | null;
    startedAt?: string | null;
    expiresAt?: string | null;
    isTrialActive: boolean;
    isTrialExpired: boolean;
    timeRemainingFormatted?: string | null;
  };
  referralCode?: string | null;
  referredByCode?: string | null;
  loyaltyPoints?: number;
  activeSubscription?: {
    id: string;
    offerName: string;
    durationDays: number;
    totalAllowance: number;
    startedAt: string;
    expiresAt: string;
  } | null;
  subscriptionPeriods?: Array<{
    id: string;
    offerNameSnapshot: string;
    durationDaysSnapshot: number;
    totalAllowanceSnapshot: number;
    status: string;
    startedAt: string;
    expiresAt: string;
  }>;
  loyaltyTransactions?: Array<{
    id: string;
    pointsDelta: number;
    type: string;
    source: string;
    description?: string | null;
    createdAt: string;
  }>;
  enrollments: EnrollmentItem[];
  payments: any[];
  walletBalanceMinor?: number;
  walletTransactions?: Array<{
    id: string;
    amountMinor: number;
    currency: string;
    type: string;
    status: string;
    source: string;
    description?: string | null;
    referenceId?: string | null;
    createdAt: string;
  }>;
  accountActions?: Array<{
    id: string;
    action: string;
    reason?: string | null;
    createdAt: string;
    performedByAdminId?: string | null;
  }>;
  _count: {
    progress: number;
    notes: number;
    bookmarks: number;
  };
  createdAt: string;
  lastLoginAt: string | null;
}

interface CourseOption {
  id: string;
  title: string;
  slug: string;
  priceMinor: number;
}

export default function AdminUserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const userId = params?.id as string;

  const [user, setUser] = useState<UserDetail | null>(null);
  const [coursesList, setCoursesList] = useState<CourseOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Grant course access modal state
  const [isGrantModalOpen, setIsGrantModalOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [grantDurationDays, setGrantDurationDays] = useState(90);
  const [grantIsUnlimited, setGrantIsUnlimited] = useState(false);
  const [grantConsumesFreeSlot, setGrantConsumesFreeSlot] = useState(false);
  const [grantNotes, setGrantNotes] = useState("");
  const [isGranting, setIsGranting] = useState(false);

  // Reject modal state
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectionReasonInput, setRejectionReasonInput] = useState("");
  const [isSubmittingReject, setIsSubmittingReject] = useState(false);

  // Suspend modal state
  const [isSuspendModalOpen, setIsSuspendModalOpen] = useState(false);
  const [suspensionReasonInput, setSuspensionReasonInput] = useState("");
  const [isSubmittingSuspend, setIsSubmittingSuspend] = useState(false);

  // Permanent Delete modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState("");
  const [isSubmittingDelete, setIsSubmittingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Reset password state
  const [newPassword, setNewPassword] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Free allowance state
  const [allowanceInput, setAllowanceInput] = useState(5);
  const [isUpdatingAllowance, setIsUpdatingAllowance] = useState(false);

  // Custom expiry date state
  const [customExpiryDate, setCustomExpiryDate] = useState("");

  // Pricing Region state (strictly PK, IN, GLOBAL)
  const [selectedPricingRegion, setSelectedPricingRegion] = useState("GLOBAL");
  const [regionChangeReason, setRegionChangeReason] = useState("");
  const [regionSupportTicketRef, setRegionSupportTicketRef] = useState("");
  const [isUpdatingRegion, setIsUpdatingRegion] = useState(false);

  // Adjust loyalty points state
  const [isAdjustPointsModalOpen, setIsAdjustPointsModalOpen] = useState(false);
  const [adjustPointsDelta, setAdjustPointsDelta] = useState(50);
  const [adjustPointsReason, setAdjustPointsReason] = useState("");
  const [isSubmittingAdjustPoints, setIsSubmittingAdjustPoints] = useState(false);

  // Student Wallet state
  const [isAddFundsModalOpen, setIsAddFundsModalOpen] = useState(false);
  const [addFundsAmount, setAddFundsAmount] = useState("50.00");
  const [addFundsReason, setAddFundsReason] = useState("");
  const [addFundsRef, setAddFundsRef] = useState("");
  const [isSubmittingAddFunds, setIsSubmittingAddFunds] = useState(false);

  const [isDebitFundsModalOpen, setIsDebitFundsModalOpen] = useState(false);
  const [debitFundsAmount, setDebitFundsAmount] = useState("10.00");
  const [debitFundsReason, setDebitFundsReason] = useState("");
  const [isSubmittingDebitFunds, setIsSubmittingDebitFunds] = useState(false);
  const [walletError, setWalletError] = useState("");

  const loadUserData = async () => {
    try {
      setIsLoading(true);
      const [userRes, coursesRes] = await Promise.all([
        fetch(`/api/admin/users/${userId}`, { cache: "no-store" }),
        fetch("/api/admin/courses", { cache: "no-store" }),
      ]);

      if (userRes.ok) {
        const userData = await userRes.json();
        setUser(userData.user);
        setAllowanceInput(userData.user.freeCourseAllowance || 5);
        setSelectedPricingRegion(userData.user.pricingRegion || "GLOBAL");
      } else {
        router.push("/admin/users");
        return;
      }

      if (coursesRes.ok) {
        const cData = await coursesRes.json();
        setCoursesList(cData.courses || []);
        if (cData.courses?.length > 0) {
          setSelectedCourseId(cData.courses[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to load user:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (userId) {
      loadUserData();
    }
  }, [userId]);

  const showNotification = (type: "success" | "error", text: string) => {
    setActionMessage({ type, text });
    setTimeout(() => setActionMessage(null), 4000);
  };

  const handleUpdatePricingRegion = async () => {
    if (!regionChangeReason.trim()) {
      showNotification("error", "A reason is required to update the user's pricing region.");
      return;
    }
    try {
      setIsUpdatingRegion(true);
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pricingRegion: selectedPricingRegion,
          reason: regionChangeReason.trim(),
          supportTicketRef: regionSupportTicketRef.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showNotification("success", `Pricing region successfully updated to ${selectedPricingRegion}.`);
        setRegionChangeReason("");
        setRegionSupportTicketRef("");
        loadUserData();
      } else {
        showNotification("error", data.error || "Failed to update pricing region.");
      }
    } catch {
      showNotification("error", "Network error updating pricing region.");
    } finally {
      setIsUpdatingRegion(false);
    }
  };

  // Status Change (Approve, Suspend, Reactivate, Reject)
  const handleStatusChange = async (newStatus: string, reason?: string) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus, reason }),
      });
      if (res.ok) {
        showNotification("success", `Account status changed to ${newStatus}`);
        loadUserData();
      } else {
        showNotification("error", "Failed to update account status.");
      }
    } catch {
      showNotification("error", "Network error updating status.");
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectionReasonInput.trim()) {
      showNotification("error", "Please provide a rejection reason.");
      return;
    }
    setIsSubmittingReject(true);
    try {
      await handleStatusChange("REJECTED", rejectionReasonInput.trim());
      setIsRejectModalOpen(false);
      setRejectionReasonInput("");
    } finally {
      setIsSubmittingReject(false);
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspensionReasonInput.trim()) {
      showNotification("error", "Please provide a suspension reason.");
      return;
    }
    setIsSubmittingSuspend(true);
    try {
      await handleStatusChange("SUSPENDED", suspensionReasonInput.trim());
      setIsSuspendModalOpen(false);
      setSuspensionReasonInput("");
    } finally {
      setIsSubmittingSuspend(false);
    }
  };

  // Permanent Delete Handler
  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteConfirmationInput !== "DELETE" || isSubmittingDelete) return;

    setIsSubmittingDelete(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        setIsDeleteModalOpen(false);
        router.push("/admin/users?deleted=true");
      } else {
        setDeleteError(data.error || "Failed to delete account.");
      }
    } catch {
      setDeleteError("Network error occurred while attempting deletion.");
    } finally {
      setIsSubmittingDelete(false);
    }
  };

  // Force Logout
  const handleForceLogout = async () => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceLogout: true }),
      });
      if (res.ok) {
        showNotification("success", "Active session invalidated (User logged out everywhere).");
        loadUserData();
      } else {
        showNotification("error", "Failed to force logout.");
      }
    } catch {
      showNotification("error", "Network error during force logout.");
    }
  };

  // Membership Actions
  const handleMembershipAction = async (action: string, payload: any = {}) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}/membership`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (res.ok) {
        showNotification("success", "Membership updated successfully.");
        loadUserData();
      } else {
        showNotification("error", data.error || "Failed to update membership.");
      }
    } catch {
      showNotification("error", "Network error during membership update.");
    }
  };

  // Update Free Allowance
  const handleUpdateAllowance = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdatingAllowance(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeCourseAllowance: Number(allowanceInput) }),
      });
      if (res.ok) {
        showNotification("success", "Free course allowance updated.");
        loadUserData();
      } else {
        showNotification("error", "Failed to update allowance.");
      }
    } catch {
      showNotification("error", "Network error updating allowance.");
    } finally {
      setIsUpdatingAllowance(false);
    }
  };

  // Reset Password
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      showNotification("error", "Password must be at least 6 characters.");
      return;
    }
    setIsResettingPassword(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword }),
      });
      if (res.ok) {
        showNotification("success", "User password reset successfully.");
        setNewPassword("");
      } else {
        showNotification("error", "Failed to reset password.");
      }
    } catch {
      showNotification("error", "Network error resetting password.");
    } finally {
      setIsResettingPassword(false);
    }
  };

  // Grant Course Access
  const handleGrantCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || isGranting) return;
    setIsGranting(true);

    try {
      const res = await fetch(`/api/admin/users/${userId}/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: selectedCourseId,
          grantType: "ADMIN_COMPLIMENTARY",
          durationDays: Number(grantDurationDays),
          isUnlimited: grantIsUnlimited,
          consumesFreeSlot: grantConsumesFreeSlot,
          notes: grantNotes.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to grant course access.");
      } else {
        showNotification("success", "Course access granted successfully.");
        setIsGrantModalOpen(false);
        setGrantNotes("");
        loadUserData();
      }
    } catch {
      showNotification("error", "Network error granting course access.");
    } finally {
      setIsGranting(false);
    }
  };

  // Revoke Course Access
  const handleRevokeCourse = async (courseId: string) => {
    if (!confirm("Are you sure you want to revoke this student's access to this course?")) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/users/${userId}/courses?courseId=${courseId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showNotification("success", "Course access revoked.");
        loadUserData();
      } else {
        showNotification("error", "Failed to revoke course access.");
      }
    } catch {
      showNotification("error", "Network error revoking course access.");
    }
  };

  // Adjust Loyalty Points
  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSubmittingAdjustPoints) return;
    setIsSubmittingAdjustPoints(true);
    try {
      const res = await fetch("/api/admin/loyalty/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          pointsDelta: Number(adjustPointsDelta),
          reason: adjustPointsReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showNotification(
          "success",
          `Adjusted loyalty points by ${Number(adjustPointsDelta) > 0 ? "+" : ""}${adjustPointsDelta}.`
        );
        setIsAdjustPointsModalOpen(false);
        setAdjustPointsReason("");
        loadUserData();
      } else {
        showNotification("error", data.error || "Failed to adjust points.");
      }
    } catch {
      showNotification("error", "Network error adjusting points.");
    } finally {
      setIsSubmittingAdjustPoints(false);
    }
  };

  // Add Funds to Student Wallet
  const handleAddFunds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAddFunds) return;

    const amountMinor = Math.round(parseFloat(addFundsAmount) * 100);
    if (isNaN(amountMinor) || amountMinor <= 0) {
      setWalletError("Please enter a valid positive dollar amount.");
      return;
    }

    if (!addFundsReason.trim()) {
      setWalletError("A reason or description is required.");
      return;
    }

    setIsSubmittingAddFunds(true);
    setWalletError("");

    try {
      const res = await fetch(`/api/admin/users/${userId}/wallet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREDIT",
          amountMinor,
          reason: addFundsReason.trim(),
          referenceId: addFundsRef.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setWalletError(data.error || "Failed to add funds.");
        setIsSubmittingAddFunds(false);
        return;
      }

      setIsAddFundsModalOpen(false);
      setAddFundsReason("");
      setAddFundsRef("");
      showNotification(
        "success",
        `Successfully credited $${(amountMinor / 100).toFixed(2)} to student wallet.`
      );
      loadUserData();
    } catch {
      setWalletError("Connection error while adding funds.");
    } finally {
      setIsSubmittingAddFunds(false);
    }
  };

  // Debit Funds from Student Wallet
  const handleDebitFunds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingDebitFunds) return;

    const amountMinor = Math.round(parseFloat(debitFundsAmount) * 100);
    if (isNaN(amountMinor) || amountMinor <= 0) {
      setWalletError("Please enter a valid positive dollar amount.");
      return;
    }

    if (!debitFundsReason.trim()) {
      setWalletError("A reason or description is required.");
      return;
    }

    setIsSubmittingDebitFunds(true);
    setWalletError("");

    try {
      const res = await fetch(`/api/admin/users/${userId}/wallet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEBIT",
          amountMinor,
          reason: debitFundsReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setWalletError(data.error || "Failed to debit funds.");
        setIsSubmittingDebitFunds(false);
        return;
      }

      setIsDebitFundsModalOpen(false);
      setDebitFundsReason("");
      showNotification(
        "success",
        `Successfully debited $${(amountMinor / 100).toFixed(2)} from student wallet.`
      );
      loadUserData();
    } catch {
      setWalletError("Connection error while debiting funds.");
    } finally {
      setIsSubmittingDebitFunds(false);
    }
  };

  if (isLoading || !user) {
    return (
      <div className="py-20 text-center text-zinc-500">
        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-400" />
        <span>Loading user account details...</span>
      </div>
    );
  }

  const isUnlimited =
    user.membershipType === "UNLIMITED" || Boolean(user.membership?.isUnlimited);
  const isMembershipActive =
    !isUnlimited &&
    (user.membership?.isActive ??
      (user.membershipExpiresAt ? new Date(user.membershipExpiresAt) > new Date() : false));
  const isMembershipExpired = !isUnlimited && !isMembershipActive;
  const daysRemaining = isUnlimited
    ? Infinity
    : (user.membership?.daysRemaining ??
      (user.membershipExpiresAt
        ? Math.max(
            0,
            Math.ceil(
              (new Date(user.membershipExpiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
            )
          )
        : 0));

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      {/* Back button & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div className="flex items-center gap-4">
          <Link
            href="/admin/users"
            className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
                {user.name}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  user.status === "ACTIVE"
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                    : user.status === "PENDING"
                    ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                    : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                }`}
              >
                {user.status}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/30">
                {user.role}
              </span>
            </div>
            <p className="text-xs text-zinc-400 font-mono mt-0.5">{user.email}</p>
          </div>
        </div>

        {/* Global Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {user.status === "PENDING" && (
            <>
              <button
                onClick={() => handleStatusChange("ACTIVE", "Application approved by administrator")}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve Account</span>
              </button>
              <button
                onClick={() => setIsRejectModalOpen(true)}
                className="px-3 py-2 bg-zinc-900 hover:bg-rose-950/60 text-zinc-300 hover:text-rose-300 border border-zinc-800 rounded-xl text-xs font-medium transition-colors cursor-pointer"
              >
                Reject Application
              </button>
            </>
          )}

          {user.status === "REJECTED" && (
            <button
              onClick={() => handleStatusChange("ACTIVE", "Account re-approved by administrator")}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Re-Approve Account</span>
            </button>
          )}

          {user.status === "ACTIVE" && (
            <button
              onClick={() => setIsSuspendModalOpen(true)}
              className="px-3 py-2 bg-zinc-900 hover:bg-rose-950/60 text-zinc-300 hover:text-rose-300 border border-zinc-800 rounded-xl text-xs font-medium transition-colors cursor-pointer"
            >
              Suspend Account
            </button>
          )}

          {user.status === "SUSPENDED" && (
            <button
              onClick={() => handleStatusChange("ACTIVE", "Account suspension lifted by administrator")}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Reactivate Account
            </button>
          )}

          <button
            onClick={handleForceLogout}
            className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Invalidate student's active login token immediately"
          >
            <LogOut className="w-3.5 h-3.5 text-amber-400" />
            <span>Force Logout (v{user.sessionVersion})</span>
          </button>
        </div>
      </div>

      {/* Account Status Detail Banners */}
      {user.status === "REJECTED" && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-rose-300 text-xs">
          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-rose-200">Account Application Rejected</p>
            <p className="text-zinc-300">
              Reason:{" "}
              <span className="font-semibold text-rose-300">
                {user.rejectionReason || "Application did not meet admission requirements"}
              </span>
            </p>
            {user.rejectedAt && (
              <p className="text-[11px] text-zinc-400 font-mono">
                Date: {new Date(user.rejectedAt).toLocaleString()}
              </p>
            )}
            <p className="text-[11px] text-zinc-400 pt-1">
              You can re-approve this account at any time by clicking the &quot;Re-Approve Account&quot; button above.
            </p>
          </div>
        </div>
      )}

      {user.status === "SUSPENDED" && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-amber-300 text-xs">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-200">Account Suspended</p>
            <p className="text-zinc-300">
              Reason:{" "}
              <span className="font-semibold text-amber-300">
                {user.suspensionReason || "Account temporarily suspended by administrator"}
              </span>
            </p>
            {user.suspendedAt && (
              <p className="text-[11px] text-zinc-400 font-mono">
                Date: {new Date(user.suspendedAt).toLocaleString()}
              </p>
            )}
            <p className="text-[11px] text-zinc-400 pt-1">
              All active sessions have been terminated. Click &quot;Reactivate Account&quot; to restore access.
            </p>
          </div>
        </div>
      )}

      {/* Action Notification Banner */}
      {actionMessage && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center gap-2 animate-slide-down ${
            actionMessage.type === "success"
              ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/10 border border-rose-500/30 text-rose-300"
          }`}
        >
          {actionMessage.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* Grid: Membership Manager & Allowance Manager */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 1. Membership Duration & Access Tier Manager */}
        {(() => {
          const isFreeTier = user.accessTier === "FREE_TIER" || (!isMembershipActive && !isUnlimited && !user.membershipExpiresAt);

          return (
            <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
                <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
                  <Clock className="w-4 h-4" />
                  <span>Platform Access &amp; Membership</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold font-mono ${
                    isUnlimited
                      ? "bg-violet-950/60 text-violet-400 border border-violet-800/40"
                      : isMembershipActive
                      ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/40"
                      : isFreeTier
                      ? "bg-zinc-800 text-zinc-300 border border-zinc-700"
                      : "bg-rose-950/60 text-rose-400 border border-rose-800/40"
                  }`}
                >
                  {isUnlimited
                    ? "UNLIMITED"
                    : isMembershipActive
                    ? `${daysRemaining} DAYS LEFT`
                    : isFreeTier
                    ? "FREE TIER"
                    : "EXPIRED"}
                </span>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-400">
                  <span>Account Status:</span>
                  <span className={`font-semibold uppercase ${
                    user.status === "ACTIVE" ? "text-emerald-400" : "text-amber-400"
                  }`}>
                    {user.status}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Access Tier:</span>
                  <span className="font-semibold text-zinc-200">
                    {isUnlimited ? "Unlimited Access" : isMembershipActive ? "Paid Membership" : "Free Tier"}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Membership:</span>
                  <span className="font-semibold text-zinc-200">
                    {isUnlimited ? "Unlimited" : isMembershipActive ? "Active" : "None"}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Active Plan:</span>
                  <span className="font-semibold text-violet-300">
                    {user.planName || user.activeSubscription?.offerName || (isFreeTier ? "None (Free Tier)" : isUnlimited ? "Unlimited Access" : "Standard Membership")}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Expiration Date:</span>
                  <span className="font-mono text-zinc-200">
                    {isUnlimited
                      ? "No expiry (Unlimited)"
                      : isMembershipActive && user.membershipExpiresAt
                      ? new Date(user.membershipExpiresAt).toLocaleDateString()
                      : isFreeTier
                      ? "Permanent Platform Access"
                      : user.membershipExpiresAt
                      ? new Date(user.membershipExpiresAt).toLocaleDateString()
                      : "Not set / Expired"}
                  </span>
                </div>
              </div>

              {/* Extend or Grant Buttons */}
              <div className="space-y-2 pt-2 border-t border-zinc-800/60">
                <span className="text-[11px] font-medium text-zinc-400 block">
                  {isFreeTier ? "Grant Paid Membership Duration:" : "Quick Extension:"}
                </span>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    onClick={() => handleMembershipAction("EXTEND", { days: 30 })}
                    className="py-1.5 px-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg font-medium transition-colors cursor-pointer"
                  >
                    +30 Days
                  </button>
                  <button
                    onClick={() => handleMembershipAction("EXTEND", { days: 45 })}
                    className="py-1.5 px-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg font-medium transition-colors cursor-pointer"
                  >
                    +45 Days
                  </button>
                  <button
                    onClick={() => handleMembershipAction("EXTEND", { days: 90 })}
                    className="py-1.5 px-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg font-medium transition-colors cursor-pointer"
                  >
                    +90 Days
                  </button>
                </div>
              </div>

              {/* Custom Date & Unlimited Controls */}
              <div className="space-y-3 pt-2 border-t border-zinc-800/60">
                <div className="flex gap-2 text-xs">
                  <input
                    type="date"
                    value={customExpiryDate}
                    onChange={(e) => setCustomExpiryDate(e.target.value)}
                    className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-2.5 py-1.5 text-zinc-200"
                  />
                  <button
                    onClick={() => {
                      if (customExpiryDate) {
                        handleMembershipAction("SET_DATE", {
                          customDate: customExpiryDate,
                        });
                      }
                    }}
                    disabled={!customExpiryDate}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold rounded-lg cursor-pointer transition-colors"
                  >
                    Set Date
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    onClick={() => handleMembershipAction("MAKE_UNLIMITED")}
                    className="flex-1 py-1.5 px-2 bg-violet-950/40 hover:bg-violet-900/60 text-violet-300 border border-violet-800/40 rounded-lg font-medium transition-colors cursor-pointer"
                  >
                    Make Unlimited Access
                  </button>
                  {isMembershipActive && (
                    <button
                      onClick={() => handleMembershipAction("EXPIRE_NOW")}
                      className="py-1.5 px-2 text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
                    >
                      Expire Now
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 2. One-Time 24-Hour Trial Card */}
        <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
            <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
              <Zap className="w-4 h-4" />
              <span>One-Time 24-Hour Free Trial</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-semibold font-mono ${
                user.trial?.status === "ACTIVE"
                  ? "bg-amber-950/60 text-amber-400 border border-amber-800/40 animate-pulse"
                  : user.trial?.status === "EXPIRED"
                  ? "bg-zinc-800 text-zinc-400 border border-zinc-700"
                  : "bg-emerald-950/60 text-emerald-400 border border-emerald-800/40"
              }`}
            >
              {user.trial?.status === "ACTIVE"
                ? "TRIAL ACTIVE"
                : user.trial?.status === "EXPIRED"
                ? "TRIAL EXPIRED"
                : "TRIAL AVAILABLE"}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-zinc-400">
              <span>Trial Status:</span>
              <span className={`font-semibold ${
                user.trial?.status === "ACTIVE"
                  ? "text-amber-400"
                  : user.trial?.status === "AVAILABLE"
                  ? "text-emerald-400"
                  : "text-zinc-400"
              }`}>
                {user.trial?.status || "AVAILABLE"}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Trial Allowance:</span>
              <span className="font-mono font-semibold text-zinc-200">
                {user.trial?.allowanceFormatted || (user.trial?.used ? "1 / 1 used" : "0 / 1 used")}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Trial Course:</span>
              <span className="font-semibold text-violet-300 truncate max-w-[220px]" title={user.trial?.courseTitle || "Not Selected"}>
                {user.trial?.courseTitle || (user.trial?.used ? "Course Selected" : "NOT SELECTED")}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Trial Start:</span>
              <span className="font-mono text-zinc-200">
                {user.trial?.startedAt
                  ? new Date(user.trial.startedAt).toLocaleString()
                  : "NOT STARTED"}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Trial Expiration:</span>
              <span className="font-mono text-zinc-200">
                {user.trial?.expiresAt
                  ? new Date(user.trial.expiresAt).toLocaleString()
                  : "STARTS AFTER COURSE SELECTION"}
              </span>
            </div>
            {user.trial?.isTrialActive && (
              <div className="flex justify-between text-zinc-400 pt-1 border-t border-zinc-800/40">
                <span className="text-amber-400 font-semibold">Time Remaining:</span>
                <span className="font-mono font-bold text-amber-300">
                  {user.trial?.timeRemainingFormatted || "Under 24h"}
                </span>
              </div>
            )}
            {user.trial?.isTrialExpired && (
              <div className="flex justify-between text-zinc-400 pt-1 border-t border-zinc-800/40">
                <span className="text-zinc-500 font-semibold">Expired:</span>
                <span className="font-mono text-zinc-400">
                  {user.trial?.expiresAt ? new Date(user.trial.expiresAt).toLocaleString() : "Yes"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Regional Pricing & Purchasing Policy */}
        <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-emerald-400" />
              <h3 className="font-semibold text-zinc-100 text-sm">Account Pricing Region</h3>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              (user.pricingRegion || "GLOBAL") === "PK"
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : (user.pricingRegion || "GLOBAL") === "IN"
                ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                : "bg-blue-500/10 text-blue-400 border-blue-500/30"
            }`}>
              {user.pricingRegion || "GLOBAL"}
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-zinc-400">
              <span>Active Pricing Region:</span>
              <span className="font-semibold text-zinc-200">
                {(user.pricingRegion || "GLOBAL") === "PK"
                  ? "Pakistan (PKR - Rs)"
                  : (user.pricingRegion || "GLOBAL") === "IN"
                  ? "India (INR - ₹)"
                  : "Global (USD - $)"}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Registered Country:</span>
              <span className="font-mono font-medium text-zinc-200">
                {user.detectedRegistrationCountry
                  ? formatCountryName(user.detectedRegistrationCountry)
                  : "Not Detected (UNKNOWN)"}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Account Registered:</span>
              <span className="font-mono text-zinc-300">
                {user.createdAt
                  ? new Date(user.createdAt).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "N/A"}
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Checkout Resolution Policy:</span>
              <span className="text-zinc-400">Authoritative Server-Enforced</span>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-zinc-800/60">
            <label className="text-[11px] font-semibold text-zinc-300 block uppercase tracking-wider">
              Change Pricing Region (Requires Reason & Audit Log)
            </label>
            
            <div className="space-y-2.5">
              <div>
                <span className="text-[10px] text-zinc-400 block mb-1">New Pricing Region</span>
                <select
                  value={selectedPricingRegion}
                  onChange={(e) => setSelectedPricingRegion(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:border-emerald-500"
                >
                  <option value="GLOBAL">Global (USD $)</option>
                  <option value="PK">Pakistan (PKR Rs)</option>
                  <option value="IN">India (INR ₹)</option>
                </select>
              </div>

              <div>
                <span className="text-[10px] text-zinc-400 block mb-1">Reason for Region Change *</span>
                <input
                  type="text"
                  required
                  value={regionChangeReason}
                  onChange={(e) => setRegionChangeReason(e.target.value)}
                  placeholder="e.g. Region correction verified through support"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500"
                />
              </div>

              <div>
                <span className="text-[10px] text-zinc-400 block mb-1">Support Ticket Reference (Optional)</span>
                <input
                  type="text"
                  value={regionSupportTicketRef}
                  onChange={(e) => setRegionSupportTicketRef(e.target.value)}
                  placeholder="e.g. #EDC-1234 or ticket ID"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-emerald-500"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-zinc-500 leading-tight">
                  New purchases use new region. Historical payments are unchanged.
                </span>
                <button
                  onClick={handleUpdatePricingRegion}
                  disabled={
                    isUpdatingRegion ||
                    selectedPricingRegion === (user.pricingRegion || "GLOBAL") ||
                    !regionChangeReason.trim()
                  }
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-medium text-xs rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  {isUpdatingRegion ? "Saving..." : "Save Region Change"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Free Course Allowance & Password */}
        <div className="space-y-6">
          {/* Free Course Allowance Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
              <div className="flex items-center gap-2 text-indigo-400 text-xs font-bold uppercase tracking-wider">
                <BookOpen className="w-4 h-4" />
                <span>Free Course Allowance</span>
              </div>
              <span className="font-mono text-xs text-zinc-300">
                {user.accessTier === "FREE_TIER" && !user.freeCourseAllowance
                  ? "0 / 0 (Free Tier • No active subscription)"
                  : `${user.freeCoursesUsed} / ${user.freeCourseAllowance} used`}
              </span>
            </div>

            <form onSubmit={handleUpdateAllowance} className="flex items-center gap-3">
              <div className="flex-1">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Allowance Quota (Default: 5)
                </label>
                <input
                  type="number"
                  value={allowanceInput}
                  onChange={(e) => setAllowanceInput(Number(e.target.value))}
                  min={0}
                  max={100}
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-xl px-3 py-2 text-xs text-zinc-100 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={isUpdatingAllowance}
                className="self-end px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isUpdatingAllowance ? "Saving..." : "Update Quota"}
              </button>
            </form>
          </div>

          {/* Reset Password Card */}
          <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-zinc-200 text-xs font-bold uppercase tracking-wider pb-3 border-b border-zinc-800/80">
              <Key className="w-4 h-4 text-amber-400" />
              <span>Reset User Password</span>
            </div>

            <form onSubmit={handleResetPassword} className="flex items-center gap-3">
              <div className="flex-1">
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password (min 6 chars)"
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600"
                />
              </div>
              <button
                type="submit"
                disabled={isResettingPassword || !newPassword}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 rounded-xl text-xs font-semibold cursor-pointer"
              >
                {isResettingPassword ? "Resetting..." : "Reset Password"}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Student Wallet & Balance Manager */}
      <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
                <span>Student Wallet &amp; Monetary Balance</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
                  ${(((user.walletBalanceMinor || 0)) / 100).toFixed(2)} USD
                </span>
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Stored balance available for the student to purchase individual courses or activate memberships.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setIsAddFundsModalOpen(true);
                setWalletError("");
              }}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Funds</span>
            </button>
            <button
              onClick={() => {
                setIsDebitFundsModalOpen(true);
                setWalletError("");
              }}
              className="px-3 py-2 bg-zinc-800 hover:bg-rose-950/60 text-zinc-300 hover:text-rose-300 border border-zinc-700/60 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Debit Funds</span>
            </button>
          </div>
        </div>

        {/* Recent Wallet Transactions */}
        <div className="space-y-2">
          <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
            Recent Wallet Ledger Entries
          </span>
          {(!user.walletTransactions || user.walletTransactions.length === 0) ? (
            <p className="text-xs text-zinc-500 italic py-2">
              No wallet transactions recorded yet. Use &quot;Add Funds&quot; or record a verified payment to credit this student.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-950 text-zinc-400 font-mono text-[10px] uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Amount</th>
                    <th className="py-2.5 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {user.walletTransactions.slice(0, 10).map((tx) => (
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
                        {tx.description || tx.source || "Wallet Adjustment"}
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

      {/* Referral & Loyalty Card */}
      <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
          <div>
            <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Referral &amp; Loyalty Ledger</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Student referral code attribution, earned loyalty points, and ledger adjustment.
            </p>
          </div>

          <button
            onClick={() => setIsAdjustPointsModalOpen(true)}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adjust Points</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="p-4 bg-zinc-950/60 border border-zinc-800/80 rounded-xl">
            <span className="text-[10px] text-zinc-500 uppercase block font-medium">Referral Code</span>
            <span className="text-sm font-bold font-mono text-zinc-200">
              {user.referralCode || "None"}
            </span>
          </div>

          <div className="p-4 bg-zinc-950/60 border border-zinc-800/80 rounded-xl">
            <span className="text-[10px] text-zinc-500 uppercase block font-medium">Referred By</span>
            <span className="text-sm font-semibold font-mono text-zinc-300">
              {user.referredByCode || "Direct Registration"}
            </span>
          </div>

          <div className="p-4 bg-zinc-950/60 border border-zinc-800/80 rounded-xl flex items-center justify-between">
            <div>
              <span className="text-[10px] text-zinc-500 uppercase block font-medium">Loyalty Balance</span>
              <span className="text-lg font-bold font-mono text-amber-400">
                {user.loyaltyPoints ?? 0} <span className="text-xs font-normal text-zinc-400">pts</span>
              </span>
            </div>
          </div>
        </div>

        {user.loyaltyTransactions && user.loyaltyTransactions.length > 0 && (
          <div className="pt-2 border-t border-zinc-800/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              Recent Points Transactions
            </h4>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {user.loyaltyTransactions.slice(0, 5).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between p-2.5 bg-zinc-950/40 border border-zinc-800/60 rounded-lg text-xs"
                >
                  <div className="space-y-0.5">
                    <span className="font-medium text-zinc-200 block">{tx.description || tx.type}</span>
                    <span className="text-[10px] text-zinc-500 font-mono">
                      {new Date(tx.createdAt).toLocaleString()} • {tx.source}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-bold text-xs px-2 py-0.5 rounded ${
                      tx.pointsDelta > 0
                        ? "text-emerald-400 bg-emerald-500/10 border border-emerald-500/20"
                        : "text-rose-400 bg-rose-500/10 border border-rose-500/20"
                    }`}
                  >
                    {tx.pointsDelta > 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Course Access / Enrollments Table */}
      <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
          <div>
            <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Enrolled Courses &amp; Access Grants ({user.enrollments?.length || 0})</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Individual course access permissions. Complimentary grants do not consume free quota.
            </p>
          </div>

          <button
            onClick={() => setIsGrantModalOpen(true)}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Grant Course Access</span>
          </button>
        </div>

        {user.enrollments?.length === 0 ? (
          <div className="py-10 text-center text-zinc-500 text-xs">
            User is not enrolled in any courses. Click &quot;Grant Course Access&quot; above to grant access.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950/60 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-3">Course</th>
                  <th className="py-3 px-3">Grant Type</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Progress</th>
                  <th className="py-3 px-3">Expires</th>
                  <th className="py-3 px-3">Consumes Free Slot</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {user.enrollments.map((enr) => (
                  <tr key={enr.id} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="py-3 px-3 font-medium text-zinc-200">
                      <div className="flex items-center gap-2">
                        <span>{enr.course.title}</span>
                        <Link
                          href={`/courses/${enr.course.slug}`}
                          target="_blank"
                          className="text-zinc-500 hover:text-zinc-300"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-zinc-800 text-zinc-300 border border-zinc-700/60">
                        {enr.enrollmentType}
                      </span>
                    </td>

                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          (enr.authoritativeAccessStatus || enr.status) === "ACTIVE"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                            : "bg-rose-500/10 text-rose-400 border-rose-500/30"
                        }`}
                      >
                        {enr.authoritativeAccessStatus || enr.status}
                      </span>
                    </td>

                    <td className="py-3 px-3">
                      <div className="space-y-1 min-w-[110px]">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-zinc-200">
                            {enr.progressPercentage || 0}%
                          </span>
                          {Boolean(enr.totalLectures) && (
                            <span className="text-zinc-500 font-mono text-[10px]">
                              {enr.completedLectures || 0}/{enr.totalLectures}
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, enr.progressPercentage || 0))}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono text-zinc-300">
                      {enr.isUnlimited ? (
                        <span className="text-violet-400">Unlimited</span>
                      ) : enr.expiresAt ? (
                        <span>{new Date(enr.expiresAt).toLocaleDateString()}</span>
                      ) : (
                        "Permanent"
                      )}
                    </td>

                    <td className="py-3 px-3">
                      <span
                        className={`text-[11px] font-mono ${
                          enr.consumesFreeSlot ? "text-amber-400" : "text-zinc-500"
                        }`}
                      >
                        {enr.consumesFreeSlot ? "Yes (1 slot)" : "No (Complimentary)"}
                      </span>
                    </td>

                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => handleRevokeCourse(enr.courseId)}
                        className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
                        title="Revoke course access"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Account Actions & Security Audit Section */}
      <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
          <h3 className="text-base font-bold text-zinc-100 flex items-center gap-2">
            <Shield className="w-4 h-4 text-violet-400" />
            <span>Account Actions &amp; Security History ({user.accountActions?.length || 0})</span>
          </h3>
          <span className="text-xs text-zinc-500 font-mono">Immutable Audit Trail</span>
        </div>

        {(!user.accountActions || user.accountActions.length === 0) ? (
          <div className="py-8 text-center text-zinc-500 text-xs">
            No specific account actions recorded yet for this user.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-950/60 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px]">
                <tr>
                  <th className="py-3 px-3">Action</th>
                  <th className="py-3 px-3">Reason / Details</th>
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3 font-mono">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {user.accountActions.map((act) => (
                  <tr key={act.id} className="hover:bg-zinc-900/40 transition-colors">
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold ${
                          act.action === "APPROVED"
                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                            : act.action === "REJECTED" || act.action === "SUSPENDED"
                            ? "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                            : "bg-zinc-800 text-zinc-300 border border-zinc-700/60"
                        }`}
                      >
                        {act.action}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-zinc-300">
                      {act.reason || <span className="text-zinc-500 italic">No notes provided</span>}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-400 font-mono text-[11px]">
                      {new Date(act.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-zinc-500 font-mono text-[10px]">
                      {act.performedByAdminId ? `Admin (${act.performedByAdminId.slice(0, 8)}...)` : "System"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Danger Zone: Permanent Account Deletion */}
      <div className="p-6 rounded-2xl bg-rose-950/20 border border-rose-900/40 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-rose-900/30">
          <div className="flex items-center gap-2 text-rose-400 text-xs font-bold uppercase tracking-wider">
            <AlertTriangle className="w-4 h-4" />
            <span>Danger Zone</span>
          </div>
          <span className="text-[10px] text-rose-400 font-mono font-semibold uppercase bg-rose-950/60 px-2 py-0.5 rounded border border-rose-900/40">
            Irreversible Destructive Action
          </span>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <h4 className="font-semibold text-zinc-100 text-sm">
              Permanently Delete User Account
            </h4>
            <p className="text-zinc-400 max-w-xl text-[11px] leading-relaxed">
              Permanently removes this user account, all course enrollments, lecture progress records, personal notes, bookmarks, and verification tokens. Financial and accounting transactions remain preserved with anonymized references. The user&apos;s email address will be permitted to register again as a completely fresh account.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setDeleteConfirmationInput("");
              setDeleteError(null);
              setIsDeleteModalOpen(true);
            }}
            className="px-4 py-2.5 bg-rose-600/90 hover:bg-rose-500 active:scale-[0.99] text-white text-xs font-bold rounded-xl shadow-lg shadow-rose-950/50 transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Permanently Delete Account</span>
          </button>
        </div>
      </div>

      {/* Grant Course Access Modal */}
      <Modal
        isOpen={isGrantModalOpen}
        onClose={() => setIsGrantModalOpen(false)}
        title="Grant Course Access"
      >
        <form onSubmit={handleGrantCourse} className="space-y-4 text-xs">
          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Select Course
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
            >
              {coursesList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} {c.priceMinor > 0 ? `($${(c.priceMinor / 100).toFixed(2)})` : "(Free)"}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Access Duration (Days)
              </label>
              <input
                type="number"
                value={grantDurationDays}
                onChange={(e) => setGrantDurationDays(Number(e.target.value))}
                disabled={grantIsUnlimited}
                min={1}
                max={3650}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 disabled:opacity-40 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              />
            </div>

            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-300">
                <input
                  type="checkbox"
                  checked={grantIsUnlimited}
                  onChange={(e) => setGrantIsUnlimited(e.target.checked)}
                  className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500"
                />
                <span>Unlimited (No Expiry)</span>
              </label>
            </div>
          </div>

          {/* Consumes Free Slot Override */}
          <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-1">
            <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-200 font-medium">
              <input
                type="checkbox"
                checked={grantConsumesFreeSlot}
                onChange={(e) => setGrantConsumesFreeSlot(e.target.checked)}
                className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500"
              />
              <span>Deduct from student&apos;s free course allowance</span>
            </label>
            <p className="text-[11px] text-zinc-500 pl-6">
              Leave unchecked for complimentary or admin VIP overrides so the student keeps their free quota.
            </p>
          </div>

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Admin Notes (Optional)
            </label>
            <input
              type="text"
              value={grantNotes}
              onChange={(e) => setGrantNotes(e.target.value)}
              placeholder="e.g. VIP complimentary access, manual review"
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsGrantModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isGranting}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isGranting ? "Granting..." : "Grant Access"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Loyalty Points Modal */}
      <Modal
        isOpen={isAdjustPointsModalOpen}
        onClose={() => setIsAdjustPointsModalOpen(false)}
        title="Adjust Student Loyalty Points"
      >
        <form onSubmit={handleAdjustPoints} className="space-y-4 text-xs">
          <p className="text-zinc-400 leading-relaxed">
            Manually credit or debit loyalty reward points for <strong className="text-zinc-200">{user.name}</strong>.
            All manual adjustments are permanently logged in the audit trail.
          </p>

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Points Adjustment Delta (Use positive to add, negative to subtract)
            </label>
            <input
              type="number"
              value={adjustPointsDelta}
              onChange={(e) => setAdjustPointsDelta(Number(e.target.value))}
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 font-mono transition-colors"
            />
          </div>

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Reason / Admin Note
            </label>
            <input
              type="text"
              value={adjustPointsReason}
              onChange={(e) => setAdjustPointsReason(e.target.value)}
              placeholder="e.g. Compensation, promotional award, correction"
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAdjustPointsModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingAdjustPoints || adjustPointsDelta === 0}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingAdjustPoints ? "Saving..." : "Apply Adjustment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Application Modal */}
      <Modal
        isOpen={isRejectModalOpen}
        onClose={() => setIsRejectModalOpen(false)}
        title="Reject Student Application"
      >
        <form onSubmit={handleConfirmReject} className="space-y-4 text-xs">
          <p className="text-zinc-400">
            Specify a structured reason for rejecting this account. The reason will be recorded in the security audit log and shown clearly to the student when attempting to log in.
          </p>

          <div className="space-y-1.5">
            <span className="text-[11px] text-zinc-400 font-medium block">
              Quick Suggestions:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                "Application details incomplete or inaccurate",
                "Unable to verify identity or prerequisite qualifications",
                "Enrollment quota for current cohort is full",
                "Duplicate or automated account detected",
              ].map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  onClick={() => setRejectionReasonInput(suggestion)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] transition-colors cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              Rejection Reason <span className="text-rose-400">*</span>
            </label>
            <textarea
              value={rejectionReasonInput}
              onChange={(e) => setRejectionReasonInput(e.target.value)}
              placeholder="Enter exact reason for rejection..."
              rows={3}
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsRejectModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingReject || !rejectionReasonInput.trim()}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg shadow-rose-900/30 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingReject ? "Rejecting..." : "Confirm Rejection"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Suspend Account Modal */}
      <Modal
        isOpen={isSuspendModalOpen}
        onClose={() => setIsSuspendModalOpen(false)}
        title="Suspend Student Account"
      >
        <form onSubmit={handleConfirmSuspend} className="space-y-4 text-xs">
          <p className="text-zinc-400">
            Suspending this account will immediately invalidate all active login sessions and prevent login until reactivated.
          </p>

          <div className="space-y-1.5">
            <span className="text-[11px] text-zinc-400 font-medium block">
              Quick Suggestions:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                "Terms of service violation",
                "Unauthorized account sharing detected",
                "Suspicious multiple concurrent video streams",
                "Account access temporarily paused pending verification",
              ].map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  onClick={() => setSuspensionReasonInput(suggestion)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] transition-colors cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              Suspension Reason <span className="text-amber-400">*</span>
            </label>
            <textarea
              value={suspensionReasonInput}
              onChange={(e) => setSuspensionReasonInput(e.target.value)}
              placeholder="Enter exact reason for suspension..."
              rows={3}
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsSuspendModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingSuspend || !suspensionReasonInput.trim()}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl shadow-lg shadow-amber-900/30 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingSuspend ? "Suspending..." : "Confirm Suspension"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permanent Delete Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Permanently delete account?"
      >
        <form onSubmit={handleConfirmDelete} className="space-y-4 text-xs">
          <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-800/40 text-rose-300 space-y-1">
            <p className="font-semibold text-sm text-rose-200">
              You are about to permanently delete:
            </p>
            <p className="font-mono text-zinc-200 font-bold">
              {user.name || "Student"} &bull; {user.email || "No email"}
            </p>
          </div>

          <div className="space-y-2 text-zinc-400 text-xs leading-relaxed">
            <p className="text-rose-400 font-semibold">This action cannot be undone.</p>
            <p>
              The user&apos;s account and applicable user-owned data will be permanently removed.
            </p>
            <p>
              If this person wants to use Edclipse again, they will need to create a new account and go through email verification and administrator approval again.
            </p>
          </div>

          <div className="space-y-1.5 pt-2">
            <label className="block text-zinc-200 font-medium text-xs">
              Type <span className="font-mono font-bold text-rose-400 bg-rose-950/60 px-1.5 py-0.5 rounded border border-rose-900/60">DELETE</span> to continue:
            </label>
            <input
              type="text"
              value={deleteConfirmationInput}
              onChange={(e) => setDeleteConfirmationInput(e.target.value)}
              placeholder="Type DELETE"
              required
              autoFocus
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2.5 text-zinc-100 font-mono tracking-widest placeholder:text-zinc-600 uppercase"
            />
          </div>

          {deleteError && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
              {deleteError}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleteConfirmationInput !== "DELETE" || isSubmittingDelete}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg shadow-rose-950/50 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isSubmittingDelete ? "Deleting..." : "Delete Permanently"}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Funds to Wallet Modal */}
      <Modal
        isOpen={isAddFundsModalOpen}
        onClose={() => setIsAddFundsModalOpen(false)}
        title="Credit Student Wallet"
      >
        <form onSubmit={handleAddFunds} className="space-y-4 text-xs">
          <p className="text-zinc-400">
            Credit stored funds to <strong>{user.name}</strong>&apos;s wallet. Current balance:{" "}
            <span className="font-mono font-bold text-emerald-400">
              ${(((user.walletBalanceMinor || 0)) / 100).toFixed(2)} USD
            </span>
          </p>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              Credit Amount (USD $)
            </label>
            <input
              type="number"
              step="0.01"
              value={addFundsAmount}
              onChange={(e) => setAddFundsAmount(e.target.value)}
              required
              autoFocus
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-zinc-100 font-mono text-sm transition-colors"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              Reason / Description (Required)
            </label>
            <input
              type="text"
              value={addFundsReason}
              onChange={(e) => setAddFundsReason(e.target.value)}
              placeholder="e.g. Bank wire deposit verified / Promotional credit"
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              External Reference ID (Optional)
            </label>
            <input
              type="text"
              value={addFundsRef}
              onChange={(e) => setAddFundsRef(e.target.value)}
              placeholder="e.g. TXN-104928"
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          {walletError && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
              {walletError}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsAddFundsModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingAddFunds}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingAddFunds ? "Crediting..." : "Add Funds to Wallet"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Debit Funds from Wallet Modal */}
      <Modal
        isOpen={isDebitFundsModalOpen}
        onClose={() => setIsDebitFundsModalOpen(false)}
        title="Debit Student Wallet"
      >
        <form onSubmit={handleDebitFunds} className="space-y-4 text-xs">
          <p className="text-zinc-400">
            Debit funds from <strong>{user.name}</strong>&apos;s wallet. Available balance:{" "}
            <span className="font-mono font-bold text-amber-400">
              ${(((user.walletBalanceMinor || 0)) / 100).toFixed(2)} USD
            </span>
          </p>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              Debit Amount (USD $)
            </label>
            <input
              type="number"
              step="0.01"
              value={debitFundsAmount}
              onChange={(e) => setDebitFundsAmount(e.target.value)}
              required
              autoFocus
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2 text-zinc-100 font-mono text-sm transition-colors"
            />
          </div>

          <div>
            <label className="block text-zinc-300 font-medium mb-1">
              Reason / Justification (Required)
            </label>
            <input
              type="text"
              value={debitFundsReason}
              onChange={(e) => setDebitFundsReason(e.target.value)}
              placeholder="e.g. Administrative balance adjustment / Charge correction"
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-rose-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          {walletError && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
              {walletError}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setIsDebitFundsModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingDebitFunds}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingDebitFunds ? "Debiting..." : "Debit Funds from Wallet"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
