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
import { Staff360Drawer } from "@/components/admin/Staff360Drawer";
import { ApprovalCenter } from "@/components/admin/ApprovalCenter";
import { BreakGlassBanner } from "@/components/admin/BreakGlassBanner";
import { FRIENDLY_PERMISSION_CATEGORIES } from "@/lib/permissions/friendly-sections";
import {
  STAFF_ROLES_3_0,
  ROLE_METADATA_3_0,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  PERMISSION_REGISTRY,
  StaffRoleCode3,
  getAllPrerequisites,
  getDependentPermissions,
} from "@/lib/permissions/registry";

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
    <div className="w-full max-w-full min-w-0 space-y-6 pb-20 overflow-x-hidden text-zinc-100">
      {/* Emergency Break-Glass Banner */}
      <BreakGlassBanner onSessionChanged={fetchAllData} />

      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800/80 pb-6 w-full max-w-full min-w-0">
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
              <p className="text-xs text-zinc-400 truncate">
                Manage your staff, roles, and exactly what each person can access.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => fetchAllData()}
            disabled={loading}
            className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition cursor-pointer"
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
          <button onClick={() => setError(null)} className="text-zinc-500 hover:text-zinc-300">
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
          <button onClick={() => setSuccessMsg(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs (3 Primary + Optional Founder Tab) */}
      <div className="w-full max-w-full min-w-0 border-b border-zinc-800 overflow-x-auto pb-1 text-xs font-medium scrollbar-thin">
        <div className="flex items-center gap-1.5 min-w-max">
          <button
            onClick={() => {
              setActiveTab("staff");
              setSelectedRoleCode(null);
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition cursor-pointer ${
              activeTab === "staff"
                ? "bg-violet-600/20 text-violet-300 font-semibold border border-violet-500/30"
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Staff Members</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700 font-mono">
              {staff.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("roles")}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl transition cursor-pointer ${
              activeTab === "roles"
                ? "bg-violet-600/20 text-violet-300 font-semibold border border-violet-500/30"
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60"
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Roles & Capabilities</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700 font-mono">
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
                : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60"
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
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60"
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
            <div className="p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800">
              <span className="text-zinc-400 text-xs block">Total Staff Members</span>
              <span className="text-xl font-bold text-white font-mono mt-0.5 block">{staff.length}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800">
              <span className="text-zinc-400 text-xs block">Active Staff</span>
              <span className="text-xl font-bold text-emerald-400 font-mono mt-0.5 block">
                {staff.filter((s) => s.staffStatus === "ACTIVE").length}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800">
              <span className="text-zinc-400 text-xs block">Suspended</span>
              <span className="text-xl font-bold text-amber-400 font-mono mt-0.5 block">
                {staff.filter((s) => s.staffStatus === "SUSPENDED").length}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800">
              <span className="text-zinc-400 text-xs block">Pending Invitations</span>
              <span className="text-xl font-bold text-violet-400 font-mono mt-0.5 block">
                {pendingInvitations.length}
              </span>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-zinc-900/50 p-3 rounded-2xl border border-zinc-800 w-full max-w-full min-w-0">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff by name or email..."
                className="w-full pl-9 pr-4 py-2 bg-zinc-950/80 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                aria-label="Filter by Role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 bg-zinc-950/80 border border-zinc-800 rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-violet-500 cursor-pointer"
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
                className="px-3 py-2 bg-zinc-950/80 border border-zinc-800 rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-violet-500 cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="SUSPENDED">Suspended Only</option>
              </select>
            </div>
          </div>

          {/* Staff Roster Table */}
          <div className="w-full max-w-full min-w-0 overflow-x-auto border border-zinc-800 rounded-2xl bg-zinc-900/40">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-950/80 border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400 font-mono">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">Staff Member</th>
                  <th className="py-3.5 px-4 font-semibold">Assigned Role</th>
                  <th className="py-3.5 px-4 font-semibold">Personal Overrides</th>
                  <th className="py-3.5 px-4 font-semibold">Status</th>
                  <th className="py-3.5 px-4 font-semibold">Last Active</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-zinc-500 italic">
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
                        className="hover:bg-zinc-800/40 transition cursor-pointer group"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 font-bold text-xs shrink-0">
                              {(member.name || member.email || "S").charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-white group-hover:text-violet-300 transition-colors truncate">
                                {member.name || "Staff Member"}
                              </div>
                              <div className="text-[11px] text-zinc-400 truncate">{member.email}</div>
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
                            <span className="text-[11px] text-zinc-500 font-mono">Role Default</span>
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

                        <td className="py-3.5 px-4 font-mono text-[11px] text-zinc-400">
                          {member.lastLoginAt ? new Date(member.lastLoginAt).toLocaleDateString() : "Never"}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setStaff360TargetId(member.id);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-medium transition cursor-pointer"
                          >
                            Manage Access
                          </button>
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
              <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800 text-xs text-zinc-400 flex items-start gap-3">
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
                      className="p-5 rounded-2xl bg-zinc-900/50 border border-zinc-800 hover:border-zinc-700 transition flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 font-bold">
                            Tier {Math.round(meta.hierarchyLevel / 10)}
                          </span>
                          <span className="text-xs text-zinc-400 font-mono">
                            {memberCount} staff
                          </span>
                        </div>

                        <h4 className="text-base font-bold text-white flex items-center gap-1.5">
                          {meta.name}
                        </h4>

                        <p className="text-xs text-zinc-400 leading-relaxed min-h-[48px]">
                          {meta.description}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                        <span className="text-[11px] text-zinc-400 font-mono">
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
            /* Dedicated One-Role-At-A-Time Editor */
            <div className="space-y-5">
              {/* Back to all roles button & Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-zinc-900/60 rounded-2xl border border-zinc-800">
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setSelectedRoleCode(null)}
                    className="text-xs text-violet-400 hover:text-violet-300 font-semibold flex items-center gap-1 cursor-pointer mb-1"
                  >
                    ← Back to all 7 roles
                  </button>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-white">
                      {ROLE_METADATA_3_0[selectedRoleCode].name} Capabilities
                    </h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 font-bold">
                      Tier {Math.round(ROLE_METADATA_3_0[selectedRoleCode].hierarchyLevel / 10)}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    {ROLE_METADATA_3_0[selectedRoleCode].description}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedRoleCode !== "FOUNDER" && (
                    <>
                      <button
                        type="button"
                        onClick={handleResetRoleToDefaults}
                        className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset to Defaults</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSaveRolePermissions}
                        disabled={isSavingRole}
                        className="px-4 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition shadow-lg shadow-violet-600/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {isSavingRole ? (
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>Save Capabilities</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Founder Protected Banner */}
              {selectedRoleCode === "FOUNDER" && (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-start gap-3 text-xs text-amber-300">
                  <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-white block">Protected Founder Role</span>
                    <p className="text-amber-200/90 mt-0.5 leading-relaxed">
                      This role represents the root platform founder and inherently possesses all 71 platform
                      permissions. Founder permissions are absolute, immutable, and protected from degradation.
                    </p>
                  </div>
                </div>
              )}

              {/* Permission Search Filter */}
              <div className="relative w-full max-w-md">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rolePermSearch}
                  onChange={(e) => setRolePermSearch(e.target.value)}
                  placeholder="Search capabilities by name, description, or code..."
                  className="w-full pl-9 pr-4 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>

              {/* Categorized Permissions Accordions */}
              <div className="space-y-4">
                {FRIENDLY_PERMISSION_CATEGORIES.filter((c) => c.id !== "owner_only").map((cat) => {
                  const filteredIds = cat.permissionIds.filter((pId) => {
                    if (!rolePermSearch.trim()) return true;
                    const perm = PERMISSION_REGISTRY.find((p) => p.id === pId);
                    if (!perm) return false;
                    const q = rolePermSearch.toLowerCase().trim();
                    return (
                      perm.label.toLowerCase().includes(q) ||
                      perm.description.toLowerCase().includes(q) ||
                      perm.id.toLowerCase().includes(q)
                    );
                  });

                  if (filteredIds.length === 0) return null;

                  return (
                    <div
                      key={cat.id}
                      className="border border-zinc-800 rounded-2xl bg-zinc-900/40 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                        <div>
                          <h4 className="font-bold text-white text-xs uppercase tracking-wider">
                            {cat.name}
                          </h4>
                          <p className="text-[11px] text-zinc-400 mt-0.5">{cat.description}</p>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-500">
                          {filteredIds.length} capabilities
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                        {filteredIds.map((pId) => {
                          const perm = PERMISSION_REGISTRY.find((p) => p.id === pId);
                          if (!perm) return null;

                          const isFounder = selectedRoleCode === "FOUNDER";
                          const isEnabled = isFounder || editedRolePermissions.has(pId);

                          return (
                            <div
                              key={pId}
                              onClick={() => !isFounder && handleToggleRolePermission(pId)}
                              className={`p-3 rounded-xl border transition flex items-start justify-between gap-3 ${
                                isEnabled
                                  ? "bg-violet-950/20 border-violet-800/50"
                                  : "bg-zinc-950/40 border-zinc-800/60 opacity-60"
                              } ${!isFounder ? "cursor-pointer hover:border-violet-600/60" : ""}`}
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-white text-xs">{perm.label}</span>
                                  {perm.sensitivity === "CRITICAL" ? (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-950 text-rose-300 border border-rose-800/40 font-mono font-bold">
                                      CRITICAL
                                    </span>
                                  ) : perm.sensitivity === "SENSITIVE" ? (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800/40 font-mono">
                                      SENSITIVE
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-[11px] text-zinc-400 leading-snug">{perm.description}</p>
                                <span className="text-[10px] text-zinc-500 font-mono block">{perm.id}</span>
                              </div>

                              <div className="shrink-0 mt-0.5">
                                <input
                                  type="checkbox"
                                  checked={isEnabled}
                                  disabled={isFounder}
                                  onChange={() => !isFounder && handleToggleRolePermission(pId)}
                                  className="w-4 h-4 rounded bg-zinc-800 border-zinc-700 text-violet-600 focus:ring-0 cursor-pointer"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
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
            <div className="flex items-center justify-between bg-zinc-900/60 p-4 rounded-2xl border border-zinc-800">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Mail className="w-4 h-4 text-violet-400" /> Pending Staff Invitations
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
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

            <div className="w-full max-w-full min-w-0 overflow-x-auto border border-zinc-800 rounded-2xl bg-zinc-900/40">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-950/80 border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400 font-mono">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Invited Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Sent Date</th>
                    <th className="py-3 px-4 font-semibold">Expires</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {pendingInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-zinc-500 italic">
                        No pending staff invitations.
                      </td>
                    </tr>
                  ) : (
                    pendingInvitations.map((inv) => (
                      <tr key={inv.id} className="hover:bg-zinc-800/30">
                        <td className="py-3 px-4 font-medium text-white">{inv.email}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-violet-950 text-violet-300 border border-violet-800/40 font-mono text-[10px]">
                            {ROLE_METADATA_3_0[inv.role as StaffRoleCode3]?.name || inv.role}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-400 font-mono text-[11px]">
                          {new Date(inv.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-zinc-400 font-mono text-[11px]">
                          {new Date(inv.expiresAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleResendInvite(inv)}
                              disabled={resendingInviteId === inv.id}
                              className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-medium transition cursor-pointer"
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
          <div className="space-y-3 pt-4 border-t border-zinc-800/80">
            <div>
              <h3 className="text-sm font-bold text-white">Historical Invitations</h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Audit record of past invitations that were accepted, revoked, or expired.
              </p>
            </div>

            <div className="w-full max-w-full min-w-0 overflow-x-auto border border-zinc-800 rounded-2xl bg-zinc-900/40">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-950/80 border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400 font-mono">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Email</th>
                    <th className="py-3 px-4 font-semibold">Role</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Sent Date</th>
                    <th className="py-3 px-4 font-semibold">Outcome Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {historyInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-zinc-500 italic">
                        No past invitation records.
                      </td>
                    </tr>
                  ) : (
                    historyInvitations.map((inv) => (
                      <tr key={inv.id} className="hover:bg-zinc-800/30">
                        <td className="py-3 px-4 text-zinc-300">{inv.email}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700 font-mono text-[10px]">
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
                                : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-500 font-mono text-[11px]">
                          {new Date(inv.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 text-zinc-500 font-mono text-[11px]">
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
            <div className="p-5 rounded-2xl bg-zinc-900/60 border border-zinc-800 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-violet-400" /> Active Staff Sessions Monitor
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Live browser sessions and security health across staff accounts.
                  </p>
                </div>
                <span className="text-xs font-mono text-zinc-400">
                  {securityData.metrics?.activeSessionsTotal || 0} active sessions
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3.5 bg-zinc-950/60 rounded-xl border border-zinc-800">
                  <span className="text-zinc-500 text-xs block">Total Staff Accounts</span>
                  <span className="text-lg font-bold text-white font-mono mt-0.5 block">
                    {securityData.metrics?.totalStaff || staff.length}
                  </span>
                </div>
                <div className="p-3.5 bg-zinc-950/60 rounded-xl border border-zinc-800">
                  <span className="text-zinc-500 text-xs block">2FA Enforced</span>
                  <span className="text-lg font-bold text-emerald-400 font-mono mt-0.5 block">
                    {securityData.metrics?.twoFactorCompliant || 0}
                  </span>
                </div>
                <div className="p-3.5 bg-zinc-950/60 rounded-xl border border-zinc-800">
                  <span className="text-zinc-500 text-xs block">Active Sessions Total</span>
                  <span className="text-lg font-bold text-violet-400 font-mono mt-0.5 block">
                    {securityData.metrics?.activeSessionsTotal || 0}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* INVITE STAFF MODAL (Canonical 6 Invitable Roles Only) */}
      {/* ---------------------------------------------------------------------- */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-violet-400" />
                <span>Invite New Staff Member</span>
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendInvite} className="space-y-4 text-xs">
              <div>
                <label className="block text-zinc-300 font-semibold mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="name@edclipse.com"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-zinc-300 font-semibold mb-1">Assign Role</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as StaffRoleCode3)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500 cursor-pointer"
                >
                  {STAFF_ROLES_3_0.filter((r) => r !== "FOUNDER").map((r) => (
                    <option key={r} value={r}>
                      {ROLE_METADATA_3_0[r].name} (Tier {Math.round(ROLE_METADATA_3_0[r].hierarchyLevel / 10)})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-zinc-400 mt-1.5 leading-snug">
                  {ROLE_METADATA_3_0[inviteRole].description}
                </p>
              </div>

              <div>
                <label className="block text-zinc-300 font-semibold mb-1">
                  Invitation Note (Optional)
                </label>
                <input
                  type="text"
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                  placeholder="e.g. Welcome to the support operations team!"
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  disabled={submittingInvite}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white transition cursor-pointer"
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
      />
    </div>
  );
}
