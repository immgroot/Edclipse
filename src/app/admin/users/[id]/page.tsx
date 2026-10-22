"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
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
  Laptop,
  Smartphone,
  Tablet,
  UserCheck,
  RotateCcw,
  Lock,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { formatCountryName } from "@/lib/geoip-format";
import { formatMoney } from "@/lib/payments/regional";
import { formatTrialDuration } from "@/lib/site-settings";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { LockedControl, LockedButton, LockedTab } from "@/components/admin/LockedControl";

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
  walletCurrency?: string;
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
  walletEras?: Array<{
    id: string;
    eraNumber: number;
    region: string;
    currency: string;
    openedAt: string;
    closedAt?: string | null;
    closingBalanceMinor?: number | null;
    reason?: string | null;
    adminId?: string | null;
  }>;
  sessions?: Array<{
    id: string;
    browserFamily?: string | null;
    osFamily?: string | null;
    deviceCategory?: string | null;
    countryCode?: string | null;
    countryName?: string | null;
    city?: string | null;
    ipAddress?: string | null;
    lastSeenAt: string;
    expiresAt: string;
    revokedAt?: string | null;
    revokeReason?: string | null;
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

type UserAdminTab =
  | "OVERVIEW"
  | "ACCESS_MEMBERSHIP"
  | "PURCHASES_WALLET"
  | "COURSES_ENTITLEMENTS"
  | "REGION_PRICING"
  | "SECURITY"
  | "ADMIN_ACTIONS"
  | "DIAGNOSTICS";

export default function AdminUserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const userId = params?.id as string;
  const { hasCapability } = useAdminPermissions();

  const [activeTab, setActiveTab] = useState<UserAdminTab>("OVERVIEW");

  useEffect(() => {
    const tabParam = searchParams?.get("tab")?.toLowerCase();
    if (!tabParam) return;
    if (tabParam === "region-pricing" || tabParam === "region_pricing") {
      setActiveTab("REGION_PRICING");
    } else if (tabParam === "overview") {
      setActiveTab("OVERVIEW");
    } else if (tabParam === "access-membership" || tabParam === "access_membership") {
      setActiveTab("ACCESS_MEMBERSHIP");
    } else if (tabParam === "purchases-wallet" || tabParam === "purchases_wallet") {
      setActiveTab("PURCHASES_WALLET");
    } else if (tabParam === "courses-entitlements" || tabParam === "courses_entitlements") {
      setActiveTab("COURSES_ENTITLEMENTS");
    } else if (tabParam === "security") {
      setActiveTab("SECURITY");
    } else if (tabParam === "admin-actions" || tabParam === "admin_actions") {
      setActiveTab("ADMIN_ACTIONS");
    } else if (tabParam === "diagnostics") {
      setActiveTab("DIAGNOSTICS");
    }
  }, [searchParams]);

  const [user, setUser] = useState<UserDetail | null>(null);
  const [coursesList, setCoursesList] = useState<CourseOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Diagnostic Tools State
  const [diagCourseId, setDiagCourseId] = useState("");
  const [isExplainingAccess, setIsExplainingAccess] = useState(false);
  const [accessDiagnosticResult, setAccessDiagnosticResult] = useState<any>(null);

  const [diagPriceCourseId, setDiagPriceCourseId] = useState("");
  const [diagRegionOverride, setDiagRegionOverride] = useState("");
  const [isExplainingPrice, setIsExplainingPrice] = useState(false);
  const [priceDiagnosticResult, setPriceDiagnosticResult] = useState<any>(null);

  // Grant course access modal state
  const [isGrantModalOpen, setIsGrantModalOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [grantDurationDays, setGrantDurationDays] = useState(30);
  const [grantIsUnlimited, setGrantIsUnlimited] = useState(false);
  const [grantConsumesFreeSlot, setGrantConsumesFreeSlot] = useState(false);
  const [grantNotes, setGrantNotes] = useState("");
  const [isGranting, setIsGranting] = useState(false);

  // 5.0 Entitlement Status Filter & Revocation Semantics
  const [enrollmentStatusFilter, setEnrollmentStatusFilter] = useState<"ACTIVE" | "EXPIRED" | "REVOKED" | "ALL">("ACTIVE");
  const [revokeTarget, setRevokeTarget] = useState<any | null>(null);
  const [revokeReason, setRevokeReason] = useState("Administrative revocation");
  const [revokeNotes, setRevokeNotes] = useState("");
  const [revokeRestoreAllowance, setRevokeRestoreAllowance] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [isRestoring, setIsRestoring] = useState<string | null>(null);

  // Reject modal state
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectionReasonInput, setRejectionReasonInput] = useState("");
  const [isSubmittingReject, setIsSubmittingReject] = useState(false);

  // Suspend modal state
  const [isSuspendModalOpen, setIsSuspendModalOpen] = useState(false);
  const [suspensionReasonInput, setSuspensionReasonInput] = useState("");
  const [isSubmittingSuspend, setIsSubmittingSuspend] = useState(false);

  // Permanent Delete modal state (Two-Field Verification)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteEmailInput, setDeleteEmailInput] = useState("");
  const [deleteTokenInput, setDeleteTokenInput] = useState("");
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

  const [walletError, setWalletError] = useState<string | null>(null);

  // Membership Extend Days state
  const [extendDaysInput, setExtendDaysInput] = useState(30);
  const [isUpdatingMembership, setIsUpdatingMembership] = useState(false);
  const [availableTiers, setAvailableTiers] = useState<any[]>([]);
  const [selectedTierId, setSelectedTierId] = useState<string>("");

  const loadUserData = async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`/api/admin/users/${userId}`, { cache: "no-store" });
      if (!res.ok) {
        throw new Error("Failed to fetch user");
      }
      const data = await res.json();
      setUser(data.user);
      setAllowanceInput(data.user.freeCourseAllowance || 0);
      setSelectedPricingRegion(data.user.pricingRegion || "GLOBAL");

      // Fetch all courses for the dropdown
      const coursesRes = await fetch("/api/courses", { cache: "no-store" });
      if (coursesRes.ok) {
        const coursesData = await coursesRes.json();
        setCoursesList(coursesData.courses || []);
        if (coursesData.courses?.length > 0) {
          setSelectedCourseId(coursesData.courses[0].id);
        }
      }

      // Fetch available membership tiers for assignment dropdown
      const tiersRes = await fetch("/api/membership/tiers", { cache: "no-store" });
      if (tiersRes.ok) {
        const tiersData = await tiersRes.json();
        const activeTiers = tiersData.tiers || [];
        setAvailableTiers(activeTiers);
        if (activeTiers.length > 0 && !selectedTierId) {
          setSelectedTierId(activeTiers[0].id);
        }
      }
    } catch {
      setActionMessage({ type: "error", text: "Failed to load user details." });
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
    setTimeout(() => {
      setActionMessage(null);
    }, 4500);
  };

  // Status changes: APPROVE, REJECT, SUSPEND, REACTIVATE
  const handleStatusChange = async (newStatus: string, reason?: string) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Status update failed.");
        return;
      }
      showNotification("success", `Account status changed to ${newStatus}.`);
      loadUserData();
    } catch {
      showNotification("error", "Network error updating status.");
    }
  };

  // Reject Application
  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingReject) return;
    setIsSubmittingReject(true);
    await handleStatusChange("REJECTED", rejectionReasonInput);
    setIsSubmittingReject(false);
    setIsRejectModalOpen(false);
    setRejectionReasonInput("");
  };

  // Suspend Account
  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingSuspend) return;
    setIsSubmittingSuspend(true);
    await handleStatusChange("SUSPENDED", suspensionReasonInput);
    setIsSubmittingSuspend(false);
    setIsSuspendModalOpen(false);
    setSuspensionReasonInput("");
  };

  // Permanent Delete (Strict Two-Field Verification)
  const handleConfirmPermanentDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingDelete || !user) return;

    if (user.role === "SUPER_ADMIN") {
      setDeleteError("Platform invariant: The platform owner (SUPER_ADMIN) cannot be deleted.");
      return;
    }

    if (deleteEmailInput.trim().toLowerCase() !== (user.email || "").toLowerCase()) {
      setDeleteError("Target user email does not match.");
      return;
    }

    if (deleteTokenInput.trim() !== "DELETE") {
      setDeleteError("Confirmation token must be exactly 'DELETE' in uppercase.");
      return;
    }

    setIsSubmittingDelete(true);
    setDeleteError(null);

    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationEmail: deleteEmailInput.trim(),
          confirmation: deleteTokenInput.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error || "Failed to permanently delete account.");
        setIsSubmittingDelete(false);
        return;
      }

      setIsDeleteModalOpen(false);
      router.push("/admin/users");
    } catch {
      setDeleteError("Network error during permanent account deletion.");
      setIsSubmittingDelete(false);
    }
  };

  // Force Logout Confirmation
  const [isForceLogoutConfirmOpen, setIsForceLogoutConfirmOpen] = useState(false);
  const [isForcingLogout, setIsForcingLogout] = useState(false);

  const handleForceLogout = () => {
    setIsForceLogoutConfirmOpen(true);
  };

  const executeForceLogout = async () => {
    if (!hasCapability("users.detail.security.sessions_revoke")) {
      showNotification("error", "Access denied. Requires users.detail.security.sessions_revoke capability.");
      return;
    }
    setIsForcingLogout(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceLogout: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to force logout.");
        return;
      }
      setIsForceLogoutConfirmOpen(false);
      showNotification("success", "Active sessions invalidated via sessionVersion increment.");
      loadUserData();
    } catch {
      showNotification("error", "Network error forcing logout.");
    } finally {
      setIsForcingLogout(false);
    }
  };

  // Revoke Specific Session Confirmation
  const [sessionToRevoke, setSessionToRevoke] = useState<string | null>(null);
  const [isRevokingSession, setIsRevokingSession] = useState(false);

  const handleRevokeSession = (sessionId: string) => {
    setSessionToRevoke(sessionId);
  };

  const executeRevokeSession = async () => {
    if (!sessionToRevoke) return;
    if (!hasCapability("users.detail.security.sessions_revoke")) {
      showNotification("error", "Access denied. Requires users.detail.security.sessions_revoke capability.");
      return;
    }
    setIsRevokingSession(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revokeSessionId: sessionToRevoke }),
      });
      if (res.ok) {
        setSessionToRevoke(null);
        showNotification("success", "Session revoked successfully.");
        loadUserData();
      } else {
        showNotification("error", "Failed to revoke session.");
      }
    } catch {
      showNotification("error", "Network error revoking session.");
    } finally {
      setIsRevokingSession(false);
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
        body: JSON.stringify({ resetPassword: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to reset password.");
        return;
      }
      showNotification("success", "Password reset successfully. Active sessions revoked.");
      setNewPassword("");
      loadUserData();
    } catch {
      showNotification("error", "Network error resetting password.");
    } finally {
      setIsResettingPassword(false);
    }
  };

  // Save Pricing Region
  const handleSavePricingRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regionChangeReason.trim()) {
      showNotification("error", "A reason is required when modifying a user's pricing region.");
      return;
    }

    setIsUpdatingRegion(true);
    try {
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
      if (!res.ok) {
        showNotification("error", data.error || "Failed to update pricing region.");
        return;
      }

      showNotification(
        "success",
        `Pricing region updated to ${selectedPricingRegion}. Compliance audit logged.`
      );
      setRegionChangeReason("");
      setRegionSupportTicketRef("");
      loadUserData();
    } catch {
      showNotification("error", "Network error updating pricing region.");
    } finally {
      setIsUpdatingRegion(false);
    }
  };

  // Free Allowance Update
  const handleUpdateAllowance = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdatingAllowance(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeCourseAllowance: Number(allowanceInput) }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to update allowance.");
        return;
      }
      showNotification("success", `Free course allowance set to ${allowanceInput}.`);
      loadUserData();
    } catch {
      showNotification("error", "Network error updating allowance.");
    } finally {
      setIsUpdatingAllowance(false);
    }
  };

  // Membership Management
  const handleMembershipAction = async (action: string, extraData?: any) => {
    setIsUpdatingMembership(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/membership`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extraData }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Membership update failed.");
        return;
      }
      showNotification("success", data.message || "Membership updated successfully.");
      loadUserData();
    } catch {
      showNotification("error", "Network error updating membership.");
    } finally {
      setIsUpdatingMembership(false);
    }
  };

  // Grant Course Access
  const handleGrantCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;

    setIsGranting(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId: selectedCourseId,
          durationDays: grantIsUnlimited ? null : grantDurationDays,
          isUnlimited: grantIsUnlimited,
          consumesFreeSlot: grantConsumesFreeSlot,
          notes: grantNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to grant course access.");
        return;
      }

      showNotification("success", "Course access granted successfully.");
      setIsGrantModalOpen(false);
      setGrantNotes("");
      loadUserData();
    } catch {
      showNotification("error", "Network error granting course.");
    } finally {
      setIsGranting(false);
    }
  };

  // 5.0 Course Revocation & Restoration
  const openRevokeModal = (enr: any) => {
    setRevokeTarget(enr);
    setRevokeReason("Administrative revocation");
    setRevokeNotes("");
    setRevokeRestoreAllowance(Boolean(enr.consumesFreeSlot || enr.enrollmentType === "FREE_ALLOWANCE"));
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setIsRevoking(true);
    try {
      const fullReason = revokeNotes.trim() ? `${revokeReason}: ${revokeNotes.trim()}` : revokeReason;
      const res = await fetch(`/api/admin/users/${userId}/courses`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentId: revokeTarget.id,
          reason: fullReason,
          restoreAllowance: revokeRestoreAllowance,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to revoke course access.");
        return;
      }
      showNotification("success", data.message || "Course access revoked.");
      setRevokeTarget(null);
      loadUserData();
    } catch {
      showNotification("error", "Network error revoking course.");
    } finally {
      setIsRevoking(false);
    }
  };

  const handleRestoreCourse = async (enr: any) => {
    setIsRestoring(enr.id);
    try {
      const res = await fetch(`/api/admin/users/${userId}/courses`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enrollmentId: enr.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to restore course access.");
        return;
      }
      showNotification("success", data.message || "Course access restored successfully.");
      loadUserData();
    } catch {
      showNotification("error", "Network error restoring course.");
    } finally {
      setIsRestoring(null);
    }
  };

  // Adjust Loyalty Points
  const handleAdjustPoints = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingAdjustPoints) return;

    if (!adjustPointsReason.trim()) {
      showNotification("error", "A reason is required to adjust points.");
      return;
    }

    setIsSubmittingAdjustPoints(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/points`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pointsDelta: Number(adjustPointsDelta),
          reason: adjustPointsReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showNotification("error", data.error || "Failed to adjust points.");
        setIsSubmittingAdjustPoints(false);
        return;
      }

      showNotification("success", `Points adjusted by ${adjustPointsDelta > 0 ? "+" : ""}${adjustPointsDelta}.`);
      setIsAdjustPointsModalOpen(false);
      setAdjustPointsReason("");
      loadUserData();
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
        setWalletError(data.error || "Failed to credit funds.");
        setIsSubmittingAddFunds(false);
        return;
      }

      setIsAddFundsModalOpen(false);
      setAddFundsReason("");
      setAddFundsRef("");
      const userCurr = user?.walletCurrency || (user?.pricingRegion === "PK" ? "PKR" : user?.pricingRegion === "IN" ? "INR" : "USD");
      showNotification(
        "success",
        `Successfully credited ${formatMoney({ amountMinor, currency: userCurr, showFree: false })} to student wallet.`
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
      const userCurr = user?.walletCurrency || (user?.pricingRegion === "PK" ? "PKR" : user?.pricingRegion === "IN" ? "INR" : "USD");
      showNotification(
        "success",
        `Successfully debited ${formatMoney({ amountMinor, currency: userCurr, showFree: false })} from student wallet.`
      );
      loadUserData();
    } catch {
      setWalletError("Connection error while debiting funds.");
    } finally {
      setIsSubmittingDebitFunds(false);
    }
  };

  const handleExplainAccess = async () => {
    if (!diagCourseId || !user) return;
    setIsExplainingAccess(true);
    setAccessDiagnosticResult(null);
    try {
      const res = await fetch("/api/admin/diagnostics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "explain-access",
          userId: user.id,
          courseId: diagCourseId,
        }),
      });
      const data = await res.json();
      setAccessDiagnosticResult(data);
    } catch {
      setAccessDiagnosticResult({ error: "Diagnostic connection failed" });
    } finally {
      setIsExplainingAccess(false);
    }
  };

  const handleExplainPrice = async () => {
    if (!diagPriceCourseId || !user) return;
    setIsExplainingPrice(true);
    setPriceDiagnosticResult(null);
    try {
      const res = await fetch("/api/admin/diagnostics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "explain-price",
          userId: user.id,
          courseId: diagPriceCourseId,
          pricingRegion: diagRegionOverride || undefined,
        }),
      });
      const data = await res.json();
      setPriceDiagnosticResult(data);
    } catch {
      setPriceDiagnosticResult({ error: "Price diagnostic connection failed" });
    } finally {
      setIsExplainingPrice(false);
    }
  };

  if (isLoading || !user) {
    return (
      <div className="py-20 text-center text-stone-500">
        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-amber-500" />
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

  const isFreeTier =
    user.accessTier === "FREE_TIER" || (!isMembershipActive && !isUnlimited && !user.membershipExpiresAt);

  const userWalletCurrency =
    user.walletCurrency ||
    (user.pricingRegion === "PK" ? "PKR" : user.pricingRegion === "IN" ? "INR" : "USD");

  return (
    <div className="space-y-6 animate-fade-in max-w-7xl mx-auto">
      {/* Back button & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-[#272732]">
        <div className="flex items-center gap-4">
          <Link
            href="/admin/users"
            className="p-2.5 rounded-xl bg-white dark:bg-[#12121a] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-stone-200 dark:border-[#272732] text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-zinc-200 transition-colors shadow-xs"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
                {user.name}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                  user.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30"
                    : user.status === "PENDING"
                    ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/30"
                    : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/30"
                }`}
              >
                {user.status}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-500/10 dark:text-violet-400 dark:border-violet-500/30">
                {user.role}
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 font-mono mt-0.5">{user.email}</p>
          </div>
        </div>

        {/* Global Action Header Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {user.status === "PENDING" && (
            <>
              <LockedButton
                capability="users.application.review"
                onClick={() => handleStatusChange("ACTIVE", "Application approved by administrator")}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Approve Account</span>
              </LockedButton>
              <LockedButton
                capability="users.application.review"
                onClick={() => setIsRejectModalOpen(true)}
                className="px-3 py-2 bg-white dark:bg-[#12121a] hover:bg-rose-50 text-stone-700 dark:text-stone-300 hover:text-rose-600 dark:hover:text-rose-400 border border-stone-200 dark:border-[#272732] rounded-xl text-xs font-medium transition-colors cursor-pointer"
              >
                Reject Application
              </LockedButton>
            </>
          )}

          {user.status === "REJECTED" && (
            <LockedButton
              capability="users.application.review"
              onClick={() => handleStatusChange("ACTIVE", "Account re-approved by administrator")}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Re-Approve Account</span>
            </LockedButton>
          )}

          {user.status === "ACTIVE" && (
            <LockedButton
              capability="users.account.suspend"
              onClick={() => setIsSuspendModalOpen(true)}
              className="px-3 py-2 bg-white dark:bg-[#12121a] hover:bg-rose-50 text-stone-700 dark:text-stone-300 hover:text-rose-600 dark:hover:text-rose-400 border border-stone-200 dark:border-[#272732] rounded-xl text-xs font-medium transition-colors cursor-pointer"
            >
              Suspend Account
            </LockedButton>
          )}

          {user.status === "SUSPENDED" && (
            <LockedButton
              capability="users.account.suspend"
              onClick={() => handleStatusChange("ACTIVE", "Account suspension lifted by administrator")}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Reactivate Account
            </LockedButton>
          )}

          <LockedButton
            capability="users.sessions.revoke"
            onClick={handleForceLogout}
            className="px-3 py-2 bg-white dark:bg-[#12121a] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-[#272732] rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Invalidate student's active login token immediately"
          >
            <LogOut className="w-3.5 h-3.5 text-amber-500" />
            <span>Force Logout (v{user.sessionVersion})</span>
          </LockedButton>
        </div>
      </div>

      {/* Account Status Detail Banners */}
      {user.status === "REJECTED" && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/30 flex items-start gap-3 text-rose-800 dark:text-rose-300 text-xs">
          <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-rose-900 dark:text-rose-200">Account Application Rejected</p>
            <p className="text-stone-700 dark:text-stone-300">
              Reason:{" "}
              <span className="font-semibold text-rose-700 dark:text-rose-300">
                {user.rejectionReason || "Application did not meet admission requirements"}
              </span>
            </p>
            {user.rejectedAt && (
              <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                Date: {new Date(user.rejectedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>
      )}

      {user.status === "SUSPENDED" && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/30 flex items-start gap-3 text-amber-800 dark:text-amber-300 text-xs">
          <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-amber-900 dark:text-amber-200">Account Suspended</p>
            <p className="text-stone-700 dark:text-stone-300">
              Reason:{" "}
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                {user.suspensionReason || "Account temporarily suspended by administrator"}
              </span>
            </p>
            {user.suspendedAt && (
              <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                Date: {new Date(user.suspendedAt).toLocaleString()}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Action Notification Banner */}
      {actionMessage && (
        <div
          className={`p-3.5 rounded-2xl text-xs flex items-center gap-2 animate-slide-down ${
            actionMessage.type === "success"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300"
              : "bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/10 dark:border-rose-500/30 dark:text-rose-300"
          }`}
        >
          {actionMessage.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* 8 Clean Structured Tabs Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-stone-200 dark:border-[#272732]">
        {[
          { key: "OVERVIEW", label: "Overview", icon: User, capability: "users.detail.overview.view" },
          { key: "ACCESS_MEMBERSHIP", label: "Access & Membership", icon: Layers, capability: "users.detail.membership.view" },
          { key: "PURCHASES_WALLET", label: "Purchases & Wallet", icon: Wallet, capability: "users.detail.wallet.view" },
          { key: "COURSES_ENTITLEMENTS", label: "Courses & Entitlements", icon: BookOpen, capability: "users.detail.courses.view" },
          { key: "REGION_PRICING", label: "Region & Pricing", icon: Globe, capability: "users.detail.region.view" },
          { key: "SECURITY", label: "Security & Sessions", icon: Shield, capability: "users.detail.security.view" },
          { key: "ADMIN_ACTIONS", label: "Admin Actions", icon: ShieldAlert, capability: "users.detail.admin_actions.view" },
          { key: "DIAGNOSTICS", label: "Diagnostic Tools", icon: Sparkles, capability: "system.diagnostics.view" },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <LockedTab
              key={tab.key}
              value={tab.key}
              label={tab.label}
              icon={tab.icon}
              capability={tab.capability}
              active={isActive}
              onSelect={(val) => {
                setActiveTab(val as UserAdminTab);
                const tabSlug = val.toLowerCase().replace(/_/g, "-");
                router.replace(`/admin/users/${userId}?tab=${tabSlug}`, { scroll: false });
              }}
            />
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "OVERVIEW" && (
        <div className="space-y-6">
          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs">
              <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
                Progress
              </span>
              <div className="text-xl font-bold text-stone-900 dark:text-stone-100 mt-1">
                {user._count?.progress || 0} Lectures
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs">
              <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 uppercase tracking-wider block">
                Notes & Bookmarks
              </span>
              <div className="text-xl font-bold text-stone-900 dark:text-stone-100 mt-1">
                {(user._count?.notes || 0) + (user._count?.bookmarks || 0)} Items
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs">
              <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">
                Wallet Balance
              </span>
              <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 font-mono">
                {formatMoney({
                  amountMinor: user.walletBalanceMinor || 0,
                  currency: userWalletCurrency,
                  showFree: false,
                })}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs">
              <span className="text-[11px] font-medium text-violet-600 dark:text-violet-400 uppercase tracking-wider block">
                Membership Tier
              </span>
              <div className="text-xl font-bold text-violet-600 dark:text-violet-400 mt-1 truncate">
                {isUnlimited ? "Unlimited" : isMembershipActive ? `${daysRemaining}d Left` : isFreeTier ? "Free Tier" : "Expired"}
              </div>
            </div>
          </div>

          {/* Profile Summary Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <h2 className="text-base font-bold text-stone-900 dark:text-white flex items-center gap-2">
              <User className="w-4 h-4 text-violet-500" />
              <span>Student Profile & Account Details</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs pt-2 border-t border-stone-100 dark:border-[#272732]">
              <div>
                <span className="text-stone-400 block mb-0.5">Full Name</span>
                <span className="font-semibold text-stone-800 dark:text-stone-200">{user.name}</span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Email Address</span>
                <span className="font-mono text-stone-800 dark:text-stone-200">{user.email}</span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Account Status</span>
                <span className="font-semibold text-stone-800 dark:text-stone-200">{user.status}</span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Platform Role</span>
                <span className="font-semibold text-stone-800 dark:text-stone-200">{user.role}</span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Email Verified At</span>
                <span className="text-stone-800 dark:text-stone-200 font-mono">
                  {user.emailVerifiedAt ? new Date(user.emailVerifiedAt).toLocaleString() : "Unverified"}
                </span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Registration Date</span>
                <span className="text-stone-800 dark:text-stone-200 font-mono">
                  {new Date(user.createdAt).toLocaleString()}
                </span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Last Login</span>
                <span className="text-stone-800 dark:text-stone-200 font-mono">
                  {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : "Never logged in"}
                </span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Assigned Pricing Region</span>
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {hasCapability("users.detail.region.view") ? (user.pricingRegion || "GLOBAL") : "Hidden"}
                </span>
              </div>

              <div>
                <span className="text-stone-400 block mb-0.5">Session Version</span>
                <span className="font-mono text-stone-800 dark:text-stone-200">v{user.sessionVersion}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ACCESS & MEMBERSHIP */}
      {activeTab === "ACCESS_MEMBERSHIP" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Membership Duration & Tier Manager */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider">
                  <Clock className="w-4 h-4" />
                  <span>Platform Access &amp; Membership</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold font-mono ${
                    isUnlimited
                      ? "bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/60 dark:text-violet-400 dark:border-violet-800/40"
                      : isMembershipActive
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-400 dark:border-emerald-800/40"
                      : isFreeTier
                      ? "bg-zinc-100 text-stone-600 border border-stone-200 dark:bg-[#181824] dark:text-stone-300 dark:border-[#272732]"
                      : "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-400 dark:border-rose-800/40"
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
                <div className="flex justify-between text-stone-500 dark:text-stone-400">
                  <span>Access Tier:</span>
                  <span className="font-semibold text-stone-900 dark:text-stone-200">
                    {isUnlimited ? "Unlimited Access" : isMembershipActive ? "Paid Membership" : "Free Tier"}
                  </span>
                </div>
                <div className="flex justify-between text-stone-500 dark:text-stone-400">
                  <span>Plan:</span>
                  <span className="font-semibold text-stone-900 dark:text-stone-200">
                    {user.membership?.planName || user.membershipType || "None"}
                  </span>
                </div>
                <div className="flex justify-between text-stone-500 dark:text-stone-400">
                  <span>Expires At:</span>
                  <span className="font-mono text-stone-900 dark:text-stone-200">
                    {isUnlimited
                      ? "Never (Unlimited Lifetime)"
                      : user.membershipExpiresAt
                      ? new Date(user.membershipExpiresAt).toLocaleDateString()
                      : "None"}
                  </span>
                </div>
              </div>

              {/* Membership Controls */}
              <div className="pt-2 border-t border-stone-100 dark:border-[#272732] space-y-4 text-xs">
                {/* 1. Assign Official Membership Tier */}
                {availableTiers.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
                      Assign Membership Tier
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={selectedTierId}
                        onChange={(e) => setSelectedTierId(e.target.value)}
                        className="flex-1 min-w-[200px] bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs"
                      >
                        {availableTiers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.durationDays}d, {t.isUnlimited ? "Unlimited" : `${t.courseAllowance} courses`})
                          </option>
                        ))}
                      </select>
                      <LockedButton
                        capability="users.detail.membership.assign"
                        type="button"
                        onClick={() => handleMembershipAction("ASSIGN_TIER", { tierId: selectedTierId })}
                        disabled={isUpdatingMembership || !selectedTierId}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                      >
                        Assign Tier
                      </LockedButton>
                    </div>
                  </div>
                )}

                {/* 2. Quick Extend */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
                    Quick Extend Membership
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={extendDaysInput}
                      onChange={(e) => setExtendDaysInput(Number(e.target.value))}
                      className="w-24 bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs font-mono"
                    />
                    <LockedButton
                      capability="users.detail.membership.extend"
                      type="button"
                      onClick={() => handleMembershipAction("EXTEND", { days: extendDaysInput })}
                      disabled={isUpdatingMembership}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                    >
                      + Extend Days
                    </LockedButton>
                  </div>
                </div>

                {/* 3. Set Specific Expiration Date */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider block">
                    Set Specific Expiration Date
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={customExpiryDate}
                      onChange={(e) => setCustomExpiryDate(e.target.value)}
                      className="bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs font-mono"
                    />
                    <LockedButton
                      capability="users.detail.membership.set_expiry"
                      type="button"
                      onClick={() => handleMembershipAction("SET_DATE", { customDate: customExpiryDate })}
                      disabled={isUpdatingMembership || !customExpiryDate}
                      className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                    >
                      Set Date
                    </LockedButton>
                  </div>
                </div>

                {/* 4. Lifetime & Revocation */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-[#272732]">
                  <LockedButton
                    capability="users.detail.membership.grant_lifetime"
                    type="button"
                    onClick={() => handleMembershipAction("TOGGLE_UNLIMITED", { unlimited: !isUnlimited })}
                    disabled={isUpdatingMembership}
                    className="px-3.5 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    {isUnlimited ? "Revoke Unlimited" : "Grant Lifetime Unlimited"}
                  </LockedButton>

                  {!isFreeTier && (
                    <LockedButton
                      capability="users.detail.membership.expire_now"
                      type="button"
                      onClick={() => handleMembershipAction("EXPIRE")}
                      disabled={isUpdatingMembership}
                      className="px-3.5 py-2 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 font-semibold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Expire Membership Now
                    </LockedButton>
                  )}
                </div>
              </div>
            </div>

            {/* Free Course Allowance Card */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
                <div className="flex items-center gap-2 text-violet-600 dark:text-violet-400 text-xs font-bold uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  <span>Free Course Allowance</span>
                </div>
                <span className="text-xs font-mono text-stone-500">
                  {user.freeCoursesRemaining} / {user.freeCourseAllowance} Remaining
                </span>
              </div>

              <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                Configure the maximum number of full courses this student may unlock using their active subscription allowance quota.
              </p>

              <form onSubmit={handleUpdateAllowance} className="space-y-3 pt-2">
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={allowanceInput}
                    onChange={(e) => setAllowanceInput(Number(e.target.value))}
                    className="w-24 bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={isUpdatingAllowance}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Save Allowance
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* One-Time Course Trial Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>One-Time Course Free Trial Status</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
              <div>
                <span className="text-stone-400 block mb-0.5">Status</span>
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {user.trial?.isTrialActive ? "ACTIVE" : user.trial?.used ? "USED / EXPIRED" : "AVAILABLE"}
                </span>
              </div>
              <div>
                <span className="text-stone-400 block mb-0.5">Course Selected</span>
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  {user.trial?.courseTitle || "None"}
                </span>
              </div>
              <div>
                <span className="text-stone-400 block mb-0.5">Expires At</span>
                <span className="font-mono text-stone-800 dark:text-stone-200">
                  {user.trial?.expiresAt ? new Date(user.trial.expiresAt).toLocaleString() : "N/A"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PURCHASES & WALLET */}
      {activeTab === "PURCHASES_WALLET" && (
        <div className="space-y-6">
          {/* Student Wallet Manager */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-100 dark:border-[#272732]">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-500" />
                  <span>Student Wallet &amp; Monetary Balance</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Internal ledger balance usable for instant course purchases and membership plans.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setWalletError("");
                    setIsAddFundsModalOpen(true);
                  }}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                  <span>Credit Funds</span>
                </button>
                <button
                  onClick={() => {
                    setWalletError("");
                    setIsDebitFundsModalOpen(true);
                  }}
                  className="px-3 py-2 bg-white dark:bg-[#12121a] hover:bg-zinc-100 dark:hover:bg-zinc-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-[#272732] rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
                  <span>Debit Funds</span>
                </button>
              </div>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                {formatMoney({
                  amountMinor: user.walletBalanceMinor || 0,
                  currency: userWalletCurrency,
                  showFree: false,
                })}
              </span>
              <span className="text-xs text-stone-400 font-mono">{userWalletCurrency} Authoritative Ledger</span>
            </div>

            {/* Wallet Transactions Table */}
            <div className="space-y-2 pt-2">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Recent Ledger Transactions ({user.walletTransactions?.length || 0})
              </span>
              {(!user.walletTransactions || user.walletTransactions.length === 0) ? (
                <div className="py-8 text-center text-xs text-stone-400">
                  No wallet transactions recorded for this student.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-[#272732]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 dark:bg-[#181824] border-b border-stone-200 dark:border-[#272732] text-stone-400 uppercase font-mono text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Description</th>
                        <th className="py-2.5 px-3 font-mono">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-[#272732]">
                      {user.walletTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/50">
                          <td className="py-2.5 px-3 font-semibold">
                            <span className={tx.type === "CREDIT" ? "text-emerald-600" : "text-rose-600"}>
                              {tx.type}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold">
                            {tx.type === "CREDIT" ? "+" : "-"}
                            {formatMoney({
                              amountMinor: tx.amountMinor || 0,
                              currency: tx.currency || userWalletCurrency,
                              showFree: false,
                            })}
                          </td>
                          <td className="py-2.5 px-3 text-stone-600 dark:text-stone-300">{tx.description || "N/A"}</td>
                          <td className="py-2.5 px-3 font-mono text-stone-400 text-[11px]">
                            {new Date(tx.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Referral & Loyalty Program */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-500" />
                <span>Loyalty Rewards &amp; Referral Program</span>
              </h3>
              <button
                onClick={() => setIsAdjustPointsModalOpen(true)}
                className="px-3 py-1.5 bg-zinc-100 dark:bg-[#181824] hover:bg-zinc-200 dark:hover:bg-zinc-700 text-stone-700 dark:text-stone-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Adjust Points
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-stone-400 block mb-0.5">Loyalty Points</span>
                <span className="text-xl font-bold font-mono text-violet-600 dark:text-violet-400">
                  {user.loyaltyPoints || 0} pts
                </span>
              </div>
              <div>
                <span className="text-stone-400 block mb-0.5">Referral Code</span>
                <span className="font-mono text-stone-800 dark:text-stone-200 font-bold">
                  {user.referralCode || "None generated"}
                </span>
              </div>
              <div>
                <span className="text-stone-400 block mb-0.5">Referred By Code</span>
                <span className="font-mono text-stone-800 dark:text-stone-200">
                  {user.referredByCode || "None (Direct signup)"}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: COURSES / ENTITLEMENTS */}
      {activeTab === "COURSES_ENTITLEMENTS" && (() => {
        const now = new Date();
        const allEnrollments = user.enrollments || [];
        const activeEnrollments = allEnrollments.filter(
          (e: any) => e.status === "ACTIVE" && (!e.expiresAt || new Date(e.expiresAt) > now)
        );
        const expiredEnrollments = allEnrollments.filter(
          (e: any) => e.status === "EXPIRED" || (e.status === "ACTIVE" && e.expiresAt && new Date(e.expiresAt) <= now)
        );
        const revokedEnrollments = allEnrollments.filter((e: any) => e.status === "REVOKED");

        const displayList =
          enrollmentStatusFilter === "ACTIVE"
            ? activeEnrollments
            : enrollmentStatusFilter === "EXPIRED"
            ? expiredEnrollments
            : enrollmentStatusFilter === "REVOKED"
            ? revokedEnrollments
            : allEnrollments;

        return (
          <div className="space-y-6">
            <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-[#272732]">
                <div>
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-amber-500" />
                    <span>Course Entitlements &amp; Enrollments ({activeEnrollments.length} Active · {revokedEnrollments.length} Revoked · {expiredEnrollments.length} Expired)</span>
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Authoritative student enrollment records, progress tracking, and administrative access grants.
                  </p>
                </div>

                <button
                  onClick={() => setIsGrantModalOpen(true)}
                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Grant Course Access</span>
                </button>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex items-center gap-2 border-b border-stone-200 dark:border-[#272732] pb-2 text-xs">
                <button
                  type="button"
                  onClick={() => setEnrollmentStatusFilter("ACTIVE")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    enrollmentStatusFilter === "ACTIVE"
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : "text-stone-400 hover:text-zinc-200 hover:bg-zinc-800/40"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Active ({activeEnrollments.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEnrollmentStatusFilter("EXPIRED")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    enrollmentStatusFilter === "EXPIRED"
                      ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                      : "text-stone-400 hover:text-zinc-200 hover:bg-zinc-800/40"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Expired ({expiredEnrollments.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEnrollmentStatusFilter("REVOKED")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    enrollmentStatusFilter === "REVOKED"
                      ? "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                      : "text-stone-400 hover:text-zinc-200 hover:bg-zinc-800/40"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  <span>Revoked ({revokedEnrollments.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEnrollmentStatusFilter("ALL")}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    enrollmentStatusFilter === "ALL"
                      ? "bg-zinc-800 text-white border border-zinc-700"
                      : "text-stone-400 hover:text-zinc-200 hover:bg-zinc-800/40"
                  }`}
                >
                  All ({allEnrollments.length})
                </button>
              </div>

              {displayList.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400">
                  No {enrollmentStatusFilter.toLowerCase()} course records found.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-[#272732]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-50 dark:bg-[#181824] border-b border-stone-200 dark:border-[#272732] text-stone-400 uppercase font-mono text-[10px]">
                      <tr>
                        <th className="py-3 px-3">Course</th>
                        <th className="py-3 px-3">Type</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3">Expires At</th>
                        <th className="py-3 px-3">Progress</th>
                        <th className="py-3 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-[#272732]">
                      {displayList.map((enr: any) => {
                        const isRevoked = enr.status === "REVOKED";
                        const isExpired =
                          enr.status === "EXPIRED" ||
                          (enr.status === "ACTIVE" && enr.expiresAt && new Date(enr.expiresAt) <= now);
                        const isRowActive = enr.status === "ACTIVE" && !isExpired;

                        return (
                          <tr key={enr.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/50 transition-colors">
                            <td className="py-3 px-3 max-w-xs">
                              <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {enr.course?.title}
                              </p>
                              <span className="text-[10px] text-stone-400 font-mono">
                                {enr.course?.slug}
                              </span>
                              {enr.notes && (
                                <p className="text-[10px] text-stone-500 truncate max-w-xs mt-0.5" title={enr.notes}>
                                  Note: {enr.notes}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-[#181824] text-stone-600 dark:text-stone-300">
                                {enr.enrollmentType}
                              </span>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {isRevoked ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-800/40">
                                  REVOKED
                                </span>
                              ) : isExpired ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-800/40">
                                  EXPIRED
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-800/40">
                                  ACTIVE
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 font-mono text-stone-500 whitespace-nowrap">
                              {enr.isUnlimited ? "Unlimited" : enr.expiresAt ? new Date(enr.expiresAt).toLocaleDateString() : "None"}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap font-mono">
                              {enr.progressPercentage || 0}% ({enr.completedLectures || 0}/{enr.totalLectures || 0})
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {isRevoked ? (
                                <button
                                  type="button"
                                  onClick={() => handleRestoreCourse(enr)}
                                  disabled={isRestoring === enr.id}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 rounded-lg hover:bg-emerald-900/60 transition-colors cursor-pointer disabled:opacity-50"
                                  title="Reinstate course access"
                                >
                                  <RotateCcw className={`w-3.5 h-3.5 ${isRestoring === enr.id ? "animate-spin" : ""}`} />
                                  <span>Reinstate Access</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openRevokeModal(enr)}
                                  className="p-1.5 text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                  title="Revoke course access"
                                >
                                  <ShieldAlert className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 5: REGION & PRICING */}
      {activeTab === "REGION_PRICING" && (
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-violet-500" />
                  <span>Account Pricing Region &amp; Purchasing Policy</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Controls the store currency (PKR / INR / USD) presented across course and subscription catalogs.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] space-y-1">
                <span className="text-stone-400 text-[11px] block">Detected Registration Country</span>
                <p className="text-base font-bold text-stone-900 dark:text-stone-100 font-mono">
                  {formatCountryName(user.detectedRegistrationCountry) || "Not Detected"}
                </p>
                <span className="text-[10px] text-stone-400 block pt-1">
                  Resolved server-side via local MaxMind GeoLite2 City database.
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] space-y-1">
                <span className="text-stone-400 text-[11px] block">Authoritative Pricing Region</span>
                <p className="text-base font-bold text-violet-600 dark:text-violet-400 font-mono">
                  {hasCapability("users.detail.region.view") ? (user.pricingRegion || "GLOBAL") : "Hidden"}
                </p>
                <span className="text-[10px] text-stone-400 block pt-1">
                  {!hasCapability("users.detail.region.view")
                    ? "Requires users.detail.region.view capability"
                    : user.pricingRegion === "PK"
                    ? "Pakistan (PKR, Rs) Storefront"
                    : user.pricingRegion === "IN"
                    ? "India (INR, ₹) Storefront"
                    : "Global (USD, $) Default Storefront"}
                </span>
              </div>
            </div>

            {/* 5-Step Guided Region Change Wizard */}
            {!hasCapability("users.detail.region.manage") ? (
              <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-[#181824]/60 border border-stone-200 dark:border-[#272732] flex items-center gap-3 text-xs text-stone-400">
                <Lock className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <p className="font-semibold text-zinc-300">Region Modification Restricted</p>
                  <p className="text-[11px] text-stone-500">
                    Modifying student pricing regions requires the <code className="text-violet-400 font-mono">users.detail.region.manage</code> capability (Head Administrator or above).
                  </p>
                </div>
              </div>
            ) : (
              <RegionChangeWizard
                user={user}
                onRegionUpdated={loadUserData}
              />
            )}

            {/* Historical Regional Wallet Eras */}
            <div className="pt-6 border-t border-stone-100 dark:border-[#272732] space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-stone-900 dark:text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-violet-500" />
                    <span>Regional Wallet Eras &amp; Financial History</span>
                  </h4>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Separates current-region transactions from historical currency eras. Past financial records remain immutable.
                  </p>
                </div>
              </div>

              {user.walletEras && user.walletEras.length > 0 ? (
                <div className="space-y-3">
                  {user.walletEras.map((era) => {
                    const isCurrent = !era.closedAt;
                    return (
                      <div
                        key={era.id}
                        className={`p-4 rounded-2xl border text-xs space-y-2 transition-all ${
                          isCurrent
                            ? "bg-violet-950/20 border-violet-500/30"
                            : "bg-zinc-50 dark:bg-[#181824]/60 border-stone-200 dark:border-[#272732]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-stone-900 dark:text-white font-mono">
                              Era #{era.eraNumber}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                isCurrent
                                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                                  : "bg-zinc-800 text-stone-400 border border-zinc-700"
                              }`}
                            >
                              {isCurrent ? "Current Active Era" : "Archived Era"}
                            </span>
                            <span className="text-violet-400 font-mono font-semibold">
                              {era.region === "PK" ? "Pakistan (PK)" : era.region === "IN" ? "India (IN)" : "Global (USD)"} • {era.currency}
                            </span>
                          </div>
                          <span className="text-stone-400 text-[11px]">
                            Opened: {new Date(era.openedAt).toLocaleDateString()}
                            {era.closedAt ? ` • Closed: ${new Date(era.closedAt).toLocaleDateString()}` : " • Present"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between text-stone-400 text-[11px] pt-1 border-t border-stone-200/50 dark:border-[#272732]/60">
                          <span>
                            Closing Balance:{" "}
                            <strong className="text-zinc-200 font-mono">
                              {formatMoney({
                                amountMinor: era.closingBalanceMinor ?? 0,
                                currency: era.currency,
                                context: "detailed",
                              })}
                            </strong>
                          </span>
                          {era.reason && (
                            <span className="italic truncate max-w-md">
                              Reason: {era.reason}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#181824]/60 border border-dashed border-stone-200 dark:border-[#272732] text-center text-xs text-stone-400">
                  Single lifecycle active. No previous regional currency migrations recorded for this account.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: SECURITY */}
      {activeTab === "SECURITY" && (
        <div className="space-y-6">
          {/* Active Devices & Authentication Sessions */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-[#272732]">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-violet-500" />
                  <span>Active Devices &amp; Authentication Sessions ({hasCapability("users.detail.security.device_signals.view") ? (user.sessions?.length || 0) : "Restricted"})</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Live session records with approximate geographical location and device categorization.
                </p>
              </div>

              {hasCapability("users.detail.security.sessions_revoke") && (
                <button
                  onClick={handleForceLogout}
                  className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Terminate All Sessions</span>
                </button>
              )}
            </div>

            {!hasCapability("users.detail.security.device_signals.view") ? (
              <div className="py-8 text-center text-xs text-stone-400">
                You do not have permission to inspect active device sessions. (Requires <code className="text-violet-400">users.detail.security.device_signals.view</code>)
              </div>
            ) : (!user.sessions || user.sessions.length === 0) ? (
              <div className="py-8 text-center text-xs text-stone-400">
                No active device sessions registered for this account.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-[#272732]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-[#181824] border-b border-stone-200 dark:border-[#272732] text-stone-400 uppercase font-mono text-[10px]">
                    <tr>
                      <th className="py-3 px-3">Device / Browser</th>
                      <th className="py-3 px-3">Location (GeoIP)</th>
                      <th className="py-3 px-3">IP Address</th>
                      <th className="py-3 px-3">Last Active</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#272732]">
                    {user.sessions.map((sess) => {
                      const isRevoked = Boolean(sess.revokedAt);
                      return (
                        <tr key={sess.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/50 transition-colors">
                          <td className="py-3 px-3 font-semibold text-stone-800 dark:text-stone-200">
                            {sess.browserFamily || "Unknown"} on {sess.osFamily || "Unknown"} ({sess.deviceCategory || "Desktop"})
                          </td>
                          <td className="py-3 px-3 text-stone-600 dark:text-stone-300">
                            {sess.city ? `${sess.city}, ` : ""}{sess.countryName || "Location Unavailable"}
                          </td>
                          <td className="py-3 px-3 font-mono text-stone-500 text-[11px]">
                            {sess.ipAddress || "Hidden"}
                          </td>
                          <td className="py-3 px-3 font-mono text-stone-500 text-[11px]">
                            {new Date(sess.lastSeenAt).toLocaleString()}
                          </td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              !isRevoked
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                                : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400"
                            }`}>
                              {isRevoked ? "Revoked" : "Active"}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            {!isRevoked && hasCapability("users.detail.security.sessions_revoke") && (
                              <button
                                onClick={() => handleRevokeSession(sess.id)}
                                className="px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 dark:text-rose-400 text-[10px] font-semibold transition-colors cursor-pointer"
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Reset Password Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Key className="w-4 h-4 text-amber-500" />
              <span>Administrative Password Reset</span>
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Manually resets the user&apos;s password. Automatically forces a logout across all existing sessions.
            </p>
            <form onSubmit={handleResetPassword} className="space-y-3 pt-1">
              <div className="flex items-center gap-3">
                <input
                  type="password"
                  placeholder="Enter new secure password (min 6 characters)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="flex-1 max-w-md bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs"
                />
                <button
                  type="submit"
                  disabled={isResettingPassword}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isResettingPassword ? "Resetting..." : "Reset Password"}
                </button>
              </div>
            </form>
          </div>

          {/* Account Actions Audit Trail */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Shield className="w-4 h-4 text-violet-500" />
                <span>Account Actions &amp; Security History ({user.accountActions?.length || 0})</span>
              </h3>
              <span className="text-xs text-stone-400 font-mono">Immutable Audit Trail</span>
            </div>

            {(!user.accountActions || user.accountActions.length === 0) ? (
              <div className="py-8 text-center text-xs text-stone-400">
                No specific account actions recorded yet for this user.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-[#272732]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 dark:bg-[#181824] border-b border-stone-200 dark:border-[#272732] text-stone-400 uppercase font-mono text-[10px]">
                    <tr>
                      <th className="py-3 px-3">Action</th>
                      <th className="py-3 px-3">Reason / Details</th>
                      <th className="py-3 px-3">Timestamp</th>
                      <th className="py-3 px-3 font-mono">Actor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-[#272732]">
                    {user.accountActions.map((act) => (
                      <tr key={act.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/50">
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold bg-zinc-100 dark:bg-[#181824] text-stone-700 dark:text-stone-300">
                            {act.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-stone-700 dark:text-stone-300">
                          {act.reason || <span className="text-stone-400 italic">No notes</span>}
                        </td>
                        <td className="py-2.5 px-3 text-stone-500 font-mono text-[11px]">
                          {new Date(act.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-stone-500 font-mono text-[10px]">
                          {act.performedByAdminId ? `Admin (${act.performedByAdminId.slice(0, 8)})` : "System"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: ADMIN ACTIONS */}
      {activeTab === "ADMIN_ACTIONS" && (
        <div className="space-y-6">
          {/* Staff Roster Guidance Card */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-3">
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Shield className="w-4 h-4 text-violet-500" />
              <span>Platform Access & Staff Roles</span>
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Staff roles, branches, and granular permission overrides are governed authoritatively in the{" "}
              <Link href="/admin/platform-team" className="text-violet-500 hover:text-violet-400 font-semibold underline underline-offset-2">
                Staff &amp; Permissions
              </Link>{" "}
              control center. Learner accounts cannot be elevated to staff directly from student administration.
            </p>
          </div>

          {/* Danger Zone: Permanent Account Deletion */}
          <div className="p-6 rounded-3xl bg-rose-50/60 border border-rose-200 dark:bg-rose-950/20 dark:border-rose-900/40 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-rose-200 dark:border-rose-900/30">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4" />
                <span>Danger Zone</span>
              </div>
              <span className="text-[10px] text-rose-600 dark:text-rose-400 font-mono font-semibold uppercase bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-900/40">
                Irreversible Action
              </span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <h4 className="font-semibold text-stone-900 dark:text-stone-100 text-sm">
                  Permanently Delete User Account
                </h4>
                <p className="text-stone-600 dark:text-stone-400 max-w-xl text-[11px] leading-relaxed">
                  Permanently removes this user account, all course enrollments, lecture progress records, personal notes, bookmarks, and verification tokens. Financial transactions remain preserved with anonymized references.
                </p>
              </div>

              {user.role === "SUPER_ADMIN" ? (
                <div className="flex items-center gap-2 px-4 py-2.5 bg-zinc-800/80 text-stone-400 text-xs font-semibold rounded-xl border border-zinc-700">
                  <Shield className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Platform Owner Protected — Cannot be deleted</span>
                </div>
              ) : !hasCapability("users.detail.security.delete_account") ? (
                <div className="flex items-center gap-2 px-4 py-2.5 bg-zinc-800/80 text-stone-400 text-xs font-semibold rounded-xl border border-zinc-700">
                  <Lock className="w-4 h-4 text-stone-500 shrink-0" />
                  <span>Requires Founder authority (users.detail.security.delete_account)</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteEmailInput("");
                    setDeleteTokenInput("");
                    setDeleteError(null);
                    setIsDeleteModalOpen(true);
                  }}
                  className="px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Permanently Delete Account</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 8: DIAGNOSTICS (Explain Access & Price) */}
      {activeTab === "DIAGNOSTICS" && (
        <div className="space-y-6">
          {/* Explain Course Access */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-500" />
                  <span>Explain Course Access (Server-Authoritative)</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Evaluates the server-authoritative resolver for this student against any curriculum course.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <select
                value={diagCourseId}
                onChange={(e) => setDiagCourseId(e.target.value)}
                className="flex-1 bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-medium"
              >
                <option value="">-- Select Course to Test Access --</option>
                {coursesList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>

              <button
                onClick={handleExplainAccess}
                disabled={!diagCourseId || isExplainingAccess}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isExplainingAccess ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Evaluating...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Explain Access</span>
                  </>
                )}
              </button>
            </div>

            {accessDiagnosticResult && (
              <div className="mt-4 p-4 rounded-2xl bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] space-y-3 text-xs">
                {accessDiagnosticResult.error ? (
                  <div className="text-rose-500 font-semibold">{accessDiagnosticResult.error}</div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-stone-900 dark:text-stone-100">Access Decision:</span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold uppercase ${
                            accessDiagnosticResult.access?.hasAccess
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-300 dark:border-rose-800"
                          }`}
                        >
                          {accessDiagnosticResult.access?.hasAccess ? "ACCESS GRANTED" : "ACCESS DENIED"}
                        </span>
                      </div>
                      <span className="font-mono text-stone-500 text-[11px]">
                        Type: {accessDiagnosticResult.access?.accessType || "NONE"}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732]">
                      <p className="font-semibold text-stone-800 dark:text-stone-200">
                        {accessDiagnosticResult.access?.reason || "No reason specified."}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[11px]">
                      <div className="p-2 rounded-lg bg-zinc-100 dark:bg-[#12121a]">
                        <span className="text-stone-500 block">Can Stream</span>
                        <span className={accessDiagnosticResult.access?.canStream ? "text-emerald-500 font-bold" : "text-rose-500"}>
                          {accessDiagnosticResult.access?.canStream ? "YES" : "NO"}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-100 dark:bg-[#12121a]">
                        <span className="text-stone-500 block">Direct Purchase</span>
                        <span className={accessDiagnosticResult.access?.isDirectPurchase ? "text-emerald-500 font-bold" : "text-stone-400"}>
                          {accessDiagnosticResult.access?.isDirectPurchase ? "YES" : "NO"}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-100 dark:bg-[#12121a]">
                        <span className="text-stone-500 block">Tier Included</span>
                        <span className={accessDiagnosticResult.access?.isMembershipIncluded ? "text-emerald-500 font-bold" : "text-stone-400"}>
                          {accessDiagnosticResult.access?.isMembershipIncluded ? "YES" : "NO"}
                        </span>
                      </div>
                      <div className="p-2 rounded-lg bg-zinc-100 dark:bg-[#12121a]">
                        <span className="text-stone-500 block">Trial Active</span>
                        <span className={accessDiagnosticResult.access?.isTrialActive ? "text-amber-500 font-bold" : "text-stone-400"}>
                          {accessDiagnosticResult.access?.isTrialActive ? "YES" : "NO"}
                        </span>
                      </div>
                    </div>

                    {(accessDiagnosticResult.accessSource || accessDiagnosticResult.access?.accessSource) && (
                      <div className="p-2.5 rounded-xl bg-violet-950/20 border border-violet-700/30 flex items-center justify-between text-[11px] font-mono">
                        <span className="text-stone-400">Canonical Entitlement Source:</span>
                        <span className="font-bold text-violet-300">
                          {accessDiagnosticResult.accessSource || accessDiagnosticResult.access?.accessSource}
                        </span>
                        {accessDiagnosticResult.accessExpiresAt && (
                          <span className="text-stone-500">
                            (Expires: {new Date(accessDiagnosticResult.accessExpiresAt).toLocaleDateString()})
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Explain Regional Price */}
          <div className="p-6 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-[#272732]">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-emerald-500" />
                  <span>Explain Regional Price (Server-Authoritative)</span>
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Simulates currency, regional overrides, and checkout price for this student.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={diagPriceCourseId}
                onChange={(e) => setDiagPriceCourseId(e.target.value)}
                className="bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-medium"
              >
                <option value="">-- Select Course --</option>
                {coursesList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>

              <select
                value={diagRegionOverride}
                onChange={(e) => setDiagRegionOverride(e.target.value)}
                className="bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-xs text-stone-900 dark:text-stone-100 font-medium"
              >
                <option value="">Auto (Student&apos;s Region: {user.pricingRegion || "GLOBAL"})</option>
                <option value="GLOBAL">Force GLOBAL (USD)</option>
                <option value="PK">Force PK (PKR)</option>
                <option value="IN">Force IN (INR)</option>
              </select>

              <button
                onClick={handleExplainPrice}
                disabled={!diagPriceCourseId || isExplainingPrice}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {isExplainingPrice ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Evaluating...</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>Explain Price</span>
                  </>
                )}
              </button>
            </div>

            {priceDiagnosticResult && (
              <div className="mt-4 p-4 rounded-2xl bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] space-y-3 text-xs">
                {priceDiagnosticResult.error ? (
                  <div className="text-rose-500 font-semibold">{priceDiagnosticResult.error}</div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732]">
                      <span className="text-[11px] text-stone-500 uppercase font-mono block">Effective Price</span>
                      <span className="text-lg font-black font-mono text-emerald-500 mt-1 block">
                        {priceDiagnosticResult.pricing?.formattedPrice}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732]">
                      <span className="text-[11px] text-stone-500 uppercase font-mono block">Currency</span>
                      <span className="text-base font-bold font-mono text-stone-900 dark:text-stone-100 mt-1 block">
                        {priceDiagnosticResult.pricing?.effectiveCurrency}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732]">
                      <span className="text-[11px] text-stone-500 uppercase font-mono block">Resolved Region</span>
                      <span className="text-base font-bold font-mono text-stone-900 dark:text-stone-100 mt-1 block">
                        {priceDiagnosticResult.effectiveRegion}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732]">
                      <span className="text-[11px] text-stone-500 uppercase font-mono block">Override Active</span>
                      <span className={`text-base font-bold font-mono mt-1 block ${priceDiagnosticResult.pricing?.isOverrideApplied ? "text-violet-400" : "text-stone-400"}`}>
                        {priceDiagnosticResult.pricing?.isOverrideApplied ? "YES" : "NO"}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ALL MODALS (100% PRESERVED CONTRACTS)                         */}
      {/* ============================================================== */}

      {/* Grant Course Access Modal */}
      <Modal
        isOpen={isGrantModalOpen}
        onClose={() => setIsGrantModalOpen(false)}
        title="Grant Course Access"
      >
        <form onSubmit={handleGrantCourse} className="space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Select Course
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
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
              <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
                Access Duration (Days)
              </label>
              <input
                type="number"
                value={grantDurationDays}
                onChange={(e) => setGrantDurationDays(Number(e.target.value))}
                disabled={grantIsUnlimited}
                min={1}
                max={3650}
                className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] disabled:opacity-40 rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 transition-colors"
              />
            </div>

            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 cursor-pointer select-none text-stone-700 dark:text-stone-300">
                <input
                  type="checkbox"
                  checked={grantIsUnlimited}
                  onChange={(e) => setGrantIsUnlimited(e.target.checked)}
                  className="rounded border-zinc-400 text-amber-500 focus:ring-amber-500"
                />
                <span>Unlimited (No Expiry)</span>
              </label>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-[#181824]/70 border border-stone-200 dark:border-[#272732] space-y-1">
            <label className="flex items-center gap-2 cursor-pointer select-none text-stone-800 dark:text-stone-200 font-medium">
              <input
                type="checkbox"
                checked={grantConsumesFreeSlot}
                onChange={(e) => setGrantConsumesFreeSlot(e.target.checked)}
                className="rounded border-zinc-400 text-amber-500 focus:ring-amber-500"
              />
              <span>Deduct from student&apos;s subscription free course allowance</span>
            </label>
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Internal Admin Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Complimentary access granted per support agreement"
              value={grantNotes}
              onChange={(e) => setGrantNotes(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsGrantModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isGranting}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-xs"
            >
              {isGranting ? "Granting..." : "Confirm Grant Access"}
            </button>
          </div>
        </form>
      </Modal>

      {/* 5.0 Course Access Revocation Modal */}
      {revokeTarget && (
        <Modal
          isOpen={!!revokeTarget}
          onClose={() => setRevokeTarget(null)}
          title={`Revoke Access: ${revokeTarget.course?.title || "Course"}`}
          description={`Revoking access will immediately disable video playback and catalog access for ${user.name || user.email}.`}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl space-y-1.5 text-stone-700 dark:text-stone-300">
              <div className="flex justify-between">
                <span className="text-stone-500 font-mono">Course:</span>
                <span className="font-semibold text-stone-900 dark:text-white">{revokeTarget.course?.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500 font-mono">Enrollment Type:</span>
                <span className="font-mono">{revokeTarget.enrollmentType}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-500 font-mono">Consumed Allowance:</span>
                <span className="font-mono">{revokeTarget.consumesFreeSlot ? "Yes (1 Credit)" : "No"}</span>
              </div>
            </div>

            <div>
              <label className="block text-stone-600 dark:text-stone-400 font-semibold mb-1 uppercase text-[11px]">
                Revocation Reason *
              </label>
              <select
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs"
              >
                <option value="Administrative revocation">Administrative revocation</option>
                <option value="Course refund / payment reversed">Course refund / payment reversed</option>
                <option value="Student requested cancellation">Student requested cancellation</option>
                <option value="Accidental grant">Accidental grant</option>
                <option value="Policy violation / security breach">Policy violation / security breach</option>
                <option value="Other">Other / custom</option>
              </select>
            </div>

            <div>
              <label className="block text-stone-600 dark:text-stone-400 font-semibold mb-1 uppercase text-[11px]">
                Admin Notes (Optional)
              </label>
              <input
                type="text"
                value={revokeNotes}
                onChange={(e) => setRevokeNotes(e.target.value)}
                placeholder="Optional explanation for internal audit trail..."
                className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs"
              />
            </div>

            {Boolean(revokeTarget.consumesFreeSlot || revokeTarget.enrollmentType === "FREE_ALLOWANCE") && (
              <label className="flex items-center gap-2 p-3 bg-violet-50 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800/40 rounded-xl text-violet-800 dark:text-violet-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={revokeRestoreAllowance}
                  onChange={(e) => setRevokeRestoreAllowance(e.target.checked)}
                  className="rounded border-zinc-400 dark:border-[#272732] bg-white dark:bg-[#12121a] text-violet-600 focus:ring-violet-500 w-4 h-4"
                />
                <span className="text-xs">
                  <strong>Restore consumed allowance credit ({revokeTarget.allowanceCost || 1} credit{(revokeTarget.allowanceCost || 1) > 1 ? "s" : ""})</strong> to student&apos;s active subscription quota
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200 dark:border-[#272732]">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                disabled={isRevoking}
                className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRevoke}
                disabled={isRevoking}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-rose-950/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isRevoking && <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                <span>Confirm Revocation</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Adjust Loyalty Points Modal */}
      <Modal
        isOpen={isAdjustPointsModalOpen}
        onClose={() => setIsAdjustPointsModalOpen(false)}
        title="Adjust Loyalty Points"
      >
        <form onSubmit={handleAdjustPoints} className="space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Points Adjustment (+/- Delta)
            </label>
            <input
              type="number"
              value={adjustPointsDelta}
              onChange={(e) => setAdjustPointsDelta(Number(e.target.value))}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Reason / Internal Audit Log
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Compensation for platform issue"
              value={adjustPointsReason}
              onChange={(e) => setAdjustPointsReason(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsAdjustPointsModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingAdjustPoints}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-xs"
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
        title="Reject Account Application"
      >
        <form onSubmit={handleConfirmReject} className="space-y-4 text-xs">
          <p className="text-stone-600 dark:text-stone-400">
            Rejecting will block this user from accessing the platform. An email notification will be dispatched.
          </p>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Rejection Reason (Visible to Student)
            </label>
            <textarea
              required
              rows={3}
              value={rejectionReasonInput}
              onChange={(e) => setRejectionReasonInput(e.target.value)}
              placeholder="e.g. Application did not meet admission requirements."
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsRejectModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingReject}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-xs"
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
          <p className="text-stone-600 dark:text-stone-400">
            Suspending will immediately terminate all active sessions and block access until lifted.
          </p>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Suspension Reason
            </label>
            <textarea
              required
              rows={3}
              value={suspensionReasonInput}
              onChange={(e) => setSuspensionReasonInput(e.target.value)}
              placeholder="e.g. Terms of Service violation under investigation."
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsSuspendModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingSuspend}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-xs"
            >
              {isSubmittingSuspend ? "Suspending..." : "Confirm Suspension"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Permanent Delete Modal (Two-Field Verification) */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Permanently Delete User Account"
      >
        <form onSubmit={handleConfirmPermanentDelete} className="space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/40 text-rose-300 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>DANGER: This action is permanent and irreversible</span>
            </p>
            <p className="text-[11px] text-rose-400/90 leading-relaxed">
              All user enrollments, progress, notes, bookmarks, sessions, and credentials will be permanently erased. Financial ledger records will be preserved anonymously for tax/audit integrity.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-stone-700 dark:text-stone-300 font-semibold">
              Step 1: Type the target user&apos;s exact email address:
            </label>
            <div className="p-2 rounded-lg bg-zinc-100 dark:bg-[#181824] font-mono text-stone-800 dark:text-stone-200 text-xs font-bold select-all border border-stone-200 dark:border-[#272732]">
              {user.email}
            </div>
            <input
              type="email"
              required
              value={deleteEmailInput}
              onChange={(e) => setDeleteEmailInput(e.target.value)}
              placeholder="Type user email to match"
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono text-xs focus:ring-1 focus:ring-rose-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-stone-700 dark:text-stone-300 font-semibold">
              Step 2: Type <span className="font-mono text-rose-400 font-bold">DELETE</span> in uppercase to confirm:
            </label>
            <input
              type="text"
              required
              value={deleteTokenInput}
              onChange={(e) => setDeleteTokenInput(e.target.value)}
              placeholder="Type DELETE"
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono text-xs focus:ring-1 focus:ring-rose-500"
            />
          </div>

          {deleteError && (
            <p className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800/60 text-rose-300 text-xs font-medium">
              {deleteError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-stone-200 dark:border-[#272732]">
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isSubmittingDelete ||
                deleteEmailInput.trim().toLowerCase() !== (user.email || "").toLowerCase() ||
                deleteTokenInput.trim() !== "DELETE"
              }
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-30 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-xs transition-opacity cursor-pointer"
            >
              {isSubmittingDelete ? "Permanently Deleting..." : "Permanently Delete"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Funds to Wallet Modal */}
      <Modal
        isOpen={isAddFundsModalOpen}
        onClose={() => setIsAddFundsModalOpen(false)}
        title="Credit Funds to Student Wallet"
      >
        <form onSubmit={handleAddFunds} className="space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Amount ({userWalletCurrency})
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={addFundsAmount}
              onChange={(e) => setAddFundsAmount(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Reason / Ledger Description <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Verified manual bank transfer top-up"
              value={addFundsReason}
              onChange={(e) => setAddFundsReason(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Reference / Proof Identifier (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. TXN-893021 / Bank slip ref"
              value={addFundsRef}
              onChange={(e) => setAddFundsRef(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
            />
          </div>

          {walletError && (
            <p className="text-rose-600 dark:text-rose-400 font-medium">{walletError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsAddFundsModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingAddFunds}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-xs"
            >
              {isSubmittingAddFunds ? "Crediting..." : "Confirm Credit"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Debit Funds from Wallet Modal */}
      <Modal
        isOpen={isDebitFundsModalOpen}
        onClose={() => setIsDebitFundsModalOpen(false)}
        title="Debit Funds from Student Wallet"
      >
        <form onSubmit={handleDebitFunds} className="space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Amount ({userWalletCurrency})
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={debitFundsAmount}
              onChange={(e) => setDebitFundsAmount(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-400 font-medium mb-1">
              Reason / Ledger Description <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Administrative balance adjustment"
              value={debitFundsReason}
              onChange={(e) => setDebitFundsReason(e.target.value)}
              className="w-full bg-zinc-50 dark:bg-[#181824] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
            />
          </div>

          {walletError && (
            <p className="text-rose-600 dark:text-rose-400 font-medium">{walletError}</p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsDebitFundsModalOpen(false)}
              className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-stone-700 dark:bg-[#181824] dark:hover:bg-zinc-700 dark:text-stone-300 rounded-xl font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingDebitFunds}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-xs"
            >
              {isSubmittingDebitFunds ? "Debiting..." : "Confirm Debit"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Force Logout Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isForceLogoutConfirmOpen}
        onClose={() => setIsForceLogoutConfirmOpen(false)}
        onConfirm={executeForceLogout}
        title="Force Logout All Sessions"
        description={`Are you sure you want to force logout ${user?.name || user?.email}? This increments the session version and immediately invalidates all active login tokens and devices for this account.`}
        confirmLabel="Force Logout"
        isDestructive={true}
        isLoading={isForcingLogout}
      />

      {/* Revoke Session Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(sessionToRevoke)}
        onClose={() => setSessionToRevoke(null)}
        onConfirm={executeRevokeSession}
        title="Revoke Device Session"
        description="Are you sure you want to revoke this specific device session? The student will be signed out on that device immediately."
        confirmLabel="Revoke Session"
        isDestructive={true}
        isLoading={isRevokingSession}
      />
    </div>
  );
}

function RegionChangeWizard({
  user,
  onRegionUpdated,
}: {
  user: UserDetail;
  onRegionUpdated: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const currentRegion = user.pricingRegion || "GLOBAL";
  const [targetRegion, setTargetRegion] = useState<string>(
    currentRegion === "PK" ? "GLOBAL" : "PK"
  );
  const [reasonCategory, setReasonCategory] = useState<string>("Student relocated");
  const [reasonDetails, setReasonDetails] = useState<string>("");
  const [ticketRef, setTicketRef] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    oldRegion: string;
    newRegion: string;
    oldCurrency: string;
    newCurrency: string;
    balanceFormatted: string;
  } | null>(null);

  const currentCurrency =
    user.walletCurrency ||
    (currentRegion === "PK" ? "PKR" : currentRegion === "IN" ? "INR" : "USD");
  const currentBalance = user.walletBalanceMinor || 0;

  // Eligibility Checks
  const isBalanceZero = currentBalance === 0;
  const pendingTopup = (user.payments || []).find(
    (p: any) =>
      ["WALLET_TOP_UP", "WALLET_CREDIT"].includes(p.purpose) &&
      ["PENDING", "AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"].includes(p.status)
  );
  const isTopupSettled = !pendingTopup;
  const isTargetDifferent = targetRegion !== currentRegion;
  const isEligible = isBalanceZero && isTopupSettled && isTargetDifferent;

  const getRegionName = (reg: string) => {
    if (reg === "PK") return "Pakistan (PK)";
    if (reg === "IN") return "India (IN)";
    return "United States & Global (GLOBAL)";
  };

  const getRegionCurrency = (reg: string) => {
    if (reg === "PK") return "PKR";
    if (reg === "IN") return "INR";
    return "USD";
  };

  const handleApplyChange = async () => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const fullReason =
        reasonCategory === "Other"
          ? reasonDetails.trim()
          : `${reasonCategory}${reasonDetails.trim() ? `: ${reasonDetails.trim()}` : ""}`;

      if (!fullReason.trim()) {
        setErrorMsg("A specific reason note is required.");
        setIsSubmitting(false);
        return;
      }

      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pricingRegion: targetRegion,
          reason: fullReason,
          supportTicketRef: ticketRef.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to update pricing region.");
        setIsSubmitting(false);
        return;
      }

      setSuccessInfo({
        oldRegion: currentRegion,
        newRegion: targetRegion,
        oldCurrency: currentCurrency,
        newCurrency: getRegionCurrency(targetRegion),
        balanceFormatted: formatMoney({
          amountMinor: 0,
          currency: getRegionCurrency(targetRegion),
          context: "detailed",
        }),
      });
      setStep(6);
      onRegionUpdated();
    } catch (err: any) {
      setErrorMsg(err.message || "Network error while saving region.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setTargetRegion(currentRegion === "PK" ? "GLOBAL" : "PK");
    setReasonCategory("Student relocated");
    setReasonDetails("");
    setTicketRef("");
    setErrorMsg(null);
    setSuccessInfo(null);
  };

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-[#272732] bg-zinc-50/50 dark:bg-[#181824]/40 p-5 space-y-5">
      {/* Wizard Header Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 dark:border-[#272732] pb-3">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-violet-400" />
            <span>Guided Region Change Wizard</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-400 border border-violet-500/20">
              {step === 6 ? "Completed" : `Step ${step} of 5`}
            </span>
          </h4>
        </div>
        {step > 1 && step < 6 && (
          <button
            type="button"
            onClick={resetWizard}
            className="text-[11px] text-stone-400 hover:text-zinc-200 underline cursor-pointer"
          >
            Cancel Wizard
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: Current Region Overview */}
      {step === 1 && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] space-y-2">
            <span className="text-stone-400 text-[11px] font-medium block">
              Step 1: Current Region &amp; Wallet Verification
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <span className="text-stone-500 block text-[10px] uppercase">Current Region</span>
                <span className="font-bold text-stone-900 dark:text-white text-sm">
                  {getRegionName(currentRegion)}
                </span>
              </div>
              <div>
                <span className="text-stone-500 block text-[10px] uppercase">Currency</span>
                <span className="font-bold text-stone-900 dark:text-white text-sm font-mono">
                  {currentCurrency}
                </span>
              </div>
              <div>
                <span className="text-stone-500 block text-[10px] uppercase">Wallet Balance</span>
                <span
                  className={`font-bold text-sm font-mono ${
                    currentBalance === 0 ? "text-emerald-400" : "text-amber-400"
                  }`}
                >
                  {formatMoney({
                    amountMinor: currentBalance,
                    currency: currentCurrency,
                    context: "detailed",
                  })}
                </span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              Continue to Select Destination →
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Select Requested Region */}
      {step === 2 && (
        <div className="space-y-4 text-xs">
          <div className="space-y-2">
            <span className="text-stone-400 text-[11px] font-medium block">
              Step 2: Select Requested Destination Region
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { code: "GLOBAL", name: "United States & Global", currency: "USD", symbol: "$" },
                { code: "PK", name: "Pakistan", currency: "PKR", symbol: "Rs" },
                { code: "IN", name: "India", currency: "INR", symbol: "₹" },
              ].map((dest) => {
                const isCurrent = dest.code === currentRegion;
                const isSelected = targetRegion === dest.code;
                return (
                  <button
                    key={dest.code}
                    type="button"
                    disabled={isCurrent}
                    onClick={() => setTargetRegion(dest.code)}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isCurrent
                        ? "opacity-50 border-stone-200 dark:border-[#272732] bg-zinc-100 dark:bg-[#12121a] cursor-not-allowed"
                        : isSelected
                        ? "border-violet-500 bg-violet-500/10 shadow-sm"
                        : "border-stone-200 dark:border-[#272732] hover:border-zinc-300 dark:hover:border-zinc-700 bg-white dark:bg-[#12121a]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-900 dark:text-white text-xs">
                        {dest.name}
                      </span>
                      <span className="font-mono text-[10px] text-stone-400">
                        {dest.currency} ({dest.symbol})
                      </span>
                    </div>
                    {isCurrent && (
                      <span className="text-[10px] text-amber-500 font-semibold block mt-1">
                        Current Region (Cannot Select)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-[#181824] dark:hover:bg-zinc-700 text-zinc-300 font-semibold text-xs rounded-xl"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={!isTargetDifferent}
              onClick={() => setStep(3)}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-xs cursor-pointer"
            >
              Check Financial Eligibility →
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Financial Eligibility Verification */}
      {step === 3 && (
        <div className="space-y-4 text-xs">
          <div className="space-y-2">
            <span className="text-stone-400 text-[11px] font-medium block">
              Step 3: Authoritative Financial Eligibility Checks
            </span>
            <div className="space-y-2.5">
              {/* Check 1: Zero Balance */}
              <div
                className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                  isBalanceZero
                    ? "bg-emerald-500/5 border-emerald-500/20 text-emerald-400"
                    : "bg-rose-500/5 border-rose-500/20 text-rose-400"
                }`}
              >
                {isBalanceZero ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                )}
                <div>
                  <span className="font-bold block">
                    {isBalanceZero
                      ? "Wallet balance is settled at exactly zero (0.00)"
                      : `Wallet balance is non-zero: ${formatMoney({ amountMinor: currentBalance, currency: currentCurrency, context: "detailed" })}`}
                  </span>
                  <span className="text-[11px] text-stone-400 block mt-0.5">
                    {isBalanceZero
                      ? "Zero conversion risk: no funds will be stranded or auto-converted."
                      : "Platform security invariant: zero automated FX conversion is permitted. The student must consume or settle remaining funds prior to migration."}
                  </span>
                </div>
              </div>

              {/* Check 2: No Pending Top-Ups */}
              <div
                className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                  isTopupSettled
                    ? "bg-emerald-500/5 border-emerald-500/20 text-emerald-400"
                    : "bg-rose-500/5 border-rose-500/20 text-rose-400"
                }`}
              >
                {isTopupSettled ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                )}
                <div>
                  <span className="font-bold block">
                    {isTopupSettled
                      ? "No pending top-up requests or unposted credits"
                      : `Pending top-up request detected (${pendingTopup?.orderNumber || "Pending"})`}
                  </span>
                  <span className="text-[11px] text-stone-400 block mt-0.5">
                    {isTopupSettled
                      ? "No active manual bank transfers or crypto intents pending verification."
                      : "Unsettled top-up requests must be approved, voided, or cancelled prior to changing regions."}
                  </span>
                </div>
              </div>

              {/* Check 3: Staff Authorization */}
              <div className="p-3 rounded-xl border bg-emerald-500/5 border-emerald-500/20 text-emerald-400 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <span className="font-bold block">Administrator Authorization Verified</span>
                  <span className="text-[11px] text-stone-400 block mt-0.5">
                    Staff account has permission to adjust regional purchasing configurations.
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-[#181824] dark:hover:bg-zinc-700 text-zinc-300 font-semibold text-xs rounded-xl"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={!isEligible}
              onClick={() => setStep(4)}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-xs cursor-pointer"
            >
              Proceed to Reason Documentation →
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Structured Reason Documentation */}
      {step === 4 && (
        <div className="space-y-4 text-xs">
          <div className="space-y-3">
            <span className="text-stone-400 text-[11px] font-medium block">
              Step 4: Mandatory Compliance Reason &amp; Audit Trail
            </span>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-semibold mb-1">
                Reason Classification <span className="text-rose-500">*</span>
              </label>
              <select
                value={reasonCategory}
                onChange={(e) => setReasonCategory(e.target.value)}
                className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100"
              >
                <option value="Student relocated">Student relocated internationally</option>
                <option value="Incorrect initial region">Incorrect initial region / registration correction</option>
                <option value="Regional verification completed">Regional residency documents verified</option>
                <option value="Administrative correction">Administrative compliance correction</option>
                <option value="Other">Other (provide specific notes below)</option>
              </select>
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-semibold mb-1">
                Detailed Notes {reasonCategory === "Other" && <span className="text-rose-500">*</span>}
              </label>
              <textarea
                rows={2}
                value={reasonDetails}
                onChange={(e) => setReasonDetails(e.target.value)}
                placeholder="e.g. Student submitted proof of residency in target country; verified by support team."
                className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 text-xs"
              />
            </div>

            <div>
              <label className="block text-stone-500 dark:text-stone-400 font-semibold mb-1">
                Associated Support Ticket Reference (Optional)
              </label>
              <input
                type="text"
                value={ticketRef}
                onChange={(e) => setTicketRef(e.target.value)}
                placeholder="e.g. #XT8R7H or XT8R7H"
                className="w-full bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-xl px-3 py-2 text-stone-900 dark:text-stone-100 font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-[#181824] dark:hover:bg-zinc-700 text-zinc-300 font-semibold text-xs rounded-xl"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={reasonCategory === "Other" && !reasonDetails.trim()}
              onClick={() => setStep(5)}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl shadow-xs cursor-pointer"
            >
              Review Final Confirmation →
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Final Confirmation */}
      {step === 5 && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-violet-500/5 border border-violet-500/20 space-y-3">
            <span className="text-violet-400 text-xs font-bold block uppercase tracking-wider">
              Step 5: Review &amp; Apply Region Migration
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-zinc-900/60 border border-zinc-800">
                <span className="text-stone-500 block text-[10px] uppercase">Student</span>
                <span className="font-semibold text-zinc-100">
                  {user.name || "Student"} ({user.email})
                </span>
              </div>
              <div className="p-3 rounded-lg bg-zinc-900/60 border border-zinc-800">
                <span className="text-stone-500 block text-[10px] uppercase">Migration Path</span>
                <span className="font-semibold text-zinc-100 font-mono">
                  {currentRegion} ({currentCurrency}) → {targetRegion} ({getRegionCurrency(targetRegion)})
                </span>
              </div>
              <div className="p-3 rounded-lg bg-zinc-900/60 border border-zinc-800">
                <span className="text-stone-500 block text-[10px] uppercase">New Wallet Currency &amp; Balance</span>
                <span className="font-semibold text-emerald-400 font-mono">
                  {formatMoney({
                    amountMinor: 0,
                    currency: getRegionCurrency(targetRegion),
                    context: "detailed",
                  })}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-zinc-900/60 border border-zinc-800">
                <span className="text-stone-500 block text-[10px] uppercase">Historical Ledger Eras</span>
                <span className="font-semibold text-zinc-300">
                  Past {currentCurrency} transactions permanently archived in previous Era
                </span>
              </div>
            </div>

            <p className="text-[11px] text-stone-400">
              Future course catalog pricing, memberships, and manual top-up intents will be strictly denominated in{" "}
              <strong className="text-zinc-200">{getRegionCurrency(targetRegion)}</strong>.
            </p>
          </div>

          <div className="flex justify-between pt-2">
            <button
              type="button"
              onClick={() => setStep(4)}
              className="px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 dark:bg-[#181824] dark:hover:bg-zinc-700 text-zinc-300 font-semibold text-xs rounded-xl"
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleApplyChange}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {isSubmitting ? "Applying Migration..." : "Confirm & Apply Region Change"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 6: Success Screen (PART 025) */}
      {step === 6 && successInfo && (
        <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-3 text-center sm:text-left">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5" />
            <span>Region updated successfully.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
            <div className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800">
              <span className="text-stone-500 block text-[10px] uppercase">Region</span>
              <span className="font-semibold text-zinc-200">
                {getRegionName(successInfo.oldRegion)} → {getRegionName(successInfo.newRegion)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800">
              <span className="text-stone-500 block text-[10px] uppercase">Wallet Currency</span>
              <span className="font-semibold text-zinc-200 font-mono">
                {successInfo.oldCurrency} → {successInfo.newCurrency}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800">
              <span className="text-stone-500 block text-[10px] uppercase">Current Balance</span>
              <span className="font-semibold text-emerald-400 font-mono">
                {successInfo.balanceFormatted}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800">
              <span className="text-stone-500 block text-[10px] uppercase">Ledger Era</span>
              <span className="font-semibold text-zinc-300">
                Historical {successInfo.oldCurrency} transactions remain archived.
              </span>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={resetWizard}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold text-xs rounded-xl"
            >
              Done / Return to Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
