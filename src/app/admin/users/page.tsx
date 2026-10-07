"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Users,
  UserPlus,
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Shield,
  LogOut,
  ExternalLink,
  ChevronRight,
  Filter,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

interface AdminUserItem {
  id: string;
  email: string;
  name: string;
  role: string;
  status: "UNVERIFIED" | "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
  membershipType: string;
  membershipStartedAt: string | null;
  membershipExpiresAt: string | null;
  freeCourseAllowance: number;
  isUnlimitedFreeCourses: boolean;
  freeCoursesUsed: number;
  freeCoursesRemaining: number;
  totalEnrollments: number;
  activeCoursesCount?: number;
  revokedCoursesCount?: number;
  expiredCoursesCount?: number;
  allEnrollmentsCount?: number;
  totalCompletedLectures: number;
  lastLoginAt: string | null;
  createdAt: string;
  // Free Tier & Trial fields
  accessTier?: "FREE_TIER" | "PAID_MEMBERSHIP" | "UNLIMITED";
  hasActiveMembership?: boolean;
  trialUsed?: boolean;
  trialStatus?: "AVAILABLE" | "ACTIVE" | "EXPIRED";
  isTrialActive?: boolean;
  isTrialExpired?: boolean;
  trialAllowanceUsed?: number;
  trialAllowanceTotal?: number;
  trialAllowanceFormatted?: string;
  trialCourseTitle?: string | null;
  trialCourseSlug?: string | null;
  trialStartedAt?: string | null;
  trialExpiresAt?: string | null;
}

export default function AdminUsersPage() {
  const { hasCapability } = useAdminPermissions();
  const canApprove = hasCapability("users.directory.approve");
  const canSuspend = hasCapability("users.directory.suspend");
  const canReactivate = hasCapability("users.directory.reactivate");
  const canCreate = hasCapability("users.directory.create");
  const canSearch = hasCapability("users.directory.search");
  const canFilter = hasCapability("users.directory.filter");
  const canExport = hasCapability("users.directory.export");
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // New user form state
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserStatus, setNewUserStatus] = useState("ACTIVE");
  const [newUserMembershipDays, setNewUserMembershipDays] = useState(45);
  const [newUserAllowance, setNewUserAllowance] = useState(5);
  const [isSubmittingNewUser, setIsSubmittingNewUser] = useState(false);
  const [createError, setCreateError] = useState("");

  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadUsers = async (silent = false) => {
    try {
      if (!silent) setIsLoading(true);
      else setIsRefreshing(true);

      const url =
        selectedStatus === "ALL"
          ? `/api/admin/users?search=${encodeURIComponent(searchQuery)}`
          : `/api/admin/users?status=${selectedStatus}&search=${encodeURIComponent(searchQuery)}`;
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users || []);
      }
    } catch (err) {
      console.error("Failed to load users:", err);
    } finally {
      if (!silent) setIsLoading(false);
      else setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [selectedStatus]);

  // Live quiet updates: polls every 10 seconds without full-page flickering or remounting
  useEffect(() => {
    const timer = setInterval(() => {
      loadUsers(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [selectedStatus, searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadUsers();
  };

  const handleQuickStatusChange = async (userId: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === userId ? { ...u, status: newStatus as any } : u
          )
        );
      }
    } catch (err) {
      console.error("Status update error:", err);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingNewUser) return;
    setIsSubmittingNewUser(true);
    setCreateError("");

    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newUserName.trim(),
          email: newUserEmail.trim(),
          password: newUserPassword,
          role: "STUDENT",
          status: newUserStatus,
          membershipDays: Number(newUserMembershipDays) || 45,
          freeCourseAllowance: Number(newUserAllowance) || 5,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setCreateError(data.error || "Failed to create user.");
        setIsSubmittingNewUser(false);
        return;
      }

      setIsCreateModalOpen(false);
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      loadUsers();
    } catch {
      setCreateError("Connection error while creating user.");
    } finally {
      setIsSubmittingNewUser(false);
    }
  };

  // Metrics counts
  const totalCount = users.length;
  const unverifiedCount = users.filter((u) => u.status === "UNVERIFIED").length;
  const pendingCount = users.filter((u) => u.status === "PENDING").length;
  const activeCount = users.filter((u) => u.status === "ACTIVE").length;
  const suspendedCount = users.filter((u) => u.status === "SUSPENDED").length;

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase tracking-wider mb-1">
            <Shield className="w-3.5 h-3.5" />
            <span>Platform Administration</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
            Users &amp; Access Control
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Approve registrations, manage memberships, track active sessions and override course enrollments.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-400">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span>Live Queue</span>
          </div>

          <button
            type="button"
            onClick={() => loadUsers(true)}
            disabled={isRefreshing}
            className="p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs transition-colors cursor-pointer"
            title="Refresh Users"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-amber-400" : ""}`} />
          </button>

          {canCreate && (
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>+ Add User</span>
            </button>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-zinc-900/60 border border-zinc-800">
          <span className="text-[11px] font-medium text-zinc-400 uppercase">
            Total Users
          </span>
          <div className="text-2xl font-extrabold text-zinc-100 mt-1">
            {totalCount}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-800/40">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-amber-300 uppercase">
              Pending Approvals
            </span>
            {pendingCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
            )}
          </div>
          <div className="text-2xl font-extrabold text-amber-400 mt-1">
            {pendingCount}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-800/40">
          <span className="text-[11px] font-medium text-emerald-300 uppercase">
            Active Accounts
          </span>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">
            {activeCount}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-800/40">
          <span className="text-[11px] font-medium text-rose-300 uppercase">
            Suspended
          </span>
          <div className="text-2xl font-extrabold text-rose-400 mt-1">
            {suspendedCount}
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Status Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-zinc-900/80 rounded-xl border border-zinc-800 text-xs">
          {[
            { id: "ALL", label: "All Users" },
            { id: "UNVERIFIED", label: unverifiedCount > 0 ? `Unverified (${unverifiedCount})` : "Unverified" },
            { id: "PENDING", label: `Pending (${pendingCount})` },
            { id: "ACTIVE", label: "Active" },
            { id: "SUSPENDED", label: "Suspended" },
            { id: "REJECTED", label: "Rejected" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                if (canFilter) setSelectedStatus(tab.id);
              }}
              disabled={!canFilter}
              title={canFilter ? tab.label : "Filtering restricted"}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                !canFilter
                  ? "opacity-50 cursor-not-allowed text-zinc-600"
                  : selectedStatus === tab.id
                  ? "bg-zinc-800 text-zinc-100 shadow cursor-pointer"
                  : "text-zinc-400 hover:text-zinc-200 cursor-pointer"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search Input & Export Button */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              disabled={!canSearch}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={canSearch ? "Search email or name..." : "Search restricted"}
              className={`w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-amber-500 transition-colors ${
                !canSearch ? "opacity-50 cursor-not-allowed" : ""
              }`}
            />
          </form>

          <button
            type="button"
            onClick={() => {
              if (!canExport) return;
              window.open(`/api/admin/users?format=csv&status=${selectedStatus}`, "_blank");
            }}
            disabled={!canExport}
            title={canExport ? "Export Users CSV" : "Export restricted"}
            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              canExport
                ? "bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                : "bg-zinc-900/40 border-zinc-800/50 text-zinc-600 cursor-not-allowed"
            }`}
          >
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/90 border-b border-zinc-800 text-zinc-400 uppercase font-mono text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4 font-semibold">User</th>
                <th className="py-3.5 px-4 font-semibold">Status</th>
                <th className="py-3.5 px-4 font-semibold">Access / Plan</th>
                <th className="py-3.5 px-4 font-semibold">Trial / Allowance</th>
                <th className="py-3.5 px-4 font-semibold">Enrollments</th>
                <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-zinc-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-zinc-400" />
                    <span>Loading users...</span>
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-zinc-500">
                    No users matching criteria.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isPending = u.status === "PENDING";
                  const isActive = u.status === "ACTIVE";
                  const isSuspended = u.status === "SUSPENDED";

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-zinc-900/50 transition-colors group"
                    >
                      {/* Name & Email */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center text-xs font-bold text-zinc-300 shrink-0">
                            {u.name ? u.name[0].toUpperCase() : "U"}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-zinc-100 group-hover:text-amber-300 transition-colors">
                                {u.name}
                              </span>
                              {u.role === "ADMIN" && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                                  ADMIN
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-zinc-400 font-mono">
                              {u.email}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            u.status === "ACTIVE"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                              : u.status === "PENDING"
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30 animate-pulse"
                              : u.status === "UNVERIFIED"
                              ? "bg-sky-500/10 text-sky-400 border-sky-500/30"
                              : u.status === "SUSPENDED"
                              ? "bg-rose-500/10 text-rose-400 border-rose-500/30"
                              : "bg-zinc-800 text-zinc-400 border-zinc-700"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.status === "ACTIVE"
                                ? "bg-emerald-400"
                                : u.status === "PENDING"
                                ? "bg-amber-400"
                                : u.status === "UNVERIFIED"
                                ? "bg-sky-400"
                                : u.status === "SUSPENDED"
                                ? "bg-rose-400"
                                : "bg-zinc-400"
                            }`}
                          />
                          <span>{u.status}</span>
                        </span>
                      </td>

                      {/* Access / Plan */}
                      <td className="py-3.5 px-4 text-zinc-300">
                        {u.membershipType === "UNLIMITED" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/30">
                            Unlimited
                          </span>
                        ) : u.hasActiveMembership && u.membershipExpiresAt ? (
                          <div>
                            <span className="font-mono text-emerald-400 font-medium">
                              {Math.ceil(
                                (new Date(u.membershipExpiresAt).getTime() - Date.now()) /
                                  (1000 * 60 * 60 * 24)
                              )}d left
                            </span>
                            <span className="block text-[10px] text-zinc-500">
                              until {new Date(u.membershipExpiresAt).toLocaleDateString()}
                            </span>
                          </div>
                        ) : u.accessTier === "FREE_TIER" || (!u.hasActiveMembership && !u.membershipExpiresAt) ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-800 text-zinc-300 border border-zinc-700 whitespace-nowrap">
                            <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                            <span>Free Tier</span>
                          </span>
                        ) : (
                          <div>
                            <span className="font-mono text-rose-400 text-[11px]">Expired</span>
                            <span className="block text-[10px] text-zinc-500">
                              {u.membershipExpiresAt ? new Date(u.membershipExpiresAt).toLocaleDateString() : ""}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Trial / Allowance */}
                      <td className="py-3.5 px-4 font-mono text-zinc-300">
                        {u.isUnlimitedFreeCourses ? (
                          <span className="text-violet-400">Unlimited</span>
                        ) : u.accessTier === "FREE_TIER" || !u.hasActiveMembership ? (
                          u.trialStatus === "ACTIVE" ? (
                            <div>
                              <span className="text-amber-400 font-semibold text-xs flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                                <span>Trial Active</span>
                              </span>
                              <span
                                className="text-[10px] text-zinc-400 block truncate max-w-[130px]"
                                title={u.trialCourseTitle || "Course Selected"}
                              >
                                1/1 • {u.trialCourseTitle || "Selected"}
                              </span>
                            </div>
                          ) : u.trialStatus === "EXPIRED" ? (
                            <div>
                              <span className="text-zinc-500 font-medium text-xs">Trial Used</span>
                              <span className="text-[10px] text-zinc-500 block">1 / 1 used</span>
                            </div>
                          ) : (
                            <div>
                              <span className="text-emerald-400 font-semibold text-xs">Available</span>
                              <span className="text-[10px] text-zinc-400 block">0 / 1 used</span>
                            </div>
                          )
                        ) : (
                          <span>
                            {u.freeCoursesUsed} / {u.freeCourseAllowance} used
                          </span>
                        )}
                      </td>

                      {/* Enrollments Count */}
                      <td className="py-3.5 px-4 font-mono text-xs">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 font-semibold text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            <span>{u.activeCoursesCount ?? u.totalEnrollments} Active</span>
                          </div>
                          {((u.revokedCoursesCount || 0) > 0 || (u.expiredCoursesCount || 0) > 0) && (
                            <div className="text-[10px] text-zinc-500 font-mono flex items-center gap-1.5">
                              {(u.revokedCoursesCount || 0) > 0 && (
                                <span className="text-rose-400">{u.revokedCoursesCount} Revoked</span>
                              )}
                              {(u.revokedCoursesCount || 0) > 0 && (u.expiredCoursesCount || 0) > 0 && (
                                <span>•</span>
                              )}
                              {(u.expiredCoursesCount || 0) > 0 && (
                                <span className="text-amber-400/80">{u.expiredCoursesCount} Expired</span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {isPending && (
                            <>
                              {canApprove && (
                                <button
                                  onClick={() => handleQuickStatusChange(u.id, "ACTIVE")}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                                  title="Approve account & activate standard membership"
                                >
                                  Approve
                                </button>
                              )}
                              {canSuspend && (
                                <button
                                  onClick={() => handleQuickStatusChange(u.id, "REJECTED")}
                                  className="px-2 py-1 bg-zinc-800 hover:bg-rose-900/60 text-zinc-400 hover:text-rose-300 rounded-lg text-xs transition-colors cursor-pointer"
                                  title="Reject account request"
                                >
                                  Reject
                                </button>
                              )}
                            </>
                          )}

                          {isActive && canSuspend && (
                            <button
                              onClick={() => handleQuickStatusChange(u.id, "SUSPENDED")}
                              className="px-2 py-1 text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 rounded-lg text-xs transition-colors cursor-pointer"
                              title="Suspend account access"
                            >
                              Suspend
                            </button>
                          )}

                          {isSuspended && canReactivate && (
                            <button
                              onClick={() => handleQuickStatusChange(u.id, "ACTIVE")}
                              className="px-2.5 py-1 bg-zinc-800 hover:bg-emerald-900/60 text-emerald-400 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                              title="Reactivate account"
                            >
                              Reactivate
                            </button>
                          )}

                          <Link
                            href={`/admin/users/${u.id}`}
                            className="px-2.5 py-1 text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1"
                          >
                            <span>Manage</span>
                            <ChevronRight className="w-3 h-3" />
                          </Link>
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

      {/* Add User Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="Add New User"
      >
        <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Full Name
            </label>
            <input
              type="text"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="e.g. John Doe"
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Email Address
            </label>
            <input
              type="email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="e.g. john@example.com"
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div>
            <label className="block text-zinc-400 font-medium mb-1">
              Initial Password
            </label>
            <input
              type="password"
              value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              placeholder="Min 6 characters"
              required
              className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Account Type
              </label>
              <div className="w-full bg-zinc-950/80 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-300 font-medium">
                Student (Learner)
              </div>
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Account Status
              </label>
              <select
                value={newUserStatus}
                onChange={(e) => setNewUserStatus(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              >
                <option value="ACTIVE">Active</option>
                <option value="PENDING">Pending</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Membership Duration (Days)
              </label>
              <input
                type="number"
                value={newUserMembershipDays}
                onChange={(e) => setNewUserMembershipDays(Number(e.target.value))}
                min={1}
                max={3650}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              />
            </div>

            <div>
              <label className="block text-zinc-400 font-medium mb-1">
                Free Course Allowance
              </label>
              <input
                type="number"
                value={newUserAllowance}
                onChange={(e) => setNewUserAllowance(Number(e.target.value))}
                min={0}
                max={100}
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-xl px-3 py-2 text-zinc-100 transition-colors"
              />
            </div>
          </div>

          {createError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs">
              {createError}
            </div>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(false)}
              className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingNewUser}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmittingNewUser ? "Creating..." : "Create Account"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
