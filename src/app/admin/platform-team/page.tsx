"use client";

import React, { useState, useEffect } from "react";
import {
  Users,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Sliders,
  Check,
  X,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Search,
  RotateCcw,
  Info,
  UserX,
  Clock,
  Building,
  ArrowRight,
  Shield,
  Activity,
  AlertCircle,
  Laptop,
  Eye,
  UserCheck,
  Filter,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Staff360Drawer } from "@/components/admin/Staff360Drawer";
import { CustomRoleBuilderModal } from "@/components/admin/CustomRoleBuilderModal";
import { ApprovalCenter } from "@/components/admin/ApprovalCenter";
import { BreakGlassBanner } from "@/components/admin/BreakGlassBanner";
import { BranchCeilingModal } from "@/components/admin/BranchCeilingModal";
import { FRIENDLY_PERMISSION_CATEGORIES } from "@/lib/permissions/friendly-sections";

// -----------------------------------------------------------------------------
// TYPES & DATA STRUCTURES
// -----------------------------------------------------------------------------

interface StaffMember {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  status: string;
  staffStatus: string;
  staffRemovalReason?: string | null;
  staffSuspensionReason?: string | null;
  superAdminClaimedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  mfaEnabled?: boolean;
  staffBranch?: {
    id: string;
    code: string;
    name: string;
  } | null;
  staffRole?: {
    id: string;
    code: string;
    name: string;
    hierarchyLevel: number;
    isSystemRole?: boolean;
  } | null;
  staffTeamMemberships?: Array<{
    isPrimary: boolean;
    team: {
      id: string;
      code: string;
      name: string;
    };
  }>;
  staffOverrides?: Array<{
    id: string;
    permission: string;
    effect: string;
    reason?: string | null;
  }>;
  temporaryPermissions?: Array<{
    id: string;
    permission: string;
    reason: string;
    expiresAt: string;
    grantor?: { name: string | null; email: string | null };
  }>;
  availability?: {
    status: "AVAILABLE" | "BUSY" | "AWAY" | "OFFLINE";
    statusNote?: string | null;
    updatedAt: string;
  } | null;
  _count?: {
    assignedSupportTickets: number;
    sessions: number;
  };
}

interface Branch {
  id: string;
  code: string;
  name: string;
  description: string | null;
  adminUserId: string | null;
  activeStaffCount: number;
  roles: Array<{
    id: string;
    code: string;
    name: string;
    hierarchyLevel: number;
    isSystem: boolean;
  }>;
  teams: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  ceiling: string[];
}

interface Team {
  id: string;
  name: string;
  code: string;
  description: string | null;
  branch: { id: string; code: string; name: string };
  teamLead: { id: string; name: string | null; email: string | null; role: string } | null;
  memberCount: number;
  openTicketsCount: number;
  members: Array<{
    membershipId: string;
    userId: string;
    user: {
      id: string;
      name: string | null;
      email: string | null;
      role: string;
      staffStatus: string;
      staffBranch?: { code: string };
      staffRole?: { code: string; name: string };
      availability?: { status: string; statusNote: string | null };
    };
    isPrimary: boolean;
    joinedAt: string;
  }>;
}

interface Invitation {
  id: string;
  email: string;
  role: string;
  branchCode?: string;
  primaryTeamCode?: string;
  status: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt?: string | null;
  createdAt: string;
  isFormerStaff?: boolean;
  inviter?: {
    name: string | null;
    email: string | null;
  };
}

interface PermissionItem {
  key: string;
  label: string;
  description: string;
  category: string;
  riskLevel?: string;
  isOwnerOnly?: boolean;
  dependencies?: string[];
}

interface AccessRequest {
  id: string;
  userId: string;
  user: { id: string; name: string | null; email: string | null; role: string };
  permission: string;
  reason: string;
  durationMinutes: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  reviewNotes?: string | null;
  createdAt: string;
  reviewer?: { name: string | null; email: string | null };
}

interface SecurityStaffItem {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  branch: string;
  staffRole: string;
  twoFactorEnabled: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  activeSessionsCount: number;
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    expiresAt: string;
    lastSeenAt: string;
  }>;
}

const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Owner / Super Administrator",
  PLATFORM_ADMIN: "Platform Administrator",
  CONTENT_MANAGER: "Course & Content Manager",
  COMMUNITY_MODERATOR: "Community Moderator",
  COMPLIANCE_OFFICER: "Security & Compliance Officer",
  BILLING_ADMIN: "Billing Administrator",
  FINANCE_OFFICER: "Finance & Accounting Officer",
  REFUND_SPECIALIST: "Refund & Dispute Specialist",
  SUPPORT_ADMIN: "Support Operations Lead",
  SUPPORT_AGENT: "Tier-1 Support Specialist",
  SENIOR_SUPPORT_SPECIALIST: "Tier-2 Senior Specialist",
  SUPPORT_TRIAGE_COORDINATOR: "Triage & Routing Coordinator",
  STUDENT: "Student / Learner",
};

export default function PlatformTeamPage() {
  const [activeTab, setActiveTab] = useState<
    "directory" | "branches" | "matrix" | "teams" | "simulator" | "pending-invites" | "invite-history" | "requests" | "security"
  >("directory");

  const [matrixCollapsedCats, setMatrixCollapsedCats] = useState<Record<string, boolean>>({});
  const [isUpdatingRoleDefault, setIsUpdatingRoleDefault] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Authenticated state
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // Core Data Collections
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [rolesList, setRolesList] = useState<any[]>([]);
  const [staff360TargetId, setStaff360TargetId] = useState<string | null>(null);
  const [customRoleModalOpen, setCustomRoleModalOpen] = useState(false);
  const [pendingInvitations, setPendingInvitations] = useState<Invitation[]>([]);
  const [historyInvitations, setHistoryInvitations] = useState<Invitation[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [securityData, setSecurityData] = useState<{
    metrics: { totalStaff: number; twoFactorCompliant: number; activeSessionsTotal: number };
    staff: SecurityStaffItem[];
  } | null>(null);

  // Permissions & Registry
  const [categories, setCategories] = useState<string[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionItem[]>([]);
  const [ownerOnlyPermissions, setOwnerOnlyPermissions] = useState<string[]>([]);
  const [roleDefaults, setRoleDefaults] = useState<Record<string, Record<string, boolean>>>({});
  const [branchCeilings, setBranchCeilings] = useState<Record<string, string[]>>({});

  // Filters for Staff Directory
  const [searchQuery, setSearchQuery] = useState("");
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // ---------------------------------------------------------------------------
  // MODAL STATES
  // ---------------------------------------------------------------------------

  // 1. Invite Staff Modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteBranch, setInviteBranch] = useState("SUPPORT");
  const [inviteRole, setInviteRole] = useState("SUPPORT_AGENT");
  const [inviteTeam, setInviteTeam] = useState("");
  const [submittingInvite, setSubmittingInvite] = useState(false);

  // 2. Remove From Staff Modal (Bug #2 Fix)
  const [removeStaffTarget, setRemoveStaffTarget] = useState<StaffMember | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [isRemovingStaff, setIsRemovingStaff] = useState(false);

  // 3. Transfer Branch / Role Modal
  const [transferTarget, setTransferTarget] = useState<StaffMember | null>(null);
  const [transferBranch, setTransferBranch] = useState("SUPPORT");
  const [transferRole, setTransferRole] = useState("SUPPORT_AGENT");
  const [transferReason, setTransferReason] = useState("");
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);

  // 4. Overrides Modal
  const [overrideTarget, setOverrideTarget] = useState<StaffMember | null>(null);
  const [targetOverrides, setTargetOverrides] = useState<Record<string, "DEFAULT" | "ALLOW" | "DENY">>({});
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideCategoryFilter, setOverrideCategoryFilter] = useState("ALL");
  const [overrideSearch, setOverrideSearch] = useState("");
  const [isSavingOverride, setIsSavingOverride] = useState<string | null>(null);

  // 5. Permission Inspector Modal
  const [inspectorData, setInspectorData] = useState<{
    userName: string;
    permissionKey: string;
    details: any;
  } | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  // 6. Role Change Simulator Modal
  const [simRole, setSimRole] = useState("SUPPORT_AGENT");
  const [simResult, setSimResult] = useState<any | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [simModalOpen, setSimModalOpen] = useState(false);

  // 7. Branch Ceiling Edit Modal (Owner only)
  const [editCeilingBranch, setEditCeilingBranch] = useState<Branch | null>(null);
  const [editCeilingList, setEditCeilingList] = useState<string[]>([]);
  const [isSavingCeiling, setIsSavingCeiling] = useState(false);

  // 8. Add Member to Team Modal
  const [addTeamMemberModal, setAddTeamMemberModal] = useState<Team | null>(null);
  const [selectedAddUserId, setSelectedAddUserId] = useState("");
  const [isPrimaryTeamMember, setIsPrimaryTeamMember] = useState(false);
  const [isAddingTeamMember, setIsAddingTeamMember] = useState(false);

  // 9. Session Viewer Modal (Security)
  const [sessionViewerUser, setSessionViewerUser] = useState<SecurityStaffItem | null>(null);

  // 10. Confirmation states
  const [revokeInviteTarget, setRevokeInviteTarget] = useState<string | null>(null);
  const [isRevokingInvite, setIsRevokingInvite] = useState(false);
  const [suspendStaffTarget, setSuspendStaffTarget] = useState<{ id: string; name: string; action: "SUSPEND" | "RESTORE" } | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [isTogglingSuspend, setIsTogglingSuspend] = useState(false);

  // ---------------------------------------------------------------------------
  // DATA FETCHING
  // ---------------------------------------------------------------------------

  const fetchAllData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffRes, branchesRes, teamsRes, invitesRes, permsRes, reqsRes, secRes, rolesRes] = await Promise.all([
        fetch("/api/admin/staff"),
        fetch("/api/admin/staff/branches"),
        fetch("/api/admin/staff/teams"),
        fetch("/api/admin/staff/invite?view=ALL"),
        fetch("/api/admin/staff/permissions"),
        fetch("/api/admin/staff/requests"),
        fetch("/api/admin/staff/security"),
        fetch("/api/admin/staff/roles"),
      ]);

      const [staffData, branchesData, teamsData, invitesData, permsData, reqsData, secData, rolesData] = await Promise.all([
        staffRes.json(),
        branchesRes.json(),
        teamsRes.json(),
        invitesRes.json(),
        permsRes.json(),
        reqsRes.json(),
        secRes.json(),
        rolesRes.json(),
      ]);

      if (staffRes.ok) {
        setStaff(staffData.staff || []);
        setIsSuperAdmin(staffData.isSuperAdmin);
        setCurrentUserId(staffData.currentUserId);
      }
      if (branchesRes.ok) setBranches(branchesData.branches || []);
      if (teamsRes.ok) setTeams(teamsData.teams || []);
      if (rolesRes.ok) setRolesList(rolesData.roles || []);
      if (invitesRes.ok) {
        setPendingInvitations(invitesData.pendingInvitations || []);
        setHistoryInvitations(invitesData.historyInvitations || []);
      }
      if (permsRes.ok) {
        setCategories(permsData.categories || []);
        setAllPermissions(permsData.allPermissions || []);
        setOwnerOnlyPermissions(permsData.ownerOnlyPermissions || []);
        setRoleDefaults(permsData.roleDefaults || {});
        setBranchCeilings(permsData.branchCeilings || {});
      }
      if (reqsRes.ok) setAccessRequests(reqsData.requests || []);
      if (secRes.ok) setSecurityData(secData);
    } catch (err: any) {
      console.error("Error loading staff data:", err);
      setError("Failed to load staff console data. Please check your network connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  // ---------------------------------------------------------------------------
  // ACTION HANDLERS
  // ---------------------------------------------------------------------------

  // Handle Send Invite
  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingInvite(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          branchCode: inviteBranch,
          role: inviteRole,
          primaryTeamCode: inviteTeam || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send invitation");
      setSuccessMsg(`Invitation dispatched to ${inviteEmail}.`);
      setInviteModalOpen(false);
      setInviteEmail("");
      setInviteTeam("");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingInvite(false);
    }
  };

  // Handle Revoke Invite (Bug #1)
  const handleExecuteRevokeInvite = async () => {
    if (!revokeInviteTarget) return;
    setIsRevokingInvite(true);
    try {
      const res = await fetch(`/api/admin/staff/invite?id=${revokeInviteTarget}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke invitation");
      setSuccessMsg("Invitation revoked and archived to Invitation History.");
      setRevokeInviteTarget(null);
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsRevokingInvite(false);
    }
  };

  // Handle Remove From Staff (Bug #2 Fix)
  const handleExecuteRemoveStaff = async () => {
    if (!removeStaffTarget) return;
    setIsRemovingStaff(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/staff?userId=${removeStaffTarget.id}&reason=${encodeURIComponent(removeReason.trim() || "Staff member decommissioned")}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove staff member");
      setSuccessMsg(
        `Staff member ${removeStaffTarget.name || removeStaffTarget.email} removed from platform staff. Learner account and audit history safely preserved.`
      );
      setRemoveStaffTarget(null);
      setRemoveReason("");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsRemovingStaff(false);
    }
  };

  // Handle Branch Transfer
  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget) return;
    setIsSubmittingTransfer(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: transferTarget.id,
          action: "TRANSFER_BRANCH",
          branchCode: transferBranch,
          roleCode: transferRole,
          reason: transferReason.trim() || "Branch and role transfer",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to transfer staff member");
      setSuccessMsg(`Transferred ${transferTarget.name || transferTarget.email} to ${transferBranch} branch.`);
      setTransferTarget(null);
      setTransferReason("");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmittingTransfer(false);
    }
  };

  // Handle Suspend / Restore Toggle
  const handleExecuteSuspendRestore = async () => {
    if (!suspendStaffTarget) return;
    setIsTogglingSuspend(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: suspendStaffTarget.id,
          action: suspendStaffTarget.action,
          reason: suspendReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update staff status");
      setSuccessMsg(data.message || "Staff status updated successfully.");
      setSuspendStaffTarget(null);
      setSuspendReason("");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsTogglingSuspend(false);
    }
  };

  // Handle Overrides Change
  const handleOpenOverrides = (member: StaffMember) => {
    setOverrideTarget(member);
    const overridesMap: Record<string, "DEFAULT" | "ALLOW" | "DENY"> = {};
    if (member.staffOverrides) {
      for (const ov of member.staffOverrides) {
        overridesMap[ov.permission] = ov.effect as "ALLOW" | "DENY";
      }
    }
    setTargetOverrides(overridesMap);
    setOverrideReason("");
  };

  const handleSetOverride = async (permissionKey: string, effect: "DEFAULT" | "ALLOW" | "DENY") => {
    if (!overrideTarget) return;
    setIsSavingOverride(permissionKey);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "INDIVIDUAL_OVERRIDE",
          userId: overrideTarget.id,
          permissionKey,
          effect,
          reason: overrideReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to set permission override");

      setTargetOverrides((prev) => {
        const next = { ...prev };
        if (effect === "DEFAULT") {
          delete next[permissionKey];
        } else {
          next[permissionKey] = effect;
        }
        return next;
      });
      setSuccessMsg(`Override for '${permissionKey}' set to ${effect}.`);
      fetchStaffDirectoryOnly();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSavingOverride(null);
    }
  };

  const handleResetAllOverrides = async () => {
    if (!overrideTarget) return;
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "RESET_ALL_OVERRIDES",
          userId: overrideTarget.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset overrides");
      setTargetOverrides({});
      setSuccessMsg("All overrides reset to role defaults.");
      fetchStaffDirectoryOnly();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Handle Permission Inspection
  const handleInspect = async (userId: string, userName: string, permissionKey: string) => {
    setIsInspecting(true);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "INSPECT_PERMISSION",
          userId,
          permissionKey,
        }),
      });
      const data = await res.json();
      if (res.ok && data.detail) {
        setInspectorData({
          userName,
          permissionKey,
          details: data.detail,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsInspecting(false);
    }
  };

  // Handle Role Simulation
  const handleRunSimulation = async (targetRole: string) => {
    setIsSimulating(true);
    try {
      const currentRoleDefaults = roleDefaults[targetRole] || {};
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "SIMULATE_ROLE_CHANGE",
          role: targetRole,
          updatedDefaults: currentRoleDefaults,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSimResult(data.simulation);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSimulating(false);
    }
  };

  // Handle Toggle Role Default in Matrix
  const handleToggleRoleDefault = async (roleCode: string, permissionKey: string, currentlyEnabled: boolean) => {
    if (!isSuperAdmin) return;

    // Check branch ceiling
    const roleObj = rolesList.find((r) => r.code === roleCode);
    const branchCode = roleObj?.branch?.code || (
      roleCode.startsWith("PLATFORM") ? "PLATFORM" :
      roleCode.startsWith("BILLING") || roleCode.startsWith("FINANCE") ? "BILLING" :
      roleCode.startsWith("SUPPORT") ? "SUPPORT" : "PLATFORM"
    );
    const ceiling = branchCeilings[branchCode] || [];
    if (!currentlyEnabled && !ceiling.includes(permissionKey)) {
      setError(`Cannot enable '${permissionKey}': blocked by ${branchCode} branch limit. Increase the branch ceiling first.`);
      return;
    }

    const keyId = `${roleCode}:${permissionKey}`;
    setIsUpdatingRoleDefault(keyId);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "ROLE_DEFAULT",
          role: roleCode,
          permissionKey,
          enabled: !currentlyEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update role default");
      setSuccessMsg(`Default for '${roleCode}' updated successfully.`);
      setRoleDefaults((prev) => ({
        ...prev,
        [roleCode]: {
          ...(prev[roleCode] || {}),
          [permissionKey]: !currentlyEnabled,
        },
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsUpdatingRoleDefault(null);
    }
  };

  // Handle Archive Historical Invitation
  const handleArchiveInvite = async (invitationId: string) => {
    try {
      const res = await fetch("/api/admin/staff/invite", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId, action: "ARCHIVE" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to archive invitation");
      setSuccessMsg(data.message || "Invitation archived from history.");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Handle Team Member Add
  const handleAddTeamMember = async () => {
    if (!addTeamMemberModal || !selectedAddUserId) return;
    setIsAddingTeamMember(true);
    try {
      const res = await fetch("/api/admin/staff/teams", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: addTeamMemberModal.id,
          action: "ADD_MEMBER",
          targetUserId: selectedAddUserId,
          isPrimary: isPrimaryTeamMember,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to assign team member");
      setSuccessMsg(data.message || "Team member assigned.");
      setAddTeamMemberModal(null);
      setSelectedAddUserId("");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsAddingTeamMember(false);
    }
  };

  // Handle Team Member Remove
  const handleRemoveTeamMember = async (teamId: string, targetUserId: string) => {
    try {
      const res = await fetch("/api/admin/staff/teams", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId,
          action: "REMOVE_MEMBER",
          targetUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove team member");
      setSuccessMsg(data.message || "Team member removed.");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Handle Request Approval / Rejection (4-Eyes)
  const handleReviewRequest = async (requestId: string, action: "APPROVE" | "REJECT") => {
    try {
      const res = await fetch("/api/admin/staff/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          action,
          reviewNotes: action === "APPROVE" ? "Approved by supervisor" : "Rejected by supervisor",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to process request");
      setSuccessMsg(data.message || "Access request processed.");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Handle Session Revoke (Security)
  const handleRevokeSession = async (userId: string, sessionId?: string) => {
    try {
      const res = await fetch("/api/admin/staff/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          sessionId,
          action: sessionId ? "REVOKE_SESSION" : "REVOKE_ALL_SESSIONS",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to revoke session");
      setSuccessMsg(data.message || "Session revoked.");
      fetchAllData();
      if (sessionViewerUser) {
        setSessionViewerUser(null);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  // Helper: Fast refresh directory only
  const fetchStaffDirectoryOnly = async () => {
    try {
      const res = await fetch("/api/admin/staff");
      const data = await res.json();
      if (res.ok) setStaff(data.staff || []);
    } catch (e) {
      console.error(e);
    }
  };

  // Filtered staff members
  const filteredStaff = staff.filter((s) => {
    if (branchFilter !== "ALL" && s.staffBranch?.code !== branchFilter) return false;
    if (roleFilter !== "ALL" && s.role !== roleFilter) return false;
    if (statusFilter !== "ALL" && s.staffStatus !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchName = (s.name || "").toLowerCase().includes(q);
      const matchEmail = (s.email || "").toLowerCase().includes(q);
      const matchRole = (s.role || "").toLowerCase().includes(q);
      if (!matchName && !matchEmail && !matchRole) return false;
    }
    return true;
  });

  return (
    <div className="flex flex-col min-h-full bg-zinc-950 text-zinc-100 p-6 md:p-8 space-y-6">
      {/* ---------------------------------------------------------------------- */}
      {/* EMERGENCY BREAK-GLASS BANNER */}
      {/* ---------------------------------------------------------------------- */}
      <BreakGlassBanner onSessionChanged={fetchAllData} />

      {/* ---------------------------------------------------------------------- */}
      {/* HEADER & TOP METRICS */}
      {/* ---------------------------------------------------------------------- */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6">
        <div>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                Staff Operations & Access Control 2.0
                {isSuperAdmin && (
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                    Owner Authority
                  </span>
                )}
              </h1>
              <p className="text-xs text-zinc-400">
                Hierarchical RBAC, branch ceilings, operational routing, and staff governance
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => fetchAllData()}
            disabled={loading}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition"
            title="Refresh All Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            onClick={() => {
              setSimModalOpen(true);
              handleRunSimulation("SUPPORT_AGENT");
            }}
            className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-2 transition"
          >
            <Activity className="w-3.5 h-3.5 text-purple-400" />
            <span>Simulate Role</span>
          </button>

          <button
            onClick={() => setInviteModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-lg shadow-purple-600/20 flex items-center gap-2 transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>Invite Staff</span>
          </button>
        </div>
      </div>

      {/* ---------------------------------------------------------------------- */}
      {/* NOTIFICATIONS / ALERTS */}
      {/* ---------------------------------------------------------------------- */}
      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* NAVIGATION TABS (9 USER-FRIENDLY TABS) */}
      {/* ---------------------------------------------------------------------- */}
      <div className="flex items-center space-x-1.5 border-b border-zinc-800 overflow-x-auto pb-1 text-xs font-medium scrollbar-thin">
        {[
          { id: "directory", label: "Staff Directory", icon: Users, count: staff.length },
          { id: "branches", label: "Branches & Limits", icon: Building, count: branches.length },
          { id: "matrix", label: "Roles & Access", icon: Sliders },
          { id: "teams", label: "Teams & Routing", icon: UserCheck, count: teams.length },
          { id: "simulator", label: "Who Can Do What", icon: Activity },
          { id: "pending-invites", label: "Pending Invites", icon: Mail, count: pendingInvitations.length },
          { id: "invite-history", label: "Invite History", icon: Clock, count: historyInvitations.length },
          { id: "requests", label: "Approvals & Requests", icon: KeyRound, count: accessRequests.filter((r) => r.status === "PENDING").length },
          { id: "security", label: "Security & Sessions", icon: ShieldAlert },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                if (tab.id === "simulator" && !simResult) {
                  handleRunSimulation("SUPPORT_AGENT");
                }
              }}
              className={`flex items-center space-x-2 px-3.5 py-2.5 rounded-xl whitespace-nowrap transition cursor-pointer ${
                isActive
                  ? "bg-violet-600/15 text-violet-300 border border-violet-500/40 font-semibold shadow-xs"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent"
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? "text-violet-400" : "text-zinc-500"}`} />
              <span>{tab.label}</span>
              {typeof tab.count === "number" && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isActive ? "bg-violet-500/30 text-violet-200" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 1: STAFF DIRECTORY */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "directory" && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-col md:flex-row items-center justify-between gap-3 bg-zinc-900/50 p-3 rounded-2xl border border-zinc-800">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search staff by name, email, or role..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              {/* Branch Filter */}
              <select
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All Branches</option>
                <option value="PLATFORM">Platform Branch</option>
                <option value="BILLING">Billing Branch</option>
                <option value="SUPPORT">Support Branch</option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-purple-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Staff</option>
                <option value="SUSPENDED">Suspended Staff</option>
              </select>

              {(searchQuery || branchFilter !== "ALL" || statusFilter !== "ALL") && (
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setBranchFilter("ALL");
                    setStatusFilter("ALL");
                  }}
                  className="px-3 py-2 bg-zinc-900 text-zinc-400 hover:text-white rounded-xl text-xs transition"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* Staff Table */}
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-900/80 text-zinc-400 border-b border-zinc-800 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Branch & Role</th>
                    <th className="py-3 px-4">Operational Team(s)</th>
                    <th className="py-3 px-4">Availability</th>
                    <th className="py-3 px-4">Overrides / Access</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {filteredStaff.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-zinc-500">
                        No staff members found matching the specified filters.
                      </td>
                    </tr>
                  ) : (
                    filteredStaff.map((member) => {
                      const isOwner = member.role === "SUPER_ADMIN";
                      const isSuspended = member.staffStatus === "SUSPENDED";
                      const overrideCount = member.staffOverrides?.length || 0;
                      const tempCount = member.temporaryPermissions?.length || 0;

                      return (
                        <tr key={member.id} className="hover:bg-zinc-800/20 transition">
                          {/* Staff Member */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center space-x-3">
                              <div className="w-8 h-8 rounded-full bg-purple-600/20 border border-purple-500/30 flex items-center justify-center font-bold text-purple-300 text-xs flex-shrink-0">
                                {(member.name || member.email || "?").charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className="font-semibold text-white flex items-center gap-1.5">
                                  <button
                                    onClick={() => setStaff360TargetId(member.id)}
                                    className="hover:text-purple-300 transition text-left flex items-center gap-1.5 focus:outline-none"
                                    title="View complete Staff 360° Profile"
                                  >
                                    <span>{member.name || "Unnamed Staff"}</span>
                                  </button>
                                  {isOwner && (
                                    <span className="px-1.5 py-0.2 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[9px] font-mono">
                                      OWNER
                                    </span>
                                  )}
                                  {isSuspended && (
                                    <span className="px-1.5 py-0.2 rounded bg-red-500/20 text-red-400 border border-red-500/30 text-[9px] font-mono">
                                      SUSPENDED
                                    </span>
                                  )}
                                </div>
                                <div className="text-zinc-500 font-mono text-[11px]">{member.email}</div>
                              </div>
                            </div>
                          </td>

                          {/* Branch & Role */}
                          <td className="py-3.5 px-4">
                            <div>
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700/60">
                                {member.staffBranch?.name || member.role.split("_")[0]}
                              </span>
                              <div className="text-zinc-400 mt-1 font-medium">
                                {ROLE_LABELS[member.role] || member.role}
                              </div>
                            </div>
                          </td>

                          {/* Operational Teams */}
                          <td className="py-3.5 px-4">
                            {member.staffTeamMemberships && member.staffTeamMemberships.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {member.staffTeamMemberships.map((tm) => (
                                  <span
                                    key={tm.team.id}
                                    className={`px-2 py-0.5 rounded text-[10px] ${
                                      tm.isPrimary
                                        ? "bg-purple-950/60 border border-purple-500/40 text-purple-300 font-semibold"
                                        : "bg-zinc-800/80 border border-zinc-700/60 text-zinc-400"
                                    }`}
                                  >
                                    {tm.team.name}
                                    {tm.isPrimary && " (Primary)"}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-zinc-600 italic">No operational team</span>
                            )}
                          </td>

                          {/* Availability */}
                          <td className="py-3.5 px-4">
                            {member.availability ? (
                              <div className="flex items-center space-x-1.5">
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    member.availability.status === "AVAILABLE"
                                      ? "bg-emerald-400 ring-2 ring-emerald-500/20"
                                      : member.availability.status === "BUSY"
                                      ? "bg-amber-400 ring-2 ring-amber-500/20"
                                      : member.availability.status === "AWAY"
                                      ? "bg-yellow-400 ring-2 ring-yellow-500/20"
                                      : "bg-zinc-500"
                                  }`}
                                />
                                <span className="text-[11px] capitalize text-zinc-300">
                                  {member.availability.status.toLowerCase()}
                                </span>
                              </div>
                            ) : (
                              <span className="text-zinc-600 text-[11px]">Offline</span>
                            )}
                          </td>

                          {/* Overrides / Access */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center space-x-2">
                              {overrideCount > 0 ? (
                                <span className="px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/30 text-blue-400 text-[10px] font-mono">
                                  {overrideCount} override{overrideCount > 1 ? "s" : ""}
                                </span>
                              ) : (
                                <span className="text-zinc-600 text-[11px]">Role default</span>
                              )}
                              {tempCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-400 text-[10px] font-mono">
                                  {tempCount} temp grant
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              {/* Staff 360 Profile Trigger */}
                              <button
                                onClick={() => setStaff360TargetId(member.id)}
                                className="p-1.5 rounded-lg bg-purple-600/10 hover:bg-purple-600/20 text-purple-400 hover:text-purple-300 transition"
                                title="View Comprehensive Staff 360° Profile"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>

                              {/* Overrides Modal Trigger */}
                              {!isOwner && (
                                <button
                                  onClick={() => handleOpenOverrides(member)}
                                  className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition"
                                  title="Edit Individual Permission Overrides"
                                >
                                  <Sliders className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Transfer Role / Branch */}
                              {!isOwner && (
                                <button
                                  onClick={() => {
                                    setTransferTarget(member);
                                    setTransferBranch(member.staffBranch?.code || "SUPPORT");
                                    setTransferRole(member.role);
                                  }}
                                  className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition"
                                  title="Transfer Branch or Reassign Role"
                                >
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Suspend / Restore */}
                              {!isOwner && (
                                <button
                                  onClick={() =>
                                    setSuspendStaffTarget({
                                      id: member.id,
                                      name: member.name || member.email || "Staff member",
                                      action: isSuspended ? "RESTORE" : "SUSPEND",
                                    })
                                  }
                                  className={`p-1.5 rounded-lg transition ${
                                    isSuspended
                                      ? "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400"
                                      : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-400"
                                  }`}
                                  title={isSuspended ? "Restore Staff Member" : "Suspend Staff Member"}
                                >
                                  {isSuspended ? (
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  ) : (
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}

                              {/* Remove From Staff (Bug #2 Fix) */}
                              {!isOwner && (
                                <button
                                  onClick={() => {
                                    setRemoveStaffTarget(member);
                                    setRemoveReason("");
                                  }}
                                  className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition"
                                  title="Remove From Staff (Revert to Student, Preserving Learner History)"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                </button>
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
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 2: BRANCHES & CEILINGS */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "branches" && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-400 flex items-start space-x-3">
            <Info className="w-4 h-4 text-purple-400 mt-0.5 flex-shrink-0" />
            <div>
              <span className="font-semibold text-zinc-200">Branch Ceiling Governance:</span> The branch ceiling
              defines the absolute boundary of capabilities that any role, temporary grant, or individual override within
              that branch can ever obtain. No individual override or role default can exceed the branch ceiling.
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {branches.map((branch) => (
              <div
                key={branch.id}
                className="flex flex-col rounded-2xl bg-zinc-900/40 border border-zinc-800/80 p-5 space-y-4 hover:border-zinc-700/60 transition"
              >
                <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-white">{branch.name} Branch</h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                      {branch.code}
                    </span>
                  </div>
                  {isSuperAdmin && (
                    <button
                      onClick={() => {
                        setEditCeilingBranch(branch);
                        setEditCeilingList(branch.ceiling || []);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-[11px] font-medium transition"
                    >
                      Edit Ceiling
                    </button>
                  )}
                </div>

                <p className="text-xs text-zinc-400">{branch.description || "Operational branch domain."}</p>

                <div className="grid grid-cols-3 gap-2 py-2 border-y border-zinc-800/40 text-center font-mono">
                  <div className="p-2 rounded-xl bg-zinc-950/60">
                    <div className="text-sm font-bold text-white">{branch.activeStaffCount}</div>
                    <div className="text-[10px] text-zinc-500">Staff</div>
                  </div>
                  <div className="p-2 rounded-xl bg-zinc-950/60">
                    <div className="text-sm font-bold text-white">{branch.roles.length}</div>
                    <div className="text-[10px] text-zinc-500">Roles</div>
                  </div>
                  <div className="p-2 rounded-xl bg-zinc-950/60">
                    <div className="text-sm font-bold text-white">{branch.ceiling.length}</div>
                    <div className="text-[10px] text-zinc-500">Ceiling</div>
                  </div>
                </div>

                <div>
                  <h4 className="text-[11px] font-semibold text-zinc-300 uppercase tracking-wider mb-2">
                    Permitted Branch Ceilings ({branch.ceiling.length})
                  </h4>
                  <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto pr-1 scrollbar-thin">
                    {branch.ceiling.map((p) => (
                      <span
                        key={p}
                        className="px-2 py-0.5 rounded text-[10px] font-mono bg-purple-950/30 text-purple-300 border border-purple-500/20"
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 3: ROLES & ACCESS MATRIX */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "matrix" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800">
            <div>
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-violet-400" />
                <h3 className="text-sm font-bold text-white">Roles & Access Matrix</h3>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                Standard baseline permissions for operational roles across the 3 branches.
                {isSuperAdmin ? " Click any indicator to toggle role defaults." : " Viewing baseline permissions."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const allCollapsed = Object.keys(matrixCollapsedCats).length > 0;
                  if (allCollapsed) {
                    setMatrixCollapsedCats({});
                  } else {
                    const all: Record<string, boolean> = {};
                    FRIENDLY_PERMISSION_CATEGORIES.forEach((c) => (all[c.id] = true));
                    setMatrixCollapsedCats(all);
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold transition cursor-pointer border border-zinc-700"
              >
                {Object.keys(matrixCollapsedCats).length > 0 ? "Expand All" : "Collapse All"}
              </button>
              <button
                type="button"
                onClick={() => setCustomRoleModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Create Custom Role</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("simulator");
                  if (!simResult) handleRunSimulation("SUPPORT_AGENT");
                }}
                className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-violet-400" />
                <span>Who Can Do What</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300 border-collapse">
                <thead className="bg-zinc-900 text-zinc-400 border-b border-zinc-800 uppercase text-[10px]">
                  <tr>
                    <th className="py-3.5 px-4 sticky left-0 bg-zinc-900 z-20 min-w-[280px]">Capability & Description</th>
                    {Object.keys(roleDefaults).map((rCode) => {
                      const roleObj = rolesList.find((r) => r.code === rCode);
                      const branchCode = roleObj?.branch?.code || (
                        rCode.startsWith("PLATFORM") ? "PLATFORM" :
                        rCode.startsWith("BILLING") || rCode.startsWith("FINANCE") ? "BILLING" :
                        rCode.startsWith("SUPPORT") ? "SUPPORT" : "PLATFORM"
                      );
                      const memberCount = staff.filter((s) => s.role === rCode || s.staffRole?.code === rCode).length;

                      return (
                        <th key={rCode} className="py-3 px-3 text-center min-w-[130px] font-sans">
                          <div className="font-bold text-white text-xs leading-tight">{ROLE_LABELS[rCode] || rCode.replace(/_/g, " ")}</div>
                          <div className="flex items-center justify-center gap-1.5 mt-1">
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
                              {branchCode}
                            </span>
                            <span className="text-[9px] font-mono text-zinc-500">
                              {memberCount} staff
                            </span>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-[11px]">
                  {FRIENDLY_PERMISSION_CATEGORIES.filter((c) => c.id !== "owner_only").map((cat) => {
                    const isCollapsed = Boolean(matrixCollapsedCats[cat.id]);
                    const permsInCat = allPermissions.filter((p) => cat.permissionIds.includes(p.key));
                    if (permsInCat.length === 0) return null;

                    return (
                      <React.Fragment key={cat.id}>
                        {/* Sticky Category Header Row */}
                        <tr className="bg-zinc-950/90 border-y border-zinc-800/80 sticky top-0 z-10">
                          <td
                            colSpan={1 + Object.keys(roleDefaults).length}
                            className="py-2.5 px-4"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setMatrixCollapsedCats((prev) => ({
                                  ...prev,
                                  [cat.id]: !prev[cat.id],
                                }))
                              }
                              className="flex items-center gap-2 text-left cursor-pointer group w-full"
                            >
                              <div className="p-1 rounded bg-zinc-800 text-violet-400">
                                {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </div>
                              <span className="font-bold text-white text-xs group-hover:text-violet-300 transition-colors">
                                {cat.name}
                              </span>
                              <span className="text-zinc-500 text-[11px] font-normal hidden sm:inline">
                                &mdash; {cat.description}
                              </span>
                              <span className="ml-auto text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                                {permsInCat.length} permissions
                              </span>
                            </button>
                          </td>
                        </tr>

                        {/* Permission Rows */}
                        {!isCollapsed &&
                          permsInCat.map((perm) => (
                            <tr key={perm.key} className="hover:bg-zinc-800/20 transition">
                              <td className="py-2.5 px-4 sticky left-0 bg-zinc-950/95 z-10 border-r border-zinc-800">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-zinc-100">{perm.label}</span>
                                  {perm.riskLevel === "HIGH_RISK" && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-800/60 font-mono uppercase">
                                      High Risk
                                    </span>
                                  )}
                                  {perm.riskLevel === "SENSITIVE" && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800/60 font-mono uppercase">
                                      Sensitive
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-zinc-400 mt-0.5 leading-snug">{perm.description}</div>
                                <div className="text-[9px] text-zinc-500 font-mono mt-0.5">{perm.key}</div>
                              </td>

                              {Object.keys(roleDefaults).map((rCode) => {
                                const roleObj = rolesList.find((r) => r.code === rCode);
                                const branchCode = roleObj?.branch?.code || (
                                  rCode.startsWith("PLATFORM") ? "PLATFORM" :
                                  rCode.startsWith("BILLING") || rCode.startsWith("FINANCE") ? "BILLING" :
                                  rCode.startsWith("SUPPORT") ? "SUPPORT" : "PLATFORM"
                                );
                                const ceiling = branchCeilings[branchCode] || [];
                                const isAllowedByCeiling = ceiling.includes(perm.key);
                                const isGranted = Boolean(roleDefaults[rCode]?.[perm.key]);
                                const isUpdating = isUpdatingRoleDefault === `${rCode}:${perm.key}`;

                                if (!isAllowedByCeiling) {
                                  return (
                                    <td key={rCode} className="py-2.5 px-3 text-center">
                                      <span
                                        className="inline-flex items-center justify-center p-1 rounded-md text-zinc-600 bg-zinc-900/40 border border-zinc-800/50 cursor-not-allowed"
                                        title={`Blocked by Branch Limit: ${branchCode} ceiling does not permit this permission.`}
                                      >
                                        <Lock className="w-3.5 h-3.5 text-zinc-600" />
                                      </span>
                                    </td>
                                  );
                                }

                                return (
                                  <td key={rCode} className="py-2.5 px-3 text-center">
                                    {isUpdating ? (
                                      <span className="inline-flex items-center justify-center w-6 h-6">
                                        <span className="w-3.5 h-3.5 border-2 border-violet-400/30 border-t-violet-400 rounded-full animate-spin" />
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={!isSuperAdmin}
                                        onClick={() => handleToggleRoleDefault(rCode, perm.key, isGranted)}
                                        className={`inline-flex items-center justify-center w-6 h-6 rounded-lg transition ${
                                          isGranted
                                            ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/25"
                                            : "bg-zinc-900/80 text-zinc-600 border border-zinc-800 hover:text-zinc-400 hover:border-zinc-700"
                                        } ${isSuperAdmin ? "cursor-pointer" : "cursor-default"}`}
                                        title={
                                          isGranted
                                            ? isSuperAdmin
                                              ? "Included by default for this role. Click to turn off."
                                              : "Included by default for this role."
                                            : isSuperAdmin
                                            ? "Not included by default. Click to turn on."
                                            : "Not included by default."
                                        }
                                      >
                                        {isGranted ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                                      </button>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 4: OPERATIONAL TEAMS */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "teams" && (
        <div className="space-y-6">
          {/* Plain-English Teams Guidance Banner */}
          <div className="p-4 rounded-2xl bg-violet-950/20 border border-violet-800/40 text-xs space-y-2 text-zinc-300">
            <div className="flex items-center gap-2 text-violet-300 font-bold">
              <Users className="w-4 h-4 text-violet-400" />
              <span>Understanding Teams & Work Routing</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-zinc-400 text-[11px] leading-relaxed">
              <li>
                <strong className="text-zinc-200">Work Routing:</strong> Teams are for organizing staff members and routing incoming student tickets and operational workloads.
              </li>
              <li>
                <strong className="text-zinc-200">Zero Security Permissions:</strong> Team membership NEVER grants security permissions or administrative capabilities.
              </li>
              <li>
                <strong className="text-zinc-200">Security Derivation:</strong> Staff members receive their permissions strictly from their Branch Limits, Role Defaults, and Individual Overrides.
              </li>
            </ul>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {teams.map((team) => (
              <div
                key={team.id}
                className="flex flex-col rounded-2xl bg-zinc-900/40 border border-zinc-800/80 p-5 space-y-4 hover:border-zinc-700/60 transition"
              >
                <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-white">{team.name}</h3>
                    <div className="flex items-center space-x-2 mt-1">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                        {team.code}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                        {team.branch.name}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setAddTeamMemberModal(team);
                      setSelectedAddUserId("");
                      setIsPrimaryTeamMember(false);
                    }}
                    className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition"
                    title="Add Member to Team"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Active Members: <strong className="text-white">{team.memberCount}</strong></span>
                  <span>Open Tickets: <strong className="text-purple-400">{team.openTicketsCount}</strong></span>
                </div>

                {/* Member Roster */}
                <div className="space-y-2">
                  <h4 className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">Members Roster</h4>
                  {team.members.length === 0 ? (
                    <div className="text-zinc-600 text-xs italic py-2">No members assigned to this team yet.</div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1 scrollbar-thin">
                      {team.members.map((m) => (
                        <div
                          key={m.membershipId}
                          className="flex items-center justify-between p-2 rounded-xl bg-zinc-950/60 border border-zinc-800/60 text-xs"
                        >
                          <div className="flex items-center space-x-2 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-300 flex-shrink-0">
                              {(m.user.name || m.user.email || "?").charAt(0).toUpperCase()}
                            </span>
                            <div className="truncate">
                              <div className="text-white font-medium truncate">{m.user.name || m.user.email}</div>
                              {m.isPrimary && (
                                <span className="text-[9px] text-purple-400 font-mono">Primary Team</span>
                              )}
                            </div>
                          </div>

                          <button
                            onClick={() => handleRemoveTeamMember(team.id, m.userId)}
                            className="p-1 rounded-md text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition"
                            title="Remove from Team"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB: WHO CAN DO WHAT (SIMULATOR) */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "simulator" && (
        <div className="space-y-6">
          <div className="bg-zinc-900/60 p-5 rounded-2xl border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-violet-400" />
                <h3 className="text-base font-bold text-white">Who Can Do What (Role Preview)</h3>
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Preview the exact effective permissions, branch limits, and accessible navigation modules for any role.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-zinc-300">Select Role:</label>
              <select
                value={simRole}
                onChange={(e) => {
                  setSimRole(e.target.value);
                  handleRunSimulation(e.target.value);
                }}
                className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500 font-medium"
              >
                {Object.keys(roleDefaults).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r] || r.replace(/_/g, " ")} ({r})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Simulation Content */}
          {isSimulating ? (
            <div className="py-20 flex flex-col items-center justify-center text-zinc-500 space-y-3 bg-zinc-900/40 rounded-2xl border border-zinc-800">
              <RefreshCw className="w-6 h-6 animate-spin text-violet-400" />
              <p className="text-xs">Calculating effective permissions and branch limits...</p>
            </div>
          ) : simResult ? (
            <div className="space-y-6">
              {/* Top Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                  <span className="text-[11px] text-zinc-500 font-medium">Administrative Branch</span>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-white">{simResult.branchName || simResult.branch}</span>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                      {simResult.branch}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                  <span className="text-[11px] text-zinc-500 font-medium">Role Authority</span>
                  <div className="text-base font-bold text-white">{simResult.roleName}</div>
                  <p className="text-[11px] text-zinc-400 leading-snug">{simResult.purpose}</p>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-1">
                  <span className="text-[11px] text-zinc-500 font-medium">Active Staff Members</span>
                  <div className="text-2xl font-black font-mono text-violet-400">{simResult.affectedStaffCount}</div>
                  <span className="text-[11px] text-zinc-500">currently hold this role</span>
                </div>
              </div>

              {/* Blocked by Branch Limit Warning */}
              {simResult.restrictedPermissions?.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-800/40 text-xs space-y-2">
                  <div className="flex items-center gap-2 text-amber-300 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span>Blocked by Branch Limit ({simResult.restrictedPermissions.length})</span>
                  </div>
                  <p className="text-zinc-300 text-[11px] leading-relaxed">
                    These permissions are part of the role baseline but cannot be granted because they exceed the {simResult.branchName} ceiling:
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {simResult.restrictedPermissions.map((p: string) => (
                      <span key={p} className="px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-900 text-amber-200 border border-amber-800/50">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Grouped Effective Permissions by the 8 Categories */}
              <div className="p-6 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-5">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                  <h4 className="text-sm font-bold text-white">
                    Effective Permissions ({simResult.effectivePermissions?.length || 0})
                  </h4>
                  <span className="text-xs text-zinc-400">
                    Grouped by Category
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {simResult.groupedPermissions?.map((grp: any) => (
                    <div key={grp.categoryId} className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">{grp.categoryName}</span>
                        <span className="text-[10px] font-mono px-2 py-0.2 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/40 font-semibold">
                          {grp.count} granted
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug">{grp.description}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {grp.effectivePermissions.map((p: string) => (
                          <span key={p} className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950/40 text-emerald-300 border border-emerald-800/30">
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Accessible vs Inaccessible Navigation Modules */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                  <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Visible Admin Modules ({simResult.visibleModules?.length || 0})</span>
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {simResult.visibleModules?.map((m: string) => (
                      <span key={m} className="px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-950/40 text-emerald-300 border border-emerald-800/30">
                        {m}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-3">
                  <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
                    <Lock className="w-4 h-4 text-zinc-500" />
                    <span>Inaccessible Modules ({simResult.hiddenModules?.length || 0})</span>
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {simResult.hiddenModules?.map((m: string) => (
                      <span key={m} className="px-2.5 py-1 rounded-lg text-xs font-medium bg-zinc-950 text-zinc-500 border border-zinc-800">
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-20 text-center text-zinc-500 text-xs bg-zinc-900/40 rounded-2xl border border-zinc-800">
              Select a role above to inspect its effective permissions.
            </div>
          )}
        </div>
      )}
      {activeTab === "pending-invites" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800">
            <div>
              <h3 className="text-sm font-bold text-white">Pending Staff Invitations</h3>
              <p className="text-xs text-zinc-400">
                Single-use unaccepted invitations that have not expired.
              </p>
            </div>
            <button
              onClick={() => setInviteModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 transition"
            >
              <UserPlus className="w-4 h-4" />
              <span>Invite New Staff Member</span>
            </button>
          </div>

          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-900 text-zinc-400 border-b border-zinc-800 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Recipient Email</th>
                    <th className="py-3 px-4">Target Branch</th>
                    <th className="py-3 px-4">Target Role</th>
                    <th className="py-3 px-4">Expires In</th>
                    <th className="py-3 px-4">Invited By</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {pendingInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-zinc-500">
                        No pending staff invitations currently active.
                      </td>
                    </tr>
                  ) : (
                    pendingInvitations.map((inv) => (
                      <tr key={inv.id} className="hover:bg-zinc-800/20 transition">
                        <td className="py-3.5 px-4 font-mono text-white font-medium">{inv.email}</td>
                        <td className="py-3.5 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-300">
                            {inv.branchCode || "SUPPORT"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-zinc-400">{ROLE_LABELS[inv.role] || inv.role}</td>
                        <td className="py-3.5 px-4 font-mono text-zinc-400">
                          {new Date(inv.expiresAt).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 px-4 text-zinc-400">{inv.inviter?.name || inv.inviter?.email || "Admin"}</td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => setRevokeInviteTarget(inv.id)}
                            className="px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs transition"
                          >
                            Revoke Invite
                          </button>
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

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 6: INVITATION HISTORY (BUG #1 COMPLEMENT) */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "invite-history" && (
        <div className="space-y-4">
          <div className="bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800">
            <h3 className="text-sm font-bold text-white">Historical Staff Invitations</h3>
            <p className="text-xs text-zinc-400">
              Audit log of all past invitations: Accepted, Revoked, and Expired.
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-900 text-zinc-400 border-b border-zinc-800 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Recipient Email</th>
                    <th className="py-3 px-4">Branch & Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Resolution Date</th>
                    <th className="py-3 px-4">Invited Date</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {historyInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-zinc-500">
                        No historical staff invitations recorded yet.
                      </td>
                    </tr>
                  ) : (
                    historyInvitations.map((inv) => {
                      const isAccepted = Boolean(inv.acceptedAt);
                      const isRevoked = inv.status === "REVOKED";
                      return (
                        <tr key={inv.id} className="hover:bg-zinc-800/20 transition">
                          <td className="py-3 px-4 font-mono text-white">
                            <div className="flex items-center gap-2">
                              <span>{inv.email}</span>
                              {inv.isFormerStaff && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                  Former Staff
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-zinc-400">
                            {inv.branchCode || "SUPPORT"} &middot; {ROLE_LABELS[inv.role] || inv.role}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                                isAccepted
                                  ? inv.isFormerStaff
                                    ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                    : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  : isRevoked
                                  ? "bg-red-500/10 text-red-400 border border-red-500/20"
                                  : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                              }`}
                            >
                              {isAccepted
                                ? inv.isFormerStaff
                                  ? "ACCEPTED (FORMER STAFF)"
                                  : "ACCEPTED"
                                : isRevoked
                                ? "REVOKED"
                                : "EXPIRED"}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-zinc-400">
                            {inv.acceptedAt
                              ? new Date(inv.acceptedAt).toLocaleDateString()
                              : inv.revokedAt
                              ? new Date(inv.revokedAt).toLocaleDateString()
                              : new Date(inv.expiresAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4 font-mono text-zinc-500">
                            {new Date(inv.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isSuperAdmin && (
                              <button
                                onClick={() => handleArchiveInvite(inv.id)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition"
                                title="Archive this historical invitation from the view"
                              >
                                Archive
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 7: ACCESS REQUESTS & 4-EYES APPROVALS */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "requests" && (
        <ApprovalCenter
          currentUserId={currentUserId}
          isSuperAdmin={isSuperAdmin}
          accessRequests={accessRequests}
          staff={staff}
          branches={branches}
          onRefresh={fetchAllData}
        />
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 8: STAFF SECURITY & SESSIONS */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "security" && (
        <div className="space-y-6">
          {/* Security KPI Summary */}
          {securityData && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800">
                <div className="text-zinc-400 text-xs mb-1">Total Active Staff</div>
                <div className="text-2xl font-bold font-mono text-white">{securityData.metrics.totalStaff}</div>
              </div>
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800">
                <div className="text-zinc-400 text-xs mb-1">2FA / MFA Adoption</div>
                <div className="text-2xl font-bold font-mono text-emerald-400">
                  {securityData.metrics.twoFactorCompliant} / {securityData.metrics.totalStaff}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800">
                <div className="text-zinc-400 text-xs mb-1">Active Sessions Total</div>
                <div className="text-2xl font-bold font-mono text-purple-400">
                  {securityData.metrics.activeSessionsTotal}
                </div>
              </div>
            </div>
          )}

          {/* Security Table */}
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-900 text-zinc-400 border-b border-zinc-800 uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Branch & Role</th>
                    <th className="py-3 px-4">MFA Status</th>
                    <th className="py-3 px-4">Last Login</th>
                    <th className="py-3 px-4">Active Sessions</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {securityData?.staff.map((s) => (
                    <tr key={s.id} className="hover:bg-zinc-800/20 transition">
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-white">{s.name || s.email}</div>
                        <div className="text-zinc-500 font-mono text-[11px]">{s.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-400">
                        {s.branch} &middot; {s.staffRole}
                      </td>
                      <td className="py-3.5 px-4">
                        {s.mfaEnabled ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                            2FA ACTIVE
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            2FA DISABLED
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-zinc-400">
                        {s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString() : "Never"}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-mono text-purple-300 font-semibold">{s.activeSessionsCount}</span> session(s)
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            onClick={() => setSessionViewerUser(s)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition"
                          >
                            Inspect Sessions
                          </button>
                          {s.activeSessionsCount > 0 && (
                            <button
                              onClick={() => handleRevokeSession(s.id)}
                              className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition"
                            >
                              Force Logout
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 1: INVITE STAFF MEMBER */}
      {/* ---------------------------------------------------------------------- */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-purple-400" />
                <span>Invite Staff Member</span>
              </h3>
              <button onClick={() => setInviteModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSendInvite} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Staff Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="agent@edclipse.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Operational Branch</label>
                  <select
                    value={inviteBranch}
                    onChange={(e) => {
                      setInviteBranch(e.target.value);
                      if (e.target.value === "SUPPORT") setInviteRole("SUPPORT_AGENT");
                      if (e.target.value === "BILLING") setInviteRole("BILLING_ADMIN");
                      if (e.target.value === "PLATFORM") setInviteRole("PLATFORM_ADMIN");
                    }}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="SUPPORT">Support Branch</option>
                    <option value="BILLING">Billing Branch</option>
                    <option value="PLATFORM">Platform Branch</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Initial Staff Role</label>
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    {inviteBranch === "SUPPORT" && (
                      <>
                        <option value="SUPPORT_AGENT">Support Agent (Tier 1)</option>
                        <option value="SENIOR_SUPPORT_SPECIALIST">Senior Support Specialist</option>
                        <option value="SUPPORT_ADMIN">Support Operations Lead</option>
                      </>
                    )}
                    {inviteBranch === "BILLING" && (
                      <>
                        <option value="BILLING_ADMIN">Billing Administrator</option>
                        <option value="FINANCE_OFFICER">Finance Officer</option>
                        <option value="REFUND_SPECIALIST">Refund Specialist</option>
                      </>
                    )}
                    {inviteBranch === "PLATFORM" && (
                      <>
                        <option value="PLATFORM_ADMIN">Platform Administrator</option>
                        <option value="CONTENT_MANAGER">Content Manager</option>
                        <option value="COMMUNITY_MODERATOR">Community Moderator</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Initial Operational Team (Optional)
                </label>
                <select
                  value={inviteTeam}
                  onChange={(e) => setInviteTeam(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                >
                  <option value="">No Team Assigned</option>
                  {teams
                    .filter((t) => t.branch.code === inviteBranch)
                    .map((t) => (
                      <option key={t.id} value={t.code}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingInvite}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-purple-600/20 transition flex items-center gap-2"
                >
                  {submittingInvite ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                  <span>Dispatch Invitation</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 2: REMOVE FROM STAFF (BUG #2 FIX) */}
      {/* ---------------------------------------------------------------------- */}
      {removeStaffTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-red-500/40 shadow-2xl p-6 space-y-4">
            <div className="flex items-center space-x-3 text-red-400">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
                <UserX className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Remove From Platform Staff</h3>
                <p className="text-xs text-red-400/90">
                  {removeStaffTarget.name || removeStaffTarget.email} ({removeStaffTarget.role})
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-red-950/30 border border-red-500/30 text-xs text-zinc-300 space-y-2">
              <div className="font-semibold text-red-300">Staff Removal Protocol:</div>
              <ul className="list-disc pl-4 space-y-1 text-zinc-400">
                <li>Reverts user role to <strong>STUDENT</strong>.</li>
                <li>Immediately invalidates all active staff sessions and browser credentials.</li>
                <li>Clears operational team memberships and branch assignments.</li>
                <li>Reassigns or unassigns any active support conversations.</li>
                <li className="text-emerald-400 font-medium">
                  <strong>Preserved:</strong> Student course enrollments, learning progress, wallet balance, and audit
                  logs remain completely intact.
                </li>
              </ul>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                Audit Reason for Removal <span className="text-red-400">*</span>
              </label>
              <textarea
                required
                rows={2}
                placeholder="e.g. End of contract, departure from team, or operational restructuring..."
                value={removeReason}
                onChange={(e) => setRemoveReason(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setRemoveStaffTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteRemoveStaff}
                disabled={isRemovingStaff || !removeReason.trim()}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-red-600/20 transition flex items-center gap-2"
              >
                {isRemovingStaff ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                <span>Execute Staff Removal</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 3: BRANCH & ROLE TRANSFER */}
      {/* ---------------------------------------------------------------------- */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ArrowRight className="w-5 h-5 text-purple-400" />
                <span>Transfer Branch or Role</span>
              </h3>
              <button onClick={() => setTransferTarget(null)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-zinc-400">
              Transferring <strong className="text-white">{transferTarget.name || transferTarget.email}</strong>.
              Changing branch automatically clears conflicting individual overrides and aligns permissions with the new branch ceiling.
            </div>

            <form onSubmit={handleExecuteTransfer} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Destination Branch</label>
                  <select
                    value={transferBranch}
                    onChange={(e) => {
                      setTransferBranch(e.target.value);
                      if (e.target.value === "SUPPORT") setTransferRole("SUPPORT_AGENT");
                      if (e.target.value === "BILLING") setTransferRole("BILLING_ADMIN");
                      if (e.target.value === "PLATFORM") setTransferRole("PLATFORM_ADMIN");
                    }}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="SUPPORT">Support Branch</option>
                    <option value="BILLING">Billing Branch</option>
                    <option value="PLATFORM">Platform Branch</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">New Staff Role</label>
                  <select
                    value={transferRole}
                    onChange={(e) => setTransferRole(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    {transferBranch === "SUPPORT" && (
                      <>
                        <option value="SUPPORT_AGENT">Support Agent (Tier 1)</option>
                        <option value="SENIOR_SUPPORT_SPECIALIST">Senior Support Specialist</option>
                        <option value="SUPPORT_ADMIN">Support Operations Lead</option>
                      </>
                    )}
                    {transferBranch === "BILLING" && (
                      <>
                        <option value="BILLING_ADMIN">Billing Administrator</option>
                        <option value="FINANCE_OFFICER">Finance Officer</option>
                        <option value="REFUND_SPECIALIST">Refund Specialist</option>
                      </>
                    )}
                    {transferBranch === "PLATFORM" && (
                      <>
                        <option value="PLATFORM_ADMIN">Platform Administrator</option>
                        <option value="CONTENT_MANAGER">Content Manager</option>
                        <option value="COMMUNITY_MODERATOR">Community Moderator</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* READ-ONLY SIMULATED IMPACT PREVIEW (BEFORE CONFIRMATION) */}
              <div className="p-3 bg-zinc-950/80 rounded-xl border border-purple-900/30 text-xs space-y-2">
                <div className="text-[11px] font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Transfer Impact Simulation</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-zinc-900/80 p-2 rounded-lg border border-zinc-800">
                    <span className="text-zinc-500 block text-[10px]">Branch Boundary</span>
                    <span className="text-zinc-300 font-medium">
                      {transferTarget.staffBranch?.code || "UNASSIGNED"} ➔ <strong className="text-purple-300">{transferBranch}</strong>
                    </span>
                  </div>
                  <div className="bg-zinc-900/80 p-2 rounded-lg border border-zinc-800">
                    <span className="text-zinc-500 block text-[10px]">Role Elevation / Assignment</span>
                    <span className="text-zinc-300 font-medium">
                      {transferTarget.staffRole?.code || transferTarget.role} ➔ <strong className="text-purple-300">{transferRole}</strong>
                    </span>
                  </div>
                </div>
                <div className="space-y-1 pt-1 text-[11px] text-zinc-400 border-t border-zinc-800/80">
                  <div className="flex items-center justify-between">
                    <span>Operational Teams:</span>
                    <span className="text-amber-400 font-medium">Auto-cleared (reassign in destination)</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Active Temporary Grants:</span>
                    <span className="text-rose-400 font-medium">{transferTarget.temporaryPermissions?.length || 0} active revoked</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Active Peer Delegations:</span>
                    <span className="text-rose-400 font-medium">All active revoked</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Browser Sessions:</span>
                    <span className="text-amber-400 font-medium">Force-invalidated (sessionVersion++)</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Active Support Tickets:</span>
                    <span className="text-zinc-300 font-medium font-mono">{transferTarget._count?.assignedSupportTickets || 0} open</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Reason for Transfer</label>
                <input
                  type="text"
                  placeholder="e.g. Operational cross-skilling or departmental reassignment"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setTransferTarget(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingTransfer}
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold transition flex items-center gap-2"
                >
                  {isSubmittingTransfer ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                  <span>Execute Transfer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 4: INDIVIDUAL OVERRIDES */}
      {/* ---------------------------------------------------------------------- */}
      {overrideTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-3xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3 flex-shrink-0">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-purple-400" />
                  <span>Individual Permission Overrides</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Target: <strong className="text-white">{overrideTarget.name || overrideTarget.email}</strong> &middot;{" "}
                  {overrideTarget.staffBranch?.name || "Support"} Branch &middot; {overrideTarget.role}
                </p>
              </div>
              <button onClick={() => setOverrideTarget(null)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Overrides Filter & Reset */}
            <div className="flex items-center justify-between gap-3 flex-shrink-0">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filter permissions..."
                  value={overrideSearch}
                  onChange={(e) => setOverrideSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none"
                />
              </div>

              <button
                onClick={handleResetAllOverrides}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-medium transition flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset All to Defaults</span>
              </button>
            </div>

            {/* Permissions List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
              {allPermissions
                .filter((p) => {
                  if (p.isOwnerOnly) return false;
                  if (overrideSearch.trim()) {
                    const q = overrideSearch.toLowerCase();
                    return p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q);
                  }
                  return true;
                })
                .map((perm) => {
                  const targetBranchCode = overrideTarget.staffBranch?.code || "SUPPORT";
                  const ceilingForBranch = branchCeilings[targetBranchCode] || [];
                  const isBlockedByCeiling = !ceilingForBranch.includes(perm.key);
                  const currentOverride = targetOverrides[perm.key] || "DEFAULT";

                  return (
                    <div
                      key={perm.key}
                      className="flex items-center justify-between p-3 rounded-xl bg-zinc-950/60 border border-zinc-800/80 text-xs"
                    >
                      <div className="space-y-0.5 max-w-md">
                        <div className="font-semibold text-white flex items-center gap-2">
                          <span>{perm.label}</span>
                          {isBlockedByCeiling && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] font-mono">
                              CEILING LOCKED
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono">{perm.key}</div>
                        <div className="text-[11px] text-zinc-400">{perm.description}</div>
                      </div>

                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => handleInspect(overrideTarget.id, overrideTarget.name || overrideTarget.email || "Staff", perm.key)}
                          className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition"
                          title="Inspect Canonical Resolution"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex items-center bg-zinc-900 rounded-xl p-1 border border-zinc-800">
                          {(["DEFAULT", "ALLOW", "DENY"] as const).map((effect) => {
                            const isSelected = currentOverride === effect;
                            const isAllowDisabled = effect === "ALLOW" && isBlockedByCeiling;

                            return (
                              <button
                                key={effect}
                                disabled={isAllowDisabled || isSavingOverride === perm.key}
                                onClick={() => handleSetOverride(perm.key, effect)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-mono font-medium transition ${
                                  isSelected
                                    ? effect === "ALLOW"
                                      ? "bg-emerald-600 text-white font-bold"
                                      : effect === "DENY"
                                      ? "bg-red-600 text-white font-bold"
                                      : "bg-zinc-700 text-white font-bold"
                                    : "text-zinc-400 hover:text-zinc-200"
                                } ${isAllowDisabled ? "opacity-30 cursor-not-allowed" : ""}`}
                              >
                                {effect}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="flex justify-end pt-3 border-t border-zinc-800 flex-shrink-0">
              <button
                onClick={() => setOverrideTarget(null)}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 5: PERMISSION INSPECTOR */}
      {/* ---------------------------------------------------------------------- */}
      {inspectorData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Eye className="w-5 h-5 text-purple-400" />
                <span>Permission Resolution Diagnosis</span>
              </h3>
              <button onClick={() => setInspectorData(null)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-zinc-300 space-y-1">
              <div>
                Staff Member: <strong className="text-white">{inspectorData.userName}</strong>
              </div>
              <div>
                Permission Key: <strong className="text-purple-300 font-mono">{inspectorData.permissionKey}</strong>
              </div>
            </div>

            {/* Resolution Pipeline Cards */}
            <div className="space-y-2 text-xs font-mono">
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span>1. Owner Boundary:</span>
                <span className="text-zinc-400">{inspectorData.details.isOwner ? "PASS (Owner)" : "N/A"}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span>2. Branch Ceiling:</span>
                <span
                  className={inspectorData.details.withinBranchCeiling ? "text-emerald-400" : "text-red-400"}
                >
                  {inspectorData.details.withinBranchCeiling ? "PERMITTED" : "BLOCKED BY CEILING"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span>3. Role Default:</span>
                <span className={inspectorData.details.roleDefaultGranted ? "text-emerald-400" : "text-zinc-500"}>
                  {inspectorData.details.roleDefaultGranted ? "GRANTED" : "NOT GRANTED"}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span>4. Individual Override:</span>
                <span className="text-zinc-400">{inspectorData.details.overrideEffect || "NONE (DEFAULT)"}</span>
              </div>
              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                <span>5. Temporary Grant:</span>
                <span className="text-zinc-400">{inspectorData.details.temporaryActive ? "ACTIVE" : "NONE"}</span>
              </div>
              <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-center justify-between font-bold">
                <span className="text-white">FINAL EFFECTIVE ACCESS:</span>
                <span
                  className={`text-sm ${
                    inspectorData.details.effectiveAuthorized ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {inspectorData.details.effectiveAuthorized ? "AUTHORIZED" : "DENIED"}
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-zinc-800">
              <button
                onClick={() => setInspectorData(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
              >
                Close Diagnosis
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 6: ROLE CHANGE SIMULATOR */}
      {/* ---------------------------------------------------------------------- */}
      {simModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-2xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3 flex-shrink-0">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Activity className="w-5 h-5 text-purple-400" />
                <span>Simulate Role & Permission Impact</span>
              </h3>
              <button onClick={() => setSimModalOpen(false)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center space-x-3 flex-shrink-0">
              <label className="text-xs font-semibold text-zinc-300">Test Role:</label>
              <select
                value={simRole}
                onChange={(e) => {
                  setSimRole(e.target.value);
                  handleRunSimulation(e.target.value);
                }}
                className="px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
              >
                {Object.keys(roleDefaults).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            {/* Simulation Results */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
              {simResult ? (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-zinc-950/60 border border-zinc-800 text-xs space-y-1">
                    <div>
                      Branch: <strong className="text-purple-300">{simResult.branch}</strong>
                    </div>
                    <div>
                      Active Members Affected: <strong className="text-white">{simResult.affectedStaffCount}</strong>
                    </div>
                  </div>

                  <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                    Simulated Effective Permissions ({simResult.effectivePermissions?.length || 0})
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {simResult.effectivePermissions?.map((p: string) => (
                      <span
                        key={p}
                        className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-950/30 text-emerald-300 border border-emerald-500/20"
                      >
                        {p}
                      </span>
                    ))}
                  </div>

                  {/* Navigation Modules Impact */}
                  {simResult.modulesGained && simResult.modulesGained.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                      <h4 className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider">
                        Navigation Modules Gained (+{simResult.modulesGained.length})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {simResult.modulesGained.map((m: string) => (
                          <span
                            key={m}
                            className="px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-950/40 text-emerald-300 border border-emerald-500/30"
                          >
                            +{m}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {simResult.modulesLost && simResult.modulesLost.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                      <h4 className="text-[11px] font-semibold text-rose-400 uppercase tracking-wider">
                        Navigation Modules Lost (-{simResult.modulesLost.length})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {simResult.modulesLost.map((m: string) => (
                          <span
                            key={m}
                            className="px-2 py-0.5 rounded text-[10px] font-medium bg-rose-950/40 text-rose-300 border border-rose-500/30"
                          >
                            -{m}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center text-zinc-500 text-xs">
                  {isSimulating ? "Calculating simulation..." : "Select a role to run simulation."}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-zinc-800 flex-shrink-0">
              <button
                onClick={() => setSimModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 7: ADD TEAM MEMBER */}
      {/* ---------------------------------------------------------------------- */}
      {addTeamMemberModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-purple-400" />
                <span>Add Member to {addTeamMemberModal.name}</span>
              </h3>
              <button onClick={() => setAddTeamMemberModal(null)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Select Staff Member</label>
                <select
                  value={selectedAddUserId}
                  onChange={(e) => setSelectedAddUserId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                >
                  <option value="">Choose active staff member...</option>
                  {staff
                    .filter((s) => s.staffStatus === "ACTIVE" && s.role !== "SUPER_ADMIN")
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name || s.email} ({s.role})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="primaryTeamCheck"
                  checked={isPrimaryTeamMember}
                  onChange={(e) => setIsPrimaryTeamMember(e.target.checked)}
                  className="rounded bg-zinc-950 border-zinc-800 text-purple-600 focus:ring-purple-500"
                />
                <label htmlFor="primaryTeamCheck" className="text-xs text-zinc-300 cursor-pointer">
                  Designate as primary operational team for routing
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setAddTeamMemberModal(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddTeamMember}
                disabled={isAddingTeamMember || !selectedAddUserId}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold transition"
              >
                {isAddingTeamMember ? "Assigning..." : "Assign to Team"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 8: SESSION VIEWER */}
      {/* ---------------------------------------------------------------------- */}
      {sessionViewerUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Laptop className="w-5 h-5 text-purple-400" />
                  <span>Active Browser Sessions</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">{sessionViewerUser.name || sessionViewerUser.email}</p>
              </div>
              <button onClick={() => setSessionViewerUser(null)} className="text-zinc-500 hover:text-zinc-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1 scrollbar-thin">
              {sessionViewerUser.sessions.length === 0 ? (
                <div className="py-8 text-center text-zinc-500 text-xs">No active sessions found.</div>
              ) : (
                sessionViewerUser.sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs flex items-center justify-between"
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono text-white text-[11px]">IP: {sess.ipAddress || "Unknown"}</div>
                      <div className="text-[10px] text-zinc-500 truncate max-w-xs">{sess.userAgent || "Browser"}</div>
                      <div className="text-[10px] text-zinc-400 font-mono">
                        Expires: {new Date(sess.expiresAt).toLocaleString()}
                      </div>
                    </div>

                    <button
                      onClick={() => handleRevokeSession(sessionViewerUser.id, sess.id)}
                      className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-medium transition"
                    >
                      Revoke
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end pt-3 border-t border-zinc-800">
              <button
                onClick={() => setSessionViewerUser(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* CONFIRMATION: REVOKE INVITATION */}
      {/* ---------------------------------------------------------------------- */}
      <ConfirmDialog
        isOpen={Boolean(revokeInviteTarget)}
        title="Revoke Staff Invitation"
        description="Are you sure you want to revoke this pending staff invitation? The link will be permanently invalidated and moved to Invitation History."
        confirmLabel="Revoke Invitation"
        cancelLabel="Keep Active"
        isDestructive={true}
        isLoading={isRevokingInvite}
        onConfirm={handleExecuteRevokeInvite}
        onClose={() => setRevokeInviteTarget(null)}
      />

      {/* ---------------------------------------------------------------------- */}
      {/* CONFIRMATION: SUSPEND / RESTORE STAFF */}
      {/* ---------------------------------------------------------------------- */}
      <ConfirmDialog
        isOpen={Boolean(suspendStaffTarget)}
        title={suspendStaffTarget?.action === "RESTORE" ? "Restore Staff Access" : "Suspend Staff Access"}
        description={
          suspendStaffTarget?.action === "RESTORE"
            ? `Are you sure you want to restore staff operations access for ${suspendStaffTarget?.name}?`
            : `Are you sure you want to temporarily suspend staff access for ${suspendStaffTarget?.name}? Their active sessions will be terminated.`
        }
        confirmLabel={suspendStaffTarget?.action === "RESTORE" ? "Restore Access" : "Suspend Access"}
        cancelLabel="Cancel"
        isDestructive={suspendStaffTarget?.action !== "RESTORE"}
        isLoading={isTogglingSuspend}
        onConfirm={handleExecuteSuspendRestore}
        onClose={() => setSuspendStaffTarget(null)}
      />

      {/* ---------------------------------------------------------------------- */}
      {/* STAFF 360° PROFILE DRAWER */}
      {/* ---------------------------------------------------------------------- */}
      <Staff360Drawer
        isOpen={Boolean(staff360TargetId)}
        onClose={() => setStaff360TargetId(null)}
        staffId={staff360TargetId}
        currentUserId={currentUserId}
        isSuperAdmin={isSuperAdmin}
        onRefreshParent={fetchAllData}
      />

      {/* ---------------------------------------------------------------------- */}
      {/* CUSTOM ROLE BUILDER MODAL */}
      {/* ---------------------------------------------------------------------- */}
      <CustomRoleBuilderModal
        isOpen={customRoleModalOpen}
        onClose={() => setCustomRoleModalOpen(false)}
        branches={branches}
        roles={rolesList}
        allPermissions={allPermissions}
        branchCeilings={branchCeilings}
        ownerOnlyPermissions={ownerOnlyPermissions}
        onSuccess={fetchAllData}
      />

      {/* ---------------------------------------------------------------------- */}
      {/* BRANCH CEILING MODAL */}
      {/* ---------------------------------------------------------------------- */}
      {editCeilingBranch && (
        <BranchCeilingModal
          branch={{
            id: editCeilingBranch.id,
            code: editCeilingBranch.code,
            name: editCeilingBranch.name,
            description: editCeilingBranch.description || undefined,
            ceiling: editCeilingBranch.ceiling || [],
            activeStaffCount: editCeilingBranch.activeStaffCount,
          }}
          isOwner={isSuperAdmin}
          onClose={() => setEditCeilingBranch(null)}
          onUpdated={() => {
            setEditCeilingBranch(null);
            setSuccessMsg("Branch boundary ceiling updated successfully.");
            fetchAllData();
          }}
        />
      )}
    </div>
  );
}
