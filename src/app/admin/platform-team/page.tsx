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
} from "lucide-react";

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
  const [savingOverrideKey, setSavingOverrideKey] = useState<string | null>(null);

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

  const handleRevokeInvite = async (id: string) => {
    if (!confirm("Are you sure you want to revoke this invitation?")) return;
    try {
      const res = await fetch(`/api/admin/staff/invite?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        setInvitations((prev) => prev.filter((i) => i.id !== id));
      }
    } catch (err) {
      console.error(err);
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
    const overridesMap: Record<string, "DEFAULT" | "ALLOW" | "DENY"> = {};
    for (const ov of member.staffOverrides || []) {
      overridesMap[ov.permissionKey] = ov.effect as any;
    }
    setUserOverrides(overridesMap);
  };

  const handleSetUserOverride = async (
    permissionKey: string,
    effect: "DEFAULT" | "ALLOW" | "DENY"
  ) => {
    if (!overrideModalUser) return;
    setSavingOverrideKey(permissionKey);
    try {
      const res = await fetch("/api/admin/staff/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "USER_OVERRIDE",
          userId: overrideModalUser.id,
          permissionKey,
          effect,
        }),
      });
      if (res.ok) {
        setUserOverrides((prev) => ({
          ...prev,
          [permissionKey]: effect,
        }));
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

  const handleUpdateStaffStatus = async (userId: string, newStatus: string) => {
    if (!confirm(`Are you sure you want to set this staff member's status to ${newStatus}?`)) return;
    try {
      const res = await fetch("/api/admin/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      fetchStaffData();
    } catch (err: any) {
      alert(err.message || "Failed to update staff status");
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
                          {member.role.replace(/_/g, " ")}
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
                                onClick={() => handleUpdateStaffStatus(member.id, "SUSPENDED")}
                                className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/50 text-red-300 border border-red-800/40 rounded-lg text-xs font-semibold transition-colors"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                onClick={() => handleUpdateStaffStatus(member.id, "ACTIVE")}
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
                            {inv.role.replace(/_/g, " ")}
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
                  <option value="SUPPORT_AGENT">SUPPORT_AGENT (Customer support & tickets)</option>
                  <option value="BILLING_ADMIN">BILLING_ADMIN (Wallet, ledger & manual top-ups)</option>
                  <option value="PLATFORM_ADMIN">PLATFORM_ADMIN (Course management & content)</option>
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
          <div className="w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-purple-400" />
                  Individual Staff Overrides: {overrideModalUser.name || overrideModalUser.email}
                </h2>
                <p className="text-xs text-zinc-400">
                  Role: <span className="text-purple-300 font-semibold">{overrideModalUser.role}</span>.
                  Overrides take precedence over role defaults.
                </p>
              </div>
              <button
                onClick={() => setOverrideModalUser(null)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {allPermissions.map((perm) => {
                const isOwnerOnly = ownerOnlyPermissions.includes(perm.key);
                const roleDefaultVal = !!roleDefaults[overrideModalUser.role]?.[perm.key];
                const currentOverride = userOverrides[perm.key] || "DEFAULT";

                return (
                  <div
                    key={perm.key}
                    className="p-3 bg-zinc-950/70 border border-zinc-800/80 rounded-xl flex items-center justify-between gap-4"
                  >
                    <div className="flex-1">
                      <div className="text-xs font-semibold text-white flex items-center gap-2">
                        <span>{perm.label}</span>
                        {isOwnerOnly && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            Owner Only
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500">{perm.description}</div>
                      <div className="text-[10px] text-zinc-400 mt-1 font-mono">
                        Role default:{" "}
                        <span className={roleDefaultVal ? "text-emerald-400" : "text-zinc-500"}>
                          {roleDefaultVal ? "ALLOWED" : "DENIED"}
                        </span>
                      </div>
                    </div>

                    {isOwnerOnly ? (
                      <span className="text-zinc-600 text-xs italic">Locked</span>
                    ) : (
                      <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                        <button
                          onClick={() => handleSetUserOverride(perm.key, "DEFAULT")}
                          disabled={savingOverrideKey === perm.key}
                          className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${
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
                          className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${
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
                          className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${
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
                );
              })}
            </div>

            <div className="pt-3 border-t border-zinc-800 flex justify-end">
              <button
                onClick={() => setOverrideModalUser(null)}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
