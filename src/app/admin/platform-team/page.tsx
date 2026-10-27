"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Users,
  Shield,
  ShieldAlert,
  UserPlus,
  Mail,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  Check,
  X,
  ChevronRight,
  Filter,
  Sliders,
  Activity,
  Layers,
  Clock,
  Laptop,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Staff360Drawer } from "@/components/admin/Staff360Drawer";
import { ConsoleAccessDesigner } from "@/components/admin/ConsoleAccessDesigner";
import { ApprovalCenter } from "@/components/admin/ApprovalCenter";
import { BreakGlassBanner } from "@/components/admin/BreakGlassBanner";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";
import { FRIENDLY_PERMISSION_CATEGORIES } from "@/lib/permissions/friendly-sections";
import {
  STAFF_ROLES_3_0,
  ROLE_METADATA_3_0,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  PERMISSION_REGISTRY,
  StaffRoleCode3,
  getAllPrerequisites,
  getDependentPermissions,
  BRANCH_CEILINGS,
} from "@/lib/permissions/registry";
import {
  ROLE_DEFAULT_CAPABILITIES_4_0,
} from "@/lib/permissions/capability-registry-4-0";

// -----------------------------------------------------------------------------
// TYPES & DATA STRUCTURES
// -----------------------------------------------------------------------------

interface StaffMember {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  isPlatformOwner?: boolean;
  status: string;
  staffStatus: string;
  staffRemovalReason?: string | null;
  staffSuspensionReason?: string | null;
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
  }>;
  _count?: {
    assignedSupportTickets: number;
    sessions: number;
  };
}

interface Invitation {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt?: string | null;
  createdAt: string;
  note?: string | null;
  inviter?: {
    name: string | null;
    email: string | null;
  };
}

interface RoleApiRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  hierarchyLevel: number;
  isSystemRole: boolean;
  isArchived: boolean;
  activeMemberCount: number;
  defaultPermissions: string[];
}

export default function PlatformTeamPage() {
  const router = useRouter();
  const { refreshPermissions } = useAdminPermissions();

  // Navigation Tabs: 3 Primary + optional Founder-only tab
  const [activeTab, setActiveTab] = useState<"staff" | "roles" | "invitations" | "advanced_security">("staff");

  // One-Role-At-A-Time Editor State
  const [selectedRoleCode, setSelectedRoleCode] = useState<StaffRoleCode3 | null>(null);
  const [editedRolePermissions, setEditedRolePermissions] = useState<Set<string>>(new Set());
  const [rolePermSearch, setRolePermSearch] = useState("");
  const [isSavingRole, setIsSavingRole] = useState(false);

  // Loading & Notifications
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Auth Context
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [canEditPermissions, setCanEditPermissions] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // Data Collections
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [rolesList, setRolesList] = useState<RoleApiRecord[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<Invitation[]>([]);
  const [historyInvitations, setHistoryInvitations] = useState<Invitation[]>([]);
  const [accessRequests, setAccessRequests] = useState<any[]>([]);
  const [securityData, setSecurityData] = useState<any | null>(null);

  // Selected Staff for Staff 360 Drawer
  const [staff360TargetId, setStaff360TargetId] = useState<string | null>(null);

  // Selected Staff for Full-Page Console Access Designer
  const [designerStaffId, setDesignerStaffId] = useState<string | null>(null);

  // Staff Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Invite Modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffRoleCode3>("SUPPORT");
  const [inviteNote, setInviteNote] = useState("");
  const [submittingInvite, setSubmittingInvite] = useState(false);

  // Revoke / Resend Invite
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);
  const [resendingInviteId, setResendingInviteId] = useState<string | null>(null);

  // ---------------------------------------------------------------------------
  // DATA FETCHING
  // ---------------------------------------------------------------------------

  const fetchAllData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffRes, invitesRes, rolesRes, reqsRes, secRes] = await Promise.all([
        fetch("/api/admin/staff"),
        fetch("/api/admin/staff/invite?view=ALL"),
        fetch("/api/admin/staff/roles"),
        fetch("/api/admin/staff/requests"),
        fetch("/api/admin/staff/security"),
      ]);

      const [staffData, invitesData, rolesData, reqsData, secData] = await Promise.all([
        staffRes.json(),
        invitesRes.json(),
        rolesRes.json(),
        reqsRes.json(),
        secRes.json(),
      ]);

      if (staffRes.ok) {
        setStaff(staffData.staff || []);
        setIsSuperAdmin(Boolean(staffData.isSuperAdmin));
        setCanEditPermissions(Boolean(staffData.canEditPermissions));
        setCurrentUserId(staffData.currentUserId || null);
      }
      if (rolesRes.ok) {
        setRolesList(rolesData.roles || []);
      }
      if (invitesRes.ok) {
        setPendingInvitations(invitesData.pendingInvitations || []);
        setHistoryInvitations(invitesData.historyInvitations || []);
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

  // When a role is opened in One-Role-At-A-Time Editor, populate permissions
  useEffect(() => {
    if (!selectedRoleCode) {
      setEditedRolePermissions(new Set());
      setRolePermSearch("");
      return;
    }

    const apiRole = rolesList.find((r) => r.code === selectedRoleCode);
    if (apiRole && apiRole.defaultPermissions && apiRole.defaultPermissions.length > 0) {
      setEditedRolePermissions(new Set(apiRole.defaultPermissions));
    } else {
      const defaultPreset = DEFAULT_ROLE_PERMISSIONS_3_0[selectedRoleCode] || [];
      setEditedRolePermissions(new Set(defaultPreset));
    }
    setRolePermSearch("");
  }, [selectedRoleCode, rolesList]);

  // ---------------------------------------------------------------------------
  // HANDLERS
  // ---------------------------------------------------------------------------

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
          role: inviteRole,
          note: inviteNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send invitation");
      setSuccessMsg(`Invitation successfully dispatched to ${inviteEmail}.`);
      setInviteModalOpen(false);
      setInviteEmail("");
      setInviteNote("");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingInvite(false);
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    try {
      setRevokingInviteId(invitationId);
      const res = await fetch(`/api/admin/staff/invite?invitationId=${encodeURIComponent(invitationId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to cancel invitation");
      setSuccessMsg("Invitation cancelled successfully.");
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setRevokingInviteId(null);
    }
  };

  const handleResendInvite = async (invitation: Invitation) => {
    try {
      setResendingInviteId(invitation.id);
      const res = await fetch("/api/admin/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: invitation.email,
          role: invitation.role,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to resend invitation");
      setSuccessMsg(`Fresh invitation dispatched to ${invitation.email}.`);
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setResendingInviteId(null);
    }
  };

  const handleToggleRolePermission = (permId: string) => {
    if (selectedRoleCode === "FOUNDER") return; // Founder permissions are immutable

    const permDef = PERMISSION_REGISTRY.find((p) => p.id === permId);
    if (!permDef) return;

    setError(null);

    if (editedRolePermissions.has(permId)) {
      // Check if any currently enabled permission depends on permId
      const activeDependents = getDependentPermissions(permId).filter((depId) =>
        editedRolePermissions.has(depId)
      );

      if (activeDependents.length > 0) {
        const depLabels = activeDependents
          .map((id) => PERMISSION_REGISTRY.find((p) => p.id === id)?.label || id)
          .join(", ");
        setError(
          `Cannot disable "${permDef.label}" because active capabilities (${depLabels}) depend on it. Disable those dependent capabilities first.`
        );
        return;
      }

      setEditedRolePermissions((prev) => {
        const next = new Set(prev);
        next.delete(permId);
        return next;
      });
      setSuccessMsg(`Disabled capability: ${permDef.label}.`);
    } else {
      // Enabling: resolve all recursive prerequisites
      const prereqs = getAllPrerequisites(permId);
      const missingPrereqs = prereqs.filter((p) => !editedRolePermissions.has(p));

      setEditedRolePermissions((prev) => {
        const next = new Set(prev);
        next.add(permId);
        missingPrereqs.forEach((p) => next.add(p));
        return next;
      });

      if (missingPrereqs.length > 0) {
        const missingLabels = missingPrereqs
          .map((p) => PERMISSION_REGISTRY.find((def) => def.id === p)?.label || p)
          .join(", ");
        setSuccessMsg(
          `Enabled "${permDef.label}" and automatically activated required prerequisites: ${missingLabels}.`
        );
      } else {
        setSuccessMsg(`Enabled capability: ${permDef.label}.`);
      }
    }
  };

  const handleResetRoleToDefaults = () => {
    if (!selectedRoleCode) return;
    const defaults = DEFAULT_ROLE_PERMISSIONS_3_0[selectedRoleCode] || [];
    setEditedRolePermissions(new Set(defaults));
    setSuccessMsg(`Reset permissions to ${ROLE_METADATA_3_0[selectedRoleCode].name} defaults.`);
  };

  const handleSaveRolePermissions = async () => {
    if (!selectedRoleCode || selectedRoleCode === "FOUNDER") return;
    setIsSavingRole(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleCode: selectedRoleCode,
          defaultPermissions: Array.from(editedRolePermissions),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save role permissions");
      setSuccessMsg(`Capabilities for ${ROLE_METADATA_3_0[selectedRoleCode].name} updated successfully.`);
      fetchAllData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSavingRole(false);
    }
  };

  const designerStaffMember = useMemo(() => {
    if (!designerStaffId) return null;
    return staff.find((s) => s.id === designerStaffId) || null;
  }, [staff, designerStaffId]);

  const handleSaveStaffDesignerOverrides = async (
    overrides: Array<{ permissionKey: string; effect: "ALLOW" | "DENY" | "DEFAULT"; reason?: string }>
  ) => {
    if (!designerStaffMember) return;
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "BATCH_USER_OVERRIDES",
          userId: designerStaffMember.id,
          overrides: overrides.map((o) => ({
            permissionKey: o.permissionKey,
            permission: o.permissionKey,
            effect: o.effect,
            reason: o.reason || "Updated via Console Access Designer",
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update personal overrides");
      setSuccessMsg(`Personal permissions for ${designerStaffMember.name || designerStaffMember.email} saved successfully.`);
      await fetchAllData();
      refreshPermissions();
      router.refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  };

  const handleSaveRoleDesignerPermissions = async (newPermissions: string[]) => {
    if (!selectedRoleCode || selectedRoleCode === "FOUNDER") return;
    setIsSavingRole(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/roles", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleCode: selectedRoleCode,
          defaultPermissions: newPermissions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save role permissions");
      setSuccessMsg(`Capabilities for ${ROLE_METADATA_3_0[selectedRoleCode].name} updated successfully.`);
      await fetchAllData();
      refreshPermissions();
      router.refresh();
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setIsSavingRole(false);
    }
  };

  // ---------------------------------------------------------------------------
  // FILTERED COLLECTIONS
  // ---------------------------------------------------------------------------

  const filteredStaff = useMemo(() => {
    return staff.filter((member) => {
      // Query search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = member.name?.toLowerCase().includes(q);
        const matchesEmail = member.email?.toLowerCase().includes(q);
        if (!matchesName && !matchesEmail) return false;
      }

      // Role filter
      if (roleFilter !== "ALL") {
        const effectiveRole = member.staffRole?.code || member.role;
        if (effectiveRole !== roleFilter) return false;
      }

      // Status filter
      if (statusFilter !== "ALL") {
        if (member.staffStatus !== statusFilter) return false;
      }

      return true;
    });
  }, [staff, searchQuery, roleFilter, statusFilter]);

  // Current user's role
  const currentUserStaff = staff.find((s) => s.id === currentUserId);
  const isFounderUser = isSuperAdmin || currentUserStaff?.role === "FOUNDER";

  return (
    <div className="w-full max-w-full min-w-0 space-y-6 pb-20 overflow-x-hidden text-stone-900 dark:text-stone-100">
      {/* Emergency Break-Glass Banner */}
      <BreakGlassBanner onSessionChanged={fetchAllData} />

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-6 w-full max-w-full min-w-0">
        <div className="min-w-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-violet-600/10 border border-violet-500/20 flex items-center justify-center text-violet-400 shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-white flex items-center gap-2 truncate">
                Staff & Permissions
                {isFounderUser && (
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-violet-600/20 text-violet-300 border border-violet-500/30 shrink-0">
                    Founder
                  </span>
                )}
              </h1>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                Manage your staff, roles, and exactly what each person can access.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => fetchAllData()}
            disabled={loading}
            className="p-2 rounded-xl dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 text-stone-500 dark:text-stone-400 hover:text-white hover:dark:border-[#272732] hover:border-stone-300 transition cursor-pointer"
            title="Refresh All Data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>

          <button
            onClick={() => setInviteModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-lg shadow-violet-600/20 flex items-center gap-2 transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Invite Staff Member</span>
          </button>
        </div>
      </div>

      {/* Notifications / Alerts */}
      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* FULL-PAGE CONSOLE ACCESS DESIGNER FOR INDIVIDUAL STAFF */}
      {designerStaffId && designerStaffMember ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between dark:bg-[#12121a] bg-white p-3 px-4 rounded-xl border dark:border-[#272732] border-stone-200">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setDesignerStaffId(null)}
                className="text-violet-400 hover:text-violet-300 transition cursor-pointer flex items-center gap-1 font-semibold"
              >
                ← Back to Staff Members
              </button>
              <span className="text-zinc-600">/</span>
              <span className="text-white font-medium">{designerStaffMember.name || designerStaffMember.email}</span>
              <span className="text-zinc-600">/</span>
              <span className="text-stone-500 dark:text-stone-400">Personal Access Designer</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300">
                {ROLE_METADATA_3_0[(designerStaffMember.staffRole?.code || designerStaffMember.role) as StaffRoleCode3]?.name || designerStaffMember.role}
              </span>
              {designerStaffMember.staffBranch && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-violet-950/60 text-violet-300 border border-violet-800/40">
                  {designerStaffMember.staffBranch.name} Branch
                </span>
              )}
            </div>
          </div>

          <ConsoleAccessDesigner
            mode="staff"
            staffMember={designerStaffMember}
            roleDefaults={
              rolesList.find((r) => r.code === (designerStaffMember.staffRole?.code || designerStaffMember.role))
                ?.defaultPermissions ||
              ROLE_DEFAULT_CAPABILITIES_4_0[designerStaffMember.staffRole?.code || designerStaffMember.role] ||
              DEFAULT_ROLE_PERMISSIONS_3_0[(designerStaffMember.staffRole?.code || designerStaffMember.role) as StaffRoleCode3] ||
              []
            }
            initialOverrides={designerStaffMember.staffOverrides?.map((p) => ({
              permission: p.permission,
              effect: p.effect as "ALLOW" | "DENY",
              reason: p.reason,
            })) || []}
            temporaryGrants={designerStaffMember.temporaryPermissions?.map((t) => ({
              permission: t.permission,
              expiresAt: t.expiresAt,
              reason: t.reason,
            })) || []}
            branchCeiling={undefined}
            onSaveStaff={handleSaveStaffDesignerOverrides}
            onBack={() => setDesignerStaffId(null)}
          />
        </div>
      ) : (
        <>
          {/* Navigation Tabs (3 Primary + Optional Founder Tab) */}
      <div className="w-full max-w-full min-w-0 border-b dark:border-[#272732] border-stone-200 overflow-x-auto pb-1 text-xs font-medium scrollbar-thin">
        <div className="flex items-center gap-1.5 min-w-max">
          <button
            onClick={() => {
              setActiveTab("staff");
              setSelectedRoleCode(null);
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition cursor-pointer ${
              activeTab === "staff"
                ? "bg-violet-600/20 text-violet-300 font-semibold border border-violet-500/30"
                : "text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Staff Members</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300 font-mono">
              {staff.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("roles")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition cursor-pointer ${
              activeTab === "roles"
                ? "bg-violet-600/20 text-violet-300 font-semibold border border-violet-500/30"
                : "text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80"
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Roles & Capabilities</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300 font-mono">
              7
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab("invitations");
              setSelectedRoleCode(null);
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition cursor-pointer ${
              activeTab === "invitations"
                ? "bg-violet-600/20 text-violet-300 font-semibold border border-violet-500/30"
                : "text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80"
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>Invitations & Former Staff</span>
            {pendingInvitations.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono font-bold">
                {pendingInvitations.length}
              </span>
            )}
          </button>

          {isFounderUser && (
            <button
              onClick={() => {
                setActiveTab("advanced_security");
                setSelectedRoleCode(null);
              }}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition cursor-pointer ${
                activeTab === "advanced_security"
                  ? "bg-rose-600/20 text-rose-300 font-semibold border border-rose-500/30"
                  : "text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 dark:bg-[#12121a] bg-white hover:dark:bg-[#181824] hover:bg-stone-50/80"
              }`}
            >
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              <span>Advanced Security</span>
              {accessRequests.filter((r) => r.status === "PENDING").length > 0 && (
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono font-bold">
                  {accessRequests.filter((r) => r.status === "PENDING").length}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 1: STAFF MEMBERS ROSTER */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "staff" && (
        <div className="space-y-4 w-full max-w-full min-w-0">
          {/* Summary Stats Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
              <span className="text-stone-500 dark:text-stone-400 text-xs block">Total Staff Members</span>
              <span className="text-xl font-bold text-white font-mono mt-0.5 block">{staff.length}</span>
            </div>
            <div className="p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
              <span className="text-stone-500 dark:text-stone-400 text-xs block">Active Staff</span>
              <span className="text-xl font-bold text-emerald-400 font-mono mt-0.5 block">
                {staff.filter((s) => s.staffStatus === "ACTIVE").length}
              </span>
            </div>
            <div className="p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
              <span className="text-stone-500 dark:text-stone-400 text-xs block">Suspended</span>
              <span className="text-xl font-bold text-amber-400 font-mono mt-0.5 block">
                {staff.filter((s) => s.staffStatus === "SUSPENDED").length}
              </span>
            </div>
            <div className="p-3.5 rounded-xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200">
              <span className="text-stone-500 dark:text-stone-400 text-xs block">Pending Invitations</span>
              <span className="text-xl font-bold text-violet-400 font-mono mt-0.5 block">
                {pendingInvitations.length}
              </span>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 dark:bg-[#12121a] bg-white p-3 rounded-2xl border dark:border-[#272732] border-stone-200 w-full max-w-full min-w-0">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff by name or email..."
                className="w-full pl-9 pr-4 py-2 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                aria-label="Filter by Role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-700 dark:text-stone-300 focus:outline-none focus:border-violet-500 cursor-pointer"
              >
                <option value="ALL">All Roles</option>
                {STAFF_ROLES_3_0.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_METADATA_3_0[r].name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-stone-700 dark:text-stone-300 focus:outline-none focus:border-violet-500 cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="SUSPENDED">Suspended Only</option>
              </select>
            </div>
          </div>

          {/* Staff Roster Table */}
          <div className="w-full max-w-full min-w-0 overflow-x-auto border dark:border-[#272732] border-stone-200 rounded-2xl dark:bg-[#12121a] bg-white">
            <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
              <thead className="dark:bg-[#181824] bg-stone-100 border-b dark:border-[#272732] border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:text-stone-400 font-mono">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">Staff Member</th>
                  <th className="py-3.5 px-4 font-semibold">Assigned Role</th>
                  <th className="py-3.5 px-4 font-semibold">Personal Overrides</th>
                  <th className="py-3.5 px-4 font-semibold">Status</th>
                  <th className="py-3.5 px-4 font-semibold">Last Active</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-stone-400 dark:text-stone-500 italic">
                      No staff members match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((member) => {
                    const effectiveRoleCode = (member.staffRole?.code || member.role) as StaffRoleCode3;
                    const roleMeta = ROLE_METADATA_3_0[effectiveRoleCode] || {
                      name: member.role,
                      rank: 99,
                      description: "",
                    };
                    const overrideCount = member.staffOverrides?.length || 0;

                    return (
                      <tr
                        key={member.id}
                        onClick={() => setStaff360TargetId(member.id)}
                        className="hover:bg-stone-50 dark:hover:bg-[#181824] transition cursor-pointer group"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 font-bold text-xs shrink-0">
                              {(member.name || member.email || "S").charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-stone-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors truncate">
                                {member.name || "Staff Member"}
                              </div>
                              <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">{member.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold ${
                              effectiveRoleCode === "FOUNDER"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                : effectiveRoleCode === "CO_FOUNDER"
                                ? "bg-purple-500/20 text-purple-300 border border-purple-500/30"
                                : effectiveRoleCode === "HEAD_ADMINISTRATOR" || effectiveRoleCode === "ADMINISTRATOR"
                                ? "bg-blue-500/20 text-blue-300 border border-blue-500/30"
                                : effectiveRoleCode === "HEAD_MODERATOR" || effectiveRoleCode === "MODERATOR"
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                            }`}
                          >
                            {roleMeta.name}
                          </span>
                        </td>

                        <td className="py-3.5 px-4">
                          {overrideCount > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-violet-950 text-violet-300 border border-violet-800/40 font-mono text-[10px]">
                              {overrideCount} override{overrideCount > 1 ? "s" : ""}
                            </span>
                          ) : (
                            <span className="text-[11px] text-stone-400 dark:text-stone-500 font-mono">Role Default</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              member.staffStatus === "ACTIVE"
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                                : "bg-amber-950 text-amber-300 border border-amber-800/40"
                            }`}
                          >
                            {member.staffStatus}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 font-mono text-[11px] text-stone-500 dark:text-stone-400">
                          {member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleDateString() : "Never"}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDesignerStaffId(member.id);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/30 text-xs font-semibold transition cursor-pointer"
                            >
                              Manage Access
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setStaff360TargetId(member.id);
                              }}
                              className="px-2.5 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 hover:text-white text-xs font-medium transition cursor-pointer"
                            >
                              360 View
                            </button>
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
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 2: ROLES & CAPABILITIES (Grid of 7 or One-Role-At-A-Time Editor) */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "roles" && (
        <div className="space-y-6 w-full max-w-full min-w-0">
          {selectedRoleCode === null ? (
            /* 7 Canonical Role Cards View */
            <div className="space-y-4">
              <div className="p-4 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 text-xs text-stone-500 dark:text-stone-400 flex items-start gap-3">
                <Shield className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-white text-sm">7 Platform Roles</h3>
                  <p className="mt-0.5 leading-relaxed">
                    Each role represents a job title with standard capability defaults. Founder holds all 71
                    permissions as the root platform owner. Click on any role to view or customize its default
                    capabilities.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {STAFF_ROLES_3_0.map((roleCode) => {
                  const meta = ROLE_METADATA_3_0[roleCode];
                  const apiRole = rolesList.find((r) => r.code === roleCode);
                  const memberCount = apiRole?.activeMemberCount || staff.filter((s) => (s.staffRole?.code || s.role) === roleCode).length;
                  const permsCount = apiRole?.defaultPermissions?.length || DEFAULT_ROLE_PERMISSIONS_3_0[roleCode]?.length || 0;
                  const isFounder = roleCode === "FOUNDER";

                  return (
                    <div
                      key={roleCode}
                      className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 hover:dark:border-[#272732] hover:border-stone-300 transition flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300 font-bold">
                            Tier {Math.round(meta.hierarchyLevel / 10)}
                          </span>
                          <span className="text-xs text-stone-500 dark:text-stone-400 font-mono">
                            {memberCount} staff
                          </span>
                        </div>

                        <h4 className="text-base font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                          {meta.name}
                        </h4>

                        <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed min-h-[48px]">
                          {meta.description}
                        </p>
                      </div>

                      <div className="pt-2 border-t dark:border-[#272732] border-stone-200 flex items-center justify-between">
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 font-mono">
                          {permsCount} capabilities
                        </span>

                        <button
                          type="button"
                          onClick={() => setSelectedRoleCode(roleCode)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${
                            isFounder
                              ? "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              : "bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/30"
                          }`}
                        >
                          <span>{isFounder ? "View Protected" : "Edit Capabilities"}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Dedicated Console Access Designer in Role Defaults Mode */
            <div className="space-y-4">
              <div className="flex items-center justify-between dark:bg-[#12121a] bg-white p-3 px-4 rounded-xl border dark:border-[#272732] border-stone-200">
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedRoleCode(null)}
                    className="text-violet-400 hover:text-violet-300 transition cursor-pointer flex items-center gap-1 font-semibold"
                  >
                    ← Back to All 7 Roles
                  </button>
                  <span className="text-zinc-600">/</span>
                  <span className="text-white font-medium">{ROLE_METADATA_3_0[selectedRoleCode]?.name}</span>
                  <span className="text-zinc-600">/</span>
                  <span className="text-stone-500 dark:text-stone-400">Role Defaults Designer</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300 font-bold">
                  Tier {Math.round(ROLE_METADATA_3_0[selectedRoleCode].hierarchyLevel / 10)}
                </span>
              </div>

              <ConsoleAccessDesigner
                mode="role"
                roleCode={selectedRoleCode}
                roleName={ROLE_METADATA_3_0[selectedRoleCode]?.name}
                initialRolePermissions={
                  rolesList.find((r) => r.code === selectedRoleCode)?.defaultPermissions ||
                  ROLE_DEFAULT_CAPABILITIES_4_0[selectedRoleCode] ||
                  DEFAULT_ROLE_PERMISSIONS_3_0[selectedRoleCode] ||
                  []
                }
                onSaveRole={handleSaveRoleDesignerPermissions}
                onBack={() => setSelectedRoleCode(null)}
              />
            </div>
          )}
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* TAB 3: INVITATIONS & FORMER STAFF */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "invitations" && (
        <div className="space-y-6 w-full max-w-full min-w-0">
          {/* Section A: Pending Invitations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between dark:bg-[#12121a] bg-white p-4 rounded-2xl border dark:border-[#272732] border-stone-200">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Mail className="w-4 h-4 text-violet-400" /> Pending Staff Invitations
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  Individuals who have been invited to join the staff team but have not yet registered.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Invite Member</span>
              </button>
            </div>

            <div className="w-full max-w-full min-w-0 overflow-x-auto border dark:border-[#272732] border-stone-200 rounded-2xl dark:bg-[#12121a] bg-white">
              <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
                <thead className="dark:bg-[#181824] bg-stone-100 border-b dark:border-[#272732] border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:text-stone-400 font-mono">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Invited Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Sent Date</th>
                    <th className="py-3 px-4 font-semibold">Expires</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                  {pendingInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-stone-400 dark:text-stone-500 italic">
                        No pending staff invitations.
                      </td>
                    </tr>
                  ) : (
                    pendingInvitations.map((inv) => (
                      <tr key={inv.id} className="hover:dark:bg-[#181824] hover:bg-stone-100/30">
                        <td className="py-3 px-4 font-medium text-white">{inv.email}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-violet-950 text-violet-300 border border-violet-800/40 font-mono text-[10px]">
                            {ROLE_METADATA_3_0[inv.role as StaffRoleCode3]?.name || inv.role}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                          {new Date(inv.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-stone-500 dark:text-stone-400 font-mono text-[11px]">
                          {new Date(inv.expiresAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleResendInvite(inv)}
                              disabled={resendingInviteId === inv.id}
                              className="px-2.5 py-1 rounded-lg dark:bg-[#181824] bg-stone-100 hover:bg-zinc-700 text-stone-700 dark:text-stone-300 text-[11px] font-medium transition cursor-pointer"
                            >
                              {resendingInviteId === inv.id ? "Sending..." : "Resend"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              disabled={revokingInviteId === inv.id}
                              className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-800/50 text-[11px] font-medium transition cursor-pointer"
                            >
                              {revokingInviteId === inv.id ? "Revoking..." : "Cancel"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section B: Historical Invitations / Former Staff */}
          <div className="space-y-3 pt-4 border-t dark:border-[#272732] border-stone-200">
            <div>
              <h3 className="text-sm font-bold text-white">Historical Invitations</h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Audit record of past invitations that were accepted, revoked, or expired.
              </p>
            </div>

            <div className="w-full max-w-full min-w-0 overflow-x-auto border dark:border-[#272732] border-stone-200 rounded-2xl dark:bg-[#12121a] bg-white">
              <table className="w-full text-left text-xs text-stone-700 dark:text-stone-300">
                <thead className="dark:bg-[#181824] bg-stone-100 border-b dark:border-[#272732] border-stone-200 text-[11px] uppercase tracking-wider text-stone-500 dark:text-stone-400 font-mono">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Sent Date</th>
                    <th className="py-3 px-4 font-semibold">Outcome Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y dark:divide-[#272732] divide-stone-200">
                  {historyInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-stone-400 dark:text-stone-500 italic">
                        No past invitation records.
                      </td>
                    </tr>
                  ) : (
                    historyInvitations.map((inv) => (
                      <tr key={inv.id} className="hover:dark:bg-[#181824] hover:bg-stone-100/30">
                        <td className="py-3 px-4 text-stone-700 dark:text-stone-300">{inv.email}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded dark:bg-[#181824] bg-stone-100 text-stone-700 dark:text-stone-300 border dark:border-[#272732] border-stone-300 font-mono text-[10px]">
                            {ROLE_METADATA_3_0[inv.role as StaffRoleCode3]?.name || inv.role}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                              inv.status === "ACCEPTED"
                                ? "bg-emerald-950 text-emerald-300 border border-emerald-800/40"
                                : inv.status === "REVOKED"
                                ? "bg-rose-950 text-rose-300 border border-rose-800/40"
                                : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-stone-400 dark:text-stone-500 font-mono text-[11px]">
                          {new Date(inv.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-stone-400 dark:text-stone-500 font-mono text-[11px]">
                          {inv.acceptedAt
                            ? new Date(inv.acceptedAt).toLocaleDateString()
                            : inv.revokedAt
                            ? new Date(inv.revokedAt).toLocaleDateString()
                            : new Date(inv.expiresAt).toLocaleDateString()}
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
      {/* TAB 4: ADVANCED SECURITY (FOUNDER ONLY) */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "advanced_security" && isFounderUser && (
        <div className="space-y-6 w-full max-w-full min-w-0">
          {/* Approval Center Component */}
          <ApprovalCenter
            currentUserId={currentUserId}
            isSuperAdmin={isSuperAdmin}
            accessRequests={accessRequests}
            staff={staff}
            branches={[]}
            onRefresh={fetchAllData}
          />

          {/* Active Staff Sessions Monitor */}
          {securityData && (
            <div className="p-5 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-violet-400" /> Active Staff Sessions Monitor
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                    Live browser sessions and security health across staff accounts.
                  </p>
                </div>
                <span className="text-xs font-mono text-stone-500 dark:text-stone-400">
                  {securityData.metrics?.activeSessionsTotal || 0} active sessions
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 dark:bg-[#181824] bg-stone-100 rounded-xl border dark:border-[#272732] border-stone-200">
                  <span className="text-stone-400 dark:text-stone-500 text-xs block">Total Staff Accounts</span>
                  <span className="text-lg font-bold text-white font-mono mt-0.5 block">
                    {securityData.metrics?.totalStaff || staff.length}
                  </span>
                </div>
                <div className="p-3.5 dark:bg-[#181824] bg-stone-100 rounded-xl border dark:border-[#272732] border-stone-200">
                  <span className="text-stone-400 dark:text-stone-500 text-xs block">2FA Enforced</span>
                  <span className="text-lg font-bold text-emerald-400 font-mono mt-0.5 block">
                    {securityData.metrics?.twoFactorCompliant || 0}
                  </span>
                </div>
                <div className="p-3.5 dark:bg-[#181824] bg-stone-100 rounded-xl border dark:border-[#272732] border-stone-200">
                  <span className="text-stone-400 dark:text-stone-500 text-xs block">Active Sessions Total</span>
                  <span className="text-lg font-bold text-violet-400 font-mono mt-0.5 block">
                    {securityData.metrics?.activeSessionsTotal || 0}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* INVITE STAFF MODAL (Canonical 6 Invitable Roles Only) */}
      {/* ---------------------------------------------------------------------- */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
              <h3 className="text-base font-bold text-stone-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-violet-400" />
                <span>Invite New Staff Member</span>
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="text-stone-400 dark:text-stone-500 hover:text-stone-700 dark:text-stone-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendInvite} className="space-y-4 text-xs">
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="name@edclipse.com"
                  className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Assign Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as StaffRoleCode3)}
                  className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500 cursor-pointer"
                >
                  {STAFF_ROLES_3_0.filter((r) => r !== "FOUNDER").map((r) => (
                    <option key={r} value={r}>
                      {ROLE_METADATA_3_0[r].name} (Tier {Math.round(ROLE_METADATA_3_0[r].hierarchyLevel / 10)})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1.5 leading-snug">
                  {ROLE_METADATA_3_0[inviteRole].description}
                </p>
              </div>

              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
                  Invitation Note (Optional)
                </label>
                <input
                  type="text"
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                  placeholder="e.g. Welcome to the support operations team!"
                  className="w-full px-3 py-2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t dark:border-[#272732] border-stone-200">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  disabled={submittingInvite}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-500 dark:text-stone-400 hover:text-white transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingInvite}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition shadow-lg shadow-violet-600/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {submittingInvite ? (
                    <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  <span>Send Invitation</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff 360 Drawer Component */}
      <Staff360Drawer
        isOpen={Boolean(staff360TargetId)}
        staffId={staff360TargetId}
        onClose={() => setStaff360TargetId(null)}
        currentUserId={currentUserId}
        isSuperAdmin={isSuperAdmin}
        canEditPermissions={canEditPermissions}
        onRefreshParent={fetchAllData}
        onOpenDesigner={(id) => {
          setStaff360TargetId(null);
          setDesignerStaffId(id);
        }}
      />
    </div>
  );
}
