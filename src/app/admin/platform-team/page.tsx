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
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface StaffMember {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  status: string;
  superAdminClaimedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  staffOverrides: Array<{
    id: string;
    permissionKey: string;
    effect: string;
    reason?: string | null;
  }>;
  _count?: {
    assignedSupportTickets: number;
  };
}

interface Invitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  creator?: {
    name: string | null;
    email: string | null;
  };
}

interface PermissionItem {
  key: string;
  label: string;
  description: string;
  category: string;
  ownerOnly?: boolean;
}

const ROLE_HUMAN_LABELS: Record<string, string> = {
  SUPER_ADMIN: "Owner / Super Administrator",
  PLATFORM_ADMIN: "Platform Administrator",
  BILLING_ADMIN: "Billing Administrator",
  SUPPORT_AGENT: "Support Agent",
  STUDENT: "Student",
};

export default function PlatformTeamPage() {
  const [activeTab, setActiveTab] = useState<"staff" | "roles" | "invites">("staff");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Staff & Invites Data
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  // Permissions Data
  const [categories, setCategories] = useState<string[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionItem[]>([]);
  const [ownerOnlyPermissions, setOwnerOnlyPermissions] = useState<string[]>([]);
  const [roleDefaults, setRoleDefaults] = useState<Record<string, Record<string, boolean>>>({});

  // Modals
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("SUPPORT_AGENT");
  const [submittingInvite, setSubmittingInvite] = useState(false);

  // Individual Overrides Modal
  const [overrideModalUser, setOverrideModalUser] = useState<StaffMember | null>(null);
  const [userOverrides, setUserOverrides] = useState<Record<string, "DEFAULT" | "ALLOW" | "DENY">>({});
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});
  const [overrideSearch, setOverrideSearch] = useState("");
  const [overrideCategoryFilter, setOverrideCategoryFilter] = useState("ALL");
  const [overrideStatusFilter, setOverrideStatusFilter] = useState<"ALL" | "OVERRIDDEN" | "INHERITED">("ALL");
  const [savingOverrideKey, setSavingOverrideKey] = useState<string | null>(null);
  const [resetAllConfirmOpen, setResetAllConfirmOpen] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);

  // Invite revocation confirmation
  const [inviteToRevoke, setInviteToRevoke] = useState<string | null>(null);
  const [isRevokingInvite, setIsRevokingInvite] = useState(false);

  // Staff status change confirmation
  const [statusChangeStaff, setStatusChangeStaff] = useState<{ userId: string; name: string; newStatus: string } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const fetchStaffData = async () => {
    try {
      const res = await fetch("/api/admin/staff");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load staff");
      setStaff(data.staff || []);
      setIsSuperAdmin(data.isSuperAdmin);
      setCurrentUserId(data.currentUserId);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const fetchInvitations = async () => {
    try {
      const res = await fetch("/api/admin/staff/invite");
      const data = await res.json();
      if (res.ok) {
        setInvitations(data.invitations || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchPermissionsData = async () => {
    try {
      const res = await fetch("/api/admin/staff/permissions");
      const data = await res.json();
      if (res.ok) {
        setCategories(data.categories || []);
        setAllPermissions(data.allPermissions || []);
        setOwnerOnlyPermissions(data.ownerOnlyPermissions || []);
        setRoleDefaults(data.roleDefaults || {});
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchStaffData(), fetchInvitations(), fetchPermissionsData()]).finally(() =>
      setLoading(false)
    );
  }, []);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingInvite(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send invitation");
      setSuccessMsg(data.message || "Invitation sent successfully.");
      setInviteModalOpen(false);
      setInviteEmail("");
      fetchInvitations();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingInvite(false);
    }
  };

  const handleRevokeInvite = (id: string) => {
    setInviteToRevoke(id);
  };

  const executeRevokeInvite = async () => {
    if (!inviteToRevoke) return;
    setIsRevokingInvite(true);
    try {
      const res = await fetch(`/api/admin/staff/invite?id=${inviteToRevoke}`, { method: "DELETE" });
      if (res.ok) {
        setInvitations((prev) => prev.filter((i) => i.id !== inviteToRevoke));
        setSuccessMsg("Invitation revoked successfully.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to revoke invitation.");
    } finally {
      setIsRevokingInvite(false);
      setInviteToRevoke(null);
    }
  };

  const handleRoleDefaultToggle = async (role: string, permissionKey: string, currentVal: boolean) => {
    if (!isSuperAdmin) return;
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "ROLE_DEFAULT",
          role,
          permissionKey,
          enabled: !currentVal,
        }),
      });
      if (res.ok) {
        setRoleDefaults((prev) => ({
          ...prev,
          [role]: {
            ...prev[role],
            [permissionKey]: !currentVal,
          },
        }));
      } else {
        const data = await res.json();
        alert(data.error || "Failed to update role default");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const openOverrideModal = async (member: StaffMember) => {
    setOverrideModalUser(member);
    setOverrideSearch("");
    setOverrideCategoryFilter("ALL");
    setOverrideStatusFilter("ALL");
    const overridesMap: Record<string, "DEFAULT" | "ALLOW" | "DENY"> = {};
    const reasonsMap: Record<string, string> = {};
    for (const ov of member.staffOverrides || []) {
      overridesMap[ov.permissionKey] = ov.effect as any;
      if (ov.reason) reasonsMap[ov.permissionKey] = ov.reason;
    }
    setUserOverrides(overridesMap);
    setOverrideReasons(reasonsMap);
  };

  const handleSetUserOverride = async (
    permissionKey: string,
    effect: "DEFAULT" | "ALLOW" | "DENY",
    overrideReason?: string
  ) => {
    if (!overrideModalUser) return;
    setSavingOverrideKey(permissionKey);
    try {
      const reasonToSave = overrideReason !== undefined ? overrideReason : overrideReasons[permissionKey] || "";
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "USER_OVERRIDE",
          userId: overrideModalUser.id,
          permissionKey,
          effect,
          reason: reasonToSave || undefined,
        }),
      });
      if (res.ok) {
        setUserOverrides((prev) => {
          const next = { ...prev };
          if (effect === "DEFAULT") {
            delete next[permissionKey];
          } else {
            next[permissionKey] = effect;
          }
          return next;
        });
        if (overrideReason !== undefined) {
          setOverrideReasons((prev) => ({
            ...prev,
            [permissionKey]: overrideReason,
          }));
        }
        await fetchStaffData();
      } else {
        const data = await res.json();
        alert(data.error || "Failed to update override");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingOverrideKey(null);
    }
  };

  const handleResetAllOverrides = async () => {
    if (!overrideModalUser) return;
    setResettingAll(true);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "RESET_ALL_OVERRIDES",
          userId: overrideModalUser.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset overrides");
      setUserOverrides({});
      setOverrideReasons({});
      setResetAllConfirmOpen(false);
      setSuccessMsg(`All individual overrides reset to role defaults for ${overrideModalUser.name || overrideModalUser.email}`);
      await fetchStaffData();
    } catch (err: any) {
      setError(err.message || "Failed to reset overrides");
    } finally {
      setResettingAll(false);
    }
  };

  const handleUpdateStaffStatus = (userId: string, name: string, newStatus: string) => {
    setStatusChangeStaff({ userId, name, newStatus });
  };

  const executeUpdateStaffStatus = async () => {
    if (!statusChangeStaff) return;
    setIsUpdatingStatus(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: statusChangeStaff.userId, status: statusChangeStaff.newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSuccessMsg(`Staff status for ${statusChangeStaff.name} updated to ${statusChangeStaff.newStatus}.`);
      fetchStaffData();
    } catch (err: any) {
      setError(err.message || "Failed to update staff status");
    } finally {
      setIsUpdatingStatus(false);
      setStatusChangeStaff(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Users className="w-7 h-7 text-purple-400" />
            Platform Staff & Permissions
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Manage platform roles, editable defaults, and individual staff permission overrides.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setInviteModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-900/30 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>Invite Staff Member</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/50 flex items-center justify-between text-red-300 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/50 flex items-center justify-between text-emerald-300 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-zinc-500 hover:text-zinc-300">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-800 pb-3">
        <button
          onClick={() => setActiveTab("staff")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === "staff"
              ? "bg-purple-600 text-white"
              : "text-zinc-400 hover:text-white hover:bg-zinc-900"
          }`}
        >
          Staff Team ({staff.length})
        </button>
        <button
          onClick={() => setActiveTab("roles")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === "roles"
              ? "bg-purple-600 text-white"
              : "text-zinc-400 hover:text-white hover:bg-zinc-900"
          }`}
        >
          Role Permissions Matrix
        </button>
        <button
          onClick={() => setActiveTab("invites")}
          className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
            activeTab === "invites"
              ? "bg-purple-600 text-white"
              : "text-zinc-400 hover:text-white hover:bg-zinc-900"
          }`}
        >
          Pending Invitations ({invitations.filter((i) => !i.acceptedAt).length})
        </button>
      </div>

      {/* TAB 1: STAFF LIST */}
      {activeTab === "staff" && (
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-950/80 border-b border-zinc-800 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Staff Member</th>
                  <th className="px-5 py-3.5">Role</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Overrides</th>
                  <th className="px-5 py-3.5">Last Active</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 font-medium">
                {staff.map((member) => {
                  const isOwner = member.role === "SUPER_ADMIN";
                  const roleBadgeColor =
                    member.role === "SUPER_ADMIN"
                      ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                      : member.role === "PLATFORM_ADMIN"
                      ? "bg-purple-500/10 text-purple-300 border-purple-500/30"
                      : member.role === "BILLING_ADMIN"
                      ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                      : "bg-blue-500/10 text-blue-300 border-blue-500/30";

                  return (
                    <tr key={member.id} className="hover:bg-zinc-800/20 transition-colors">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center font-bold text-zinc-300 text-xs">
                            {member.name ? member.name.slice(0, 2).toUpperCase() : "ST"}
                          </div>
                          <div>
                            <div className="font-semibold text-white flex items-center gap-1.5">
                              {member.name || "Staff Member"}
                              {isOwner && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                  OWNER
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500">{member.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-md text-[11px] font-semibold border ${roleBadgeColor}`}
                        >
                          {ROLE_HUMAN_LABELS[member.role] || member.role.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                            member.status === "ACTIVE"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                              : "bg-red-500/10 text-red-400 border border-red-500/30"
                          }`}
                        >
                          {member.status}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        {isOwner ? (
                          <span className="text-zinc-500 italic text-[11px]">Absolute Authority</span>
                        ) : member.staffOverrides && member.staffOverrides.length > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/30 text-[11px]">
                            {member.staffOverrides.length} Override
                            {member.staffOverrides.length > 1 ? "s" : ""}
                          </span>
                        ) : (
                          <span className="text-zinc-500 text-[11px]">Role Defaults</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-zinc-400 text-[11px]">
                        {member.lastLoginAt
                          ? new Date(member.lastLoginAt).toLocaleDateString()
                          : "Never"}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {!isOwner && (
                          <div className="flex items-center justify-end gap-2">
                            {isSuperAdmin && (
                              <button
                                onClick={() => openOverrideModal(member)}
                                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                              >
                                <Sliders className="w-3.5 h-3.5 text-purple-400" />
                                <span>Overrides</span>
                              </button>
                            )}

                            {member.status === "ACTIVE" ? (
                              <button
                                onClick={() => handleUpdateStaffStatus(member.id, member.name || member.email || "Staff Member", "SUSPENDED")}
                                className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-800/40 rounded-lg text-xs font-semibold transition-colors"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                onClick={() => handleUpdateStaffStatus(member.id, member.name || member.email || "Staff Member", "ACTIVE")}
                                className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border border-emerald-800/40 rounded-lg text-xs font-semibold transition-colors"
                              >
                                Activate
                              </button>
                            )}
                          </div>
                        )}
                        {isOwner && (
                          <span className="text-zinc-600 text-xs font-mono">LOCKED</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ROLES PERMISSIONS MATRIX */}
      {activeTab === "roles" && (
        <div className="space-y-6">
          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-4 text-xs text-zinc-400 flex items-start gap-3">
            <KeyRound className="w-5 h-5 text-purple-400 flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-zinc-200">
                Authoritative Role Permissions Configuration
              </div>
              <p className="mt-0.5 text-zinc-400 leading-relaxed">
                Super Admin can toggle platform permissions for standard roles.
                Owner-only capabilities remain strictly locked to the Super Admin account and cannot be enabled for any lower tier.
              </p>
            </div>
          </div>

          {/* Impact Warning & Staff Distribution */}
          <div className="bg-amber-950/20 border border-amber-800/40 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-amber-300 font-semibold text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Role Defaults Impact Notice</span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Toggling a permission below alters baseline capabilities for <strong className="text-zinc-200">all staff</strong> assigned to that role who do not have an individual override. Staff with active individual overrides maintain their explicit override settings.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-lg">
                <div className="text-[11px] font-semibold text-purple-300">Platform Admin</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {staff.filter((s) => s.role === "PLATFORM_ADMIN").length} Staff
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  {staff.filter((s) => s.role === "PLATFORM_ADMIN" && (!s.staffOverrides || s.staffOverrides.length === 0)).length} inheriting role defaults
                </div>
              </div>

              <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-lg">
                <div className="text-[11px] font-semibold text-emerald-300">Billing Admin</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {staff.filter((s) => s.role === "BILLING_ADMIN").length} Staff
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  {staff.filter((s) => s.role === "BILLING_ADMIN" && (!s.staffOverrides || s.staffOverrides.length === 0)).length} inheriting role defaults
                </div>
              </div>

              <div className="bg-zinc-900/80 border border-zinc-800 p-3 rounded-lg">
                <div className="text-[11px] font-semibold text-blue-300">Support Agent</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {staff.filter((s) => s.role === "SUPPORT_AGENT").length} Staff
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">
                  {staff.filter((s) => s.role === "SUPPORT_AGENT" && (!s.staffOverrides || s.staffOverrides.length === 0)).length} inheriting role defaults
                </div>
              </div>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-950 border-b border-zinc-800 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                  <tr>
                    <th className="px-5 py-3.5">Permission Name & Scope</th>
                    <th className="px-5 py-3.5 text-center">Category</th>
                    <th className="px-5 py-3.5 text-center">Platform Admin</th>
                    <th className="px-5 py-3.5 text-center">Billing Admin</th>
                    <th className="px-5 py-3.5 text-center">Support Agent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {allPermissions.map((perm) => {
                    const isOwnerOnly = ownerOnlyPermissions.includes(perm.key);

                    return (
                      <tr key={perm.key} className="hover:bg-zinc-800/20 transition-colors">
                        <td className="px-5 py-3">
                          <div className="font-semibold text-white flex items-center gap-2">
                            <span>{perm.label}</span>
                            {isOwnerOnly && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" />
                                Owner Only
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500">{perm.description}</div>
                        </td>

                        <td className="px-5 py-3 text-center">
                          <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 text-[10px] font-mono">
                            {perm.category}
                          </span>
                        </td>

                        {/* PLATFORM_ADMIN */}
                        <td className="px-5 py-3 text-center">
                          {isOwnerOnly ? (
                            <span className="text-zinc-600">—</span>
                          ) : (
                            <button
                              disabled={!isSuperAdmin}
                              onClick={() =>
                                handleRoleDefaultToggle(
                                  "PLATFORM_ADMIN",
                                  perm.key,
                                  !!roleDefaults["PLATFORM_ADMIN"]?.[perm.key]
                                )
                              }
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition-all ${
                                roleDefaults["PLATFORM_ADMIN"]?.[perm.key]
                                  ? "bg-purple-600 text-white shadow-md shadow-purple-900/40"
                                  : "bg-zinc-800 text-zinc-600 hover:text-zinc-400"
                              } ${!isSuperAdmin ? "cursor-not-allowed opacity-75" : "cursor-pointer"}`}
                            >
                              {roleDefaults["PLATFORM_ADMIN"]?.[perm.key] ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <X className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </td>

                        {/* BILLING_ADMIN */}
                        <td className="px-5 py-3 text-center">
                          {isOwnerOnly ? (
                            <span className="text-zinc-600">—</span>
                          ) : (
                            <button
                              disabled={!isSuperAdmin}
                              onClick={() =>
                                handleRoleDefaultToggle(
                                  "BILLING_ADMIN",
                                  perm.key,
                                  !!roleDefaults["BILLING_ADMIN"]?.[perm.key]
                                )
                              }
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition-all ${
                                roleDefaults["BILLING_ADMIN"]?.[perm.key]
                                  ? "bg-emerald-600 text-white shadow-md shadow-emerald-900/40"
                                  : "bg-zinc-800 text-zinc-600 hover:text-zinc-400"
                              } ${!isSuperAdmin ? "cursor-not-allowed opacity-75" : "cursor-pointer"}`}
                            >
                              {roleDefaults["BILLING_ADMIN"]?.[perm.key] ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <X className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </td>

                        {/* SUPPORT_AGENT */}
                        <td className="px-5 py-3 text-center">
                          {isOwnerOnly ? (
                            <span className="text-zinc-600">—</span>
                          ) : (
                            <button
                              disabled={!isSuperAdmin}
                              onClick={() =>
                                handleRoleDefaultToggle(
                                  "SUPPORT_AGENT",
                                  perm.key,
                                  !!roleDefaults["SUPPORT_AGENT"]?.[perm.key]
                                )
                              }
                              className={`w-7 h-7 rounded-lg inline-flex items-center justify-center transition-all ${
                                roleDefaults["SUPPORT_AGENT"]?.[perm.key]
                                  ? "bg-blue-600 text-white shadow-md shadow-blue-900/40"
                                  : "bg-zinc-800 text-zinc-600 hover:text-zinc-400"
                              } ${!isSuperAdmin ? "cursor-not-allowed opacity-75" : "cursor-pointer"}`}
                            >
                              {roleDefaults["SUPPORT_AGENT"]?.[perm.key] ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <X className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PENDING INVITATIONS */}
      {activeTab === "invites" && (
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead className="bg-zinc-950 border-b border-zinc-800 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">Invited Email</th>
                  <th className="px-5 py-3.5">Target Role</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Expires</th>
                  <th className="px-5 py-3.5">Invited By</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {invitations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-zinc-500">
                      No invitations found. Click &quot;Invite Staff Member&quot; to add new staff.
                    </td>
                  </tr>
                ) : (
                  invitations.map((inv) => {
                    const isAccepted = !!inv.acceptedAt;
                    const isExpired = !isAccepted && new Date() > new Date(inv.expiresAt);

                    return (
                      <tr key={inv.id} className="hover:bg-zinc-800/20 transition-colors">
                        <td className="px-5 py-3.5 font-semibold text-white">{inv.email}</td>
                        <td className="px-5 py-3.5">
                          <span className="px-2.5 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/30 text-[11px] font-semibold">
                            {ROLE_HUMAN_LABELS[inv.role] || inv.role.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-5 py-3.5">
                          {isAccepted ? (
                            <span className="text-emerald-400 flex items-center gap-1 text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Accepted
                            </span>
                          ) : isExpired ? (
                            <span className="text-red-400 text-[11px]">Expired</span>
                          ) : (
                            <span className="text-amber-400 text-[11px]">Pending</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-zinc-400 text-[11px]">
                          {new Date(inv.expiresAt).toLocaleDateString()}
                        </td>
                        <td className="px-5 py-3.5 text-zinc-400 text-[11px]">
                          {inv.creator?.name || inv.creator?.email || "Admin"}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {!isAccepted && (
                            <button
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-800/40 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ml-auto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Revoke</span>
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
      )}

      {/* INVITE STAFF MODAL */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-purple-400" />
                Invite Staff Member
              </h2>
              <button
                onClick={() => setInviteModalOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-zinc-400 mb-5">
              Dispatches a secure single-use invitation link valid for 48 hours.
            </p>

            <form onSubmit={handleSendInvite} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Staff Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    className="w-full pl-10 pr-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Assigned Staff Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-sm focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500"
                >
                  <option value="SUPPORT_AGENT">Support Agent (Customer support & tickets)</option>
                  <option value="BILLING_ADMIN">Billing Administrator (Wallet, ledger & manual top-ups)</option>
                  <option value="PLATFORM_ADMIN">Platform Administrator (Course management & content)</option>
                </select>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Note: Super Admin cannot be created or invited.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingInvite}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-900/30 transition-colors flex items-center gap-1.5"
                >
                  {submittingInvite && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Send Invitation</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INDIVIDUAL OVERRIDES MODAL */}
      {overrideModalUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-4 border-b border-zinc-800 gap-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-purple-400" />
                  Individual Staff Overrides: {overrideModalUser.name || overrideModalUser.email}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Role: <span className="text-purple-300 font-semibold">{ROLE_HUMAN_LABELS[overrideModalUser.role] || overrideModalUser.role}</span>.
                  Explicit overrides take precedence over role defaults.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {Object.keys(userOverrides).filter((k) => userOverrides[k] && userOverrides[k] !== "DEFAULT").length > 0 && (
                  <button
                    onClick={() => setResetAllConfirmOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset All Overrides</span>
                  </button>
                )}
                <button
                  onClick={() => setOverrideModalUser(null)}
                  className="text-zinc-500 hover:text-white p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="py-3 border-b border-zinc-800/80 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-500" />
                  <input
                    type="text"
                    value={overrideSearch}
                    onChange={(e) => setOverrideSearch(e.target.value)}
                    placeholder="Search by permission label, key, or category..."
                    className="w-full pl-9 pr-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
                  />
                  {overrideSearch && (
                    <button
                      onClick={() => setOverrideSearch("")}
                      className="absolute right-2.5 top-2 text-zinc-500 hover:text-zinc-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={overrideCategoryFilter}
                    onChange={(e) => setOverrideCategoryFilter(e.target.value)}
                    className="px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-purple-500"
                  >
                    <option value="ALL">All Categories</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <select
                    value={overrideStatusFilter}
                    onChange={(e) => setOverrideStatusFilter(e.target.value as any)}
                    className="px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-300 focus:outline-none focus:border-purple-500"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="OVERRIDDEN">Active Overrides</option>
                    <option value="INHERITED">Inherited Defaults</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Permissions List Grouped by Category */}
            <div className="flex-1 overflow-y-auto py-4 space-y-5">
              {(() => {
                const filteredPermissions = allPermissions.filter((perm) => {
                  const matchesSearch =
                    !overrideSearch.trim() ||
                    perm.label.toLowerCase().includes(overrideSearch.toLowerCase()) ||
                    perm.key.toLowerCase().includes(overrideSearch.toLowerCase()) ||
                    perm.description.toLowerCase().includes(overrideSearch.toLowerCase()) ||
                    perm.category.toLowerCase().includes(overrideSearch.toLowerCase());

                  const matchesCategory =
                    overrideCategoryFilter === "ALL" || perm.category === overrideCategoryFilter;

                  const currentOverride = userOverrides[perm.key] || "DEFAULT";
                  const matchesStatus =
                    overrideStatusFilter === "ALL" ||
                    (overrideStatusFilter === "OVERRIDDEN" && currentOverride !== "DEFAULT") ||
                    (overrideStatusFilter === "INHERITED" && currentOverride === "DEFAULT");

                  return matchesSearch && matchesCategory && matchesStatus;
                });

                if (filteredPermissions.length === 0) {
                  return (
                    <div className="p-8 text-center text-zinc-500 text-xs">
                      No permissions match your filter criteria.
                    </div>
                  );
                }

                const grouped: Record<string, PermissionItem[]> = {};
                for (const p of filteredPermissions) {
                  const cat = p.category || "GENERAL";
                  if (!grouped[cat]) grouped[cat] = [];
                  grouped[cat].push(p);
                }

                return Object.entries(grouped).map(([category, items]) => (
                  <div key={category} className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                        {category} ({items.length})
                      </span>
                    </div>

                    <div className="space-y-2">
                      {items.map((perm) => {
                        const isOwnerOnly = ownerOnlyPermissions.includes(perm.key);
                        const roleDefaultVal = !!roleDefaults[overrideModalUser.role]?.[perm.key];
                        const currentOverride = userOverrides[perm.key] || "DEFAULT";
                        const effectiveAllowed =
                          currentOverride === "ALLOW"
                            ? true
                            : currentOverride === "DENY"
                            ? false
                            : roleDefaultVal;

                        return (
                          <div
                            key={perm.key}
                            className={`p-3 rounded-xl border transition-colors ${
                              currentOverride !== "DEFAULT"
                                ? "bg-purple-950/20 border-purple-800/40"
                                : "bg-zinc-950/70 border-zinc-800/80"
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex-1">
                                <div className="text-xs font-semibold text-white flex items-center gap-2 flex-wrap">
                                  <span>{perm.label}</span>
                                  <code className="text-[10px] text-zinc-400 bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 rounded font-mono">
                                    {perm.key}
                                  </code>
                                  {isOwnerOnly && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1">
                                      <Lock className="w-2.5 h-2.5" />
                                      Owner Only
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-zinc-400 mt-0.5">
                                  {perm.description}
                                </div>

                                {/* State Badges */}
                                <div className="flex items-center gap-2 mt-2 flex-wrap text-[10px]">
                                  <span className="text-zinc-500">
                                    Role Default:{" "}
                                    <span className={roleDefaultVal ? "text-emerald-400 font-semibold" : "text-zinc-400"}>
                                      {roleDefaultVal ? "ALLOWED" : "DENIED"}
                                    </span>
                                  </span>

                                  <span className="text-zinc-600">•</span>

                                  <span
                                    className={`px-2 py-0.5 rounded font-semibold border ${
                                      isOwnerOnly
                                        ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                                        : effectiveAllowed
                                        ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                                        : "bg-zinc-800 text-zinc-400 border-zinc-700"
                                    }`}
                                  >
                                    Effective: {isOwnerOnly ? "LOCKED TO OWNER" : effectiveAllowed ? "ALLOWED" : "DENIED"}
                                  </span>

                                  <span className="text-zinc-600">•</span>

                                  <span className="text-zinc-500">
                                    Source:{" "}
                                    {currentOverride === "DEFAULT" ? (
                                      <span className="text-zinc-400">Inherited ({overrideModalUser.role})</span>
                                    ) : (
                                      <span className="text-purple-300 font-semibold">Custom Staff Override</span>
                                    )}
                                  </span>
                                </div>
                              </div>

                              {/* Toggle Buttons */}
                              {isOwnerOnly ? (
                                <span className="text-zinc-600 text-xs italic">Locked to Owner</span>
                              ) : (
                                <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5 shrink-0 self-start sm:self-center">
                                  <button
                                    onClick={() => handleSetUserOverride(perm.key, "DEFAULT")}
                                    disabled={savingOverrideKey === perm.key}
                                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                      currentOverride === "DEFAULT"
                                        ? "bg-zinc-800 text-white"
                                        : "text-zinc-400 hover:text-white"
                                    }`}
                                  >
                                    Default
                                  </button>
                                  <button
                                    onClick={() => handleSetUserOverride(perm.key, "ALLOW")}
                                    disabled={savingOverrideKey === perm.key}
                                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                      currentOverride === "ALLOW"
                                        ? "bg-emerald-600 text-white"
                                        : "text-zinc-400 hover:text-emerald-400"
                                    }`}
                                  >
                                    Allow
                                  </button>
                                  <button
                                    onClick={() => handleSetUserOverride(perm.key, "DENY")}
                                    disabled={savingOverrideKey === perm.key}
                                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                      currentOverride === "DENY"
                                        ? "bg-red-600 text-white"
                                        : "text-zinc-400 hover:text-red-400"
                                    }`}
                                  >
                                    Deny
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Reason Field for Active Overrides */}
                            {currentOverride !== "DEFAULT" && !isOwnerOnly && (
                              <div className="mt-2.5 pt-2 border-t border-zinc-800/80 flex items-center gap-2">
                                <span className="text-[10px] text-zinc-500 font-semibold shrink-0">Reason:</span>
                                <input
                                  type="text"
                                  value={overrideReasons[perm.key] || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setOverrideReasons((prev) => ({ ...prev, [perm.key]: val }));
                                  }}
                                  placeholder="Document reason for this override (optional)..."
                                  className="flex-1 bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-purple-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSetUserOverride(perm.key, currentOverride, overrideReasons[perm.key])}
                                  disabled={savingOverrideKey === perm.key}
                                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded text-[10px] font-semibold transition-colors shrink-0"
                                >
                                  Save Reason
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-zinc-800 flex justify-between items-center">
              <span className="text-xs text-zinc-500">
                {Object.keys(userOverrides).filter((k) => userOverrides[k] && userOverrides[k] !== "DEFAULT").length} active override(s)
              </span>
              <button
                onClick={() => setOverrideModalUser(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-semibold transition-colors"
              >
                Close
              </button>
            </div>
          </div>

          {/* Reset All Overrides Confirmation Dialog */}
          <ConfirmDialog
            isOpen={resetAllConfirmOpen}
            onClose={() => setResetAllConfirmOpen(false)}
            onConfirm={handleResetAllOverrides}
            title="Reset All Overrides"
            description={`Are you sure you want to reset all individual permission overrides for ${overrideModalUser.name || overrideModalUser.email}? They will immediately revert to the default permissions for the ${ROLE_HUMAN_LABELS[overrideModalUser.role] || overrideModalUser.role} role.`}
            confirmLabel="Reset All to Defaults"
            isDestructive={true}
            isLoading={resettingAll}
          />
        </div>
      )}

      {/* Revoke Invitation Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(inviteToRevoke)}
        onClose={() => setInviteToRevoke(null)}
        onConfirm={executeRevokeInvite}
        title="Revoke Staff Invitation"
        description="Are you sure you want to revoke this pending invitation? The invitation link will immediately become invalid."
        confirmLabel="Revoke Invitation"
        isDestructive={true}
        isLoading={isRevokingInvite}
      />

      {/* Staff Status Change Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(statusChangeStaff)}
        onClose={() => setStatusChangeStaff(null)}
        onConfirm={executeUpdateStaffStatus}
        title={`${statusChangeStaff?.newStatus === "SUSPENDED" ? "Suspend" : "Activate"} Staff Member`}
        description={`Are you sure you want to set the status of ${statusChangeStaff?.name} to ${statusChangeStaff?.newStatus}? ${
          statusChangeStaff?.newStatus === "SUSPENDED"
            ? "They will immediately lose access to all admin and staff capabilities."
            : "They will regain access to their assigned platform permissions."
        }`}
        confirmLabel={`${statusChangeStaff?.newStatus === "SUSPENDED" ? "Suspend Staff" : "Activate Staff"}`}
        isDestructive={statusChangeStaff?.newStatus === "SUSPENDED"}
        isLoading={isUpdatingStatus}
      />
    </div>
  );
}
