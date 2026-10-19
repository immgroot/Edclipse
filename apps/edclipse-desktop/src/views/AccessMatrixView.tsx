import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Users,
  Shield,
  Monitor,
  Laptop,
  Lock,
  Search,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  ChevronRight,
  Clock,
  Sliders,
} from "lucide-react";
import {
  DesktopSession,
  StaffDirectoryItemDTO,
  StaffAccessProfileDTO,
  DesktopDeviceItemDTO,
} from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PermissionDeniedState } from "../components/ui/PermissionDeniedState";
import {
  fetchStaffDirectory,
  fetchStaffDetail,
  fetchDesktopDevices,
  AccessMatrixPermissionDeniedError,
} from "../services/desktopAccessMatrix";
import { launchAdminPortal } from "../services/desktopAdminSso";

export interface AccessMatrixViewProps {
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

type MainTab = "DIRECTORY" | "DEVICES";
type ProfileSubTab = "CAPABILITIES" | "DEVICES";

export const AccessMatrixView: React.FC<AccessMatrixViewProps> = ({
  session,
  onNavigateHome,
  onOpenAuth: _onOpenAuth,
}) => {
  const isSuper = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin
  );

  const canViewMatrix = Boolean(
    isSuper ||
    session?.capabilities?.["staff.roster.view"] ||
    session?.capabilities?.["commerce.matrix.view"]
  );

  // Tab & Navigation State
  const [activeMainTab, setActiveMainTab] = useState<MainTab>("DIRECTORY");
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [profileSubTab, setProfileSubTab] = useState<ProfileSubTab>("CAPABILITIES");

  // Staff Directory State
  const [staffList, setStaffList] = useState<StaffDirectoryItemDTO[]>([]);
  const [totalStaff, setTotalStaff] = useState<number>(0);
  const [branches, setBranches] = useState<Array<{ code: string; name: string }>>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [branchFilter, setBranchFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Selected Staff Profile State
  const [selectedProfile, setSelectedProfile] = useState<StaffAccessProfileDTO | null>(null);
  const [capabilityCategoryFilter, setCapabilityCategoryFilter] = useState<string>("ALL");
  const [capabilityStatusFilter, setCapabilityStatusFilter] = useState<"ALL" | "ALLOWED" | "LOCKED" | "OVERRIDDEN">("ALL");
  const [capabilitySearch, setCapabilitySearch] = useState<string>("");

  // Devices Manager State
  const [devicesList, setDevicesList] = useState<DesktopDeviceItemDTO[]>([]);
  const [devicesStatusFilter, setDevicesStatusFilter] = useState<"ALL" | "ACTIVE" | "REVOKED">("ALL");
  const [devicesSearch, setDevicesSearch] = useState<string>("");
  const [deviceStats, setDeviceStats] = useState<{ total: number; active: number; revoked: number }>({
    total: 0,
    active: 0,
    revoked: 0,
  });

  // Loading & Partitioned Error States
  const [isLoadingDirectory, setIsLoadingDirectory] = useState<boolean>(true);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(false);
  const [isLoadingDevices, setIsLoadingDevices] = useState<boolean>(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [ssoError, setSsoError] = useState<string | null>(null);
  const [isDenied, setIsDenied] = useState<boolean>(false);
  const [isSsoLaunching, setIsSsoLaunching] = useState<boolean>(false);

  // Search Debouncing (300ms) to prevent race conditions on rapid keystrokes
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>(searchQuery);
  const [debouncedDevicesSearch, setDebouncedDevicesSearch] = useState<string>(devicesSearch);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedDevicesSearch(devicesSearch);
    }, 300);
    return () => clearTimeout(timer);
  }, [devicesSearch]);

  // Stale profile request cancellation ref
  const profileAbortRef = useRef<AbortController | null>(null);

  // Account switching invalidation: clear state, pending requests, and previous errors when session user changes
  useEffect(() => {
    profileAbortRef.current?.abort();
    profileAbortRef.current = null;
    setSelectedStaffId(null);
    setSelectedProfile(null);
    setDirectoryError(null);
    setDevicesError(null);
    setProfileError(null);
    setSsoError(null);
    setIsDenied(false); // Finding 2: Reset isDenied so new session re-evaluates permissions
  }, [session?.user?.id]);

  // Component unmount cleanup: abort in-flight profile requests
  useEffect(() => {
    return () => {
      profileAbortRef.current?.abort();
      profileAbortRef.current = null;
    };
  }, []);

  // Load Staff Directory with cancellation and debounced search
  const loadDirectory = useCallback(async (signal?: AbortSignal) => {
    if (!session || !canViewMatrix) return;
    setIsLoadingDirectory(true);
    setDirectoryError(null);
    try {
      const res = await fetchStaffDirectory(
        session,
        {
          search: debouncedSearchQuery.trim() || undefined,
          role: roleFilter !== "ALL" ? roleFilter : undefined,
          branch: branchFilter !== "ALL" ? branchFilter : undefined,
          status: statusFilter !== "ALL" ? statusFilter : undefined,
        },
        { signal }
      );
      if (signal?.aborted) return;
      if (res.success) {
        setStaffList(res.staff);
        setTotalStaff(res.total);
        if (res.branches?.length) setBranches(res.branches);
        if (res.roles?.length) setRoles(res.roles);
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED" || signal?.aborted) {
        return; // Stale query aborted, ignore
      }
      if (err instanceof AccessMatrixPermissionDeniedError) {
        setIsDenied(true);
      } else {
        setDirectoryError(err.message || "Failed to load staff directory.");
      }
    } finally {
      if (!signal?.aborted) {
        setIsLoadingDirectory(false);
      }
    }
  }, [session, canViewMatrix, debouncedSearchQuery, roleFilter, branchFilter, statusFilter]);

  // Load Devices Inventory with cancellation and debounced search
  const loadDevices = useCallback(async (signal?: AbortSignal) => {
    if (!session || !canViewMatrix) return;
    setIsLoadingDevices(true);
    setDevicesError(null);
    try {
      const res = await fetchDesktopDevices(
        session,
        {
          status: devicesStatusFilter,
          search: debouncedDevicesSearch.trim() || undefined,
        },
        { signal }
      );
      if (signal?.aborted) return;
      if (res.success) {
        setDevicesList(res.devices);
        setDeviceStats({
          total: res.total,
          active: res.activeCount,
          revoked: res.revokedCount,
        });
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED" || signal?.aborted) {
        return; // Stale query aborted, ignore
      }
      if (err instanceof AccessMatrixPermissionDeniedError) {
        setIsDenied(true);
      } else {
        setDevicesError(err.message || "Failed to load trusted devices.");
      }
    } finally {
      if (!signal?.aborted) {
        setIsLoadingDevices(false);
      }
    }
  }, [session, canViewMatrix, devicesStatusFilter, debouncedDevicesSearch]);

  // Load Staff Detail with cancellation and race-condition target verification
  const loadStaffProfile = useCallback(async (staffId: string, signal?: AbortSignal) => {
    if (!session || !canViewMatrix) return;
    setIsLoadingProfile(true);
    setProfileError(null);
    try {
      const res = await fetchStaffDetail(session, staffId, { signal });
      if (signal?.aborted) return;
      if (res.success && res.profile) {
        // Finding 1 Invariant: Verify returned profile matches current target before committing to state
        if (res.profile.user.id === staffId) {
          setSelectedProfile(res.profile);
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError" || err.message === "REQUEST_ABORTED" || signal?.aborted) {
        return;
      }
      setProfileError(err.message || "Failed to load staff access profile.");
    } finally {
      if (!signal?.aborted) {
        setIsLoadingProfile(false);
      }
    }
  }, [session, canViewMatrix]);

  useEffect(() => {
    const controller = new AbortController();
    if (activeMainTab === "DIRECTORY") {
      loadDirectory(controller.signal);
    } else if (activeMainTab === "DEVICES") {
      loadDevices(controller.signal);
    }
    return () => {
      controller.abort();
    };
  }, [activeMainTab, loadDirectory, loadDevices]);

  const handleSelectStaff = (staffId: string) => {
    profileAbortRef.current?.abort();
    const controller = new AbortController();
    profileAbortRef.current = controller;
    setSelectedStaffId(staffId);
    setProfileSubTab("CAPABILITIES");
    loadStaffProfile(staffId, controller.signal);
  };

  const handleBackToDirectory = () => {
    profileAbortRef.current?.abort();
    profileAbortRef.current = null;
    setSelectedStaffId(null);
    setSelectedProfile(null);
    setProfileError(null);
  };

  const handleLaunchWebSso = async () => {
    if (!session || isSsoLaunching) return;
    setIsSsoLaunching(true);
    setSsoError(null);
    try {
      await launchAdminPortal("/admin/access-matrix", session);
    } catch (err: any) {
      setSsoError(err.message || "Failed to launch Web Admin Single-Sign-On.");
    } finally {
      setIsSsoLaunching(false);
    }
  };

  // Filtered Capabilities for Selected Staff
  const filteredCapabilities = useMemo(() => {
    if (!selectedProfile?.capabilityItems) return [];
    let items = selectedProfile.capabilityItems;

    if (capabilityCategoryFilter !== "ALL") {
      items = items.filter((c) => c.section.toUpperCase() === capabilityCategoryFilter.toUpperCase());
    }

    if (capabilityStatusFilter === "ALLOWED") {
      items = items.filter((c) => c.allowed);
    } else if (capabilityStatusFilter === "LOCKED") {
      items = items.filter((c) => c.presentation === "LOCKED");
    } else if (capabilityStatusFilter === "OVERRIDDEN") {
      items = items.filter((c) => c.individualOverride !== "DEFAULT" || c.temporaryActive);
    }

    if (capabilitySearch.trim()) {
      const q = capabilitySearch.toLowerCase().trim();
      items = items.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.id.toLowerCase().includes(q) ||
          c.section.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q)
      );
    }

    return items;
  }, [selectedProfile, capabilityCategoryFilter, capabilityStatusFilter, capabilitySearch]);

  const capabilitySections = useMemo(() => {
    if (!selectedProfile?.capabilityItems) return [];
    const set = new Set<string>();
    for (const item of selectedProfile.capabilityItems) {
      if (item.section) set.add(item.section);
    }
    return Array.from(set).sort();
  }, [selectedProfile]);

  if (!canViewMatrix || isDenied) {
    return (
      <PermissionDeniedState
        requiredCapability="staff.roster.view"
        moduleName="Staff Access Matrix & Remote Device Manager"
        onBack={onNavigateHome}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 text-slate-100 overflow-hidden font-sans">
      {/* Top Header Bar */}
      <header className="px-6 py-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="text-lg font-semibold text-white tracking-tight">
                Staff Access Matrix & Remote Device Manager
              </h1>
              <Badge variant="brand" className="text-xs uppercase font-mono">
                Phase 2.6 Native
              </Badge>
              <Badge variant="warning" className="text-xs font-mono">
                Read-Only Foundation
              </Badge>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Authoritative RBAC 4.0 capability derivation, individual overrides, and trusted device telemetry.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => (activeMainTab === "DIRECTORY" ? loadDirectory() : loadDevices())}
            disabled={activeMainTab === "DIRECTORY" ? isLoadingDirectory : isLoadingDevices}
            className="border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 mr-1.5 ${
                (activeMainTab === "DIRECTORY" ? isLoadingDirectory : isLoadingDevices)
                  ? "animate-spin text-indigo-400"
                  : ""
              }`}
            />
            Sync State
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleLaunchWebSso}
            disabled={isSsoLaunching}
            className="border-indigo-500/30 bg-indigo-950/40 hover:bg-indigo-900/60 text-indigo-300 text-xs"
            title="Open legacy Web Access Matrix console via secure desktop SSO bridge"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
            Web Matrix SSO
          </Button>
        </div>
      </header>

      {/* Security Governance Notice Banner */}
      <div className="bg-amber-950/30 border-b border-amber-900/40 px-6 py-2 flex items-center justify-between text-xs text-amber-300 shrink-0">
        <div className="flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>Read-Only Access Governance:</strong> Staff permission modifications, account suspensions, and device revocations require dual-authorization (4-eyes principle) and are staged in the Phase 2.6 proposal.
          </span>
        </div>
        <div className="flex items-center space-x-2 text-[11px] text-amber-400/80 font-mono">
          <Lock className="w-3 h-3" />
          <span>MUTATIONS_DISABLED</span>
        </div>
      </div>

      {/* Main Tabs (Directory vs Devices) */}
      {!selectedStaffId && (
        <div className="px-6 pt-3 bg-slate-900/50 border-b border-slate-800 flex items-center space-x-6 shrink-0">
          <button
            onClick={() => setActiveMainTab("DIRECTORY")}
            className={`pb-3 text-sm font-medium flex items-center space-x-2 border-b-2 transition-colors ${
              activeMainTab === "DIRECTORY"
                ? "border-indigo-500 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Staff Directory</span>
            <Badge variant="neutral" className="text-[11px] px-1.5 py-0">
              {totalStaff}
            </Badge>
          </button>

          <button
            onClick={() => setActiveMainTab("DEVICES")}
            className={`pb-3 text-sm font-medium flex items-center space-x-2 border-b-2 transition-colors ${
              activeMainTab === "DEVICES"
                ? "border-indigo-500 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Monitor className="w-4 h-4" />
            <span>Remote Device Manager</span>
            <Badge variant="neutral" className="text-[11px] px-1.5 py-0">
              {deviceStats.total}
            </Badge>
          </button>
        </div>
      )}

      {/* Global SSO Error Banner */}
      {ssoError && (
        <div className="mx-6 mt-4 p-3 bg-rose-950/40 border border-rose-800 rounded-lg flex items-center justify-between text-xs text-rose-300 shrink-0">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{ssoError}</span>
          </div>
          <button
            onClick={() => setSsoError(null)}
            className="text-rose-400 hover:text-rose-200 font-mono text-xs"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* =================================================================== */}
        {/* VIEW 1: STAFF DIRECTORY */}
        {/* =================================================================== */}
        {activeMainTab === "DIRECTORY" && !selectedStaffId && (
          <div className="space-y-4">
            {/* Filter Bar */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-900/60 p-3 rounded-lg border border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search staff by name or email..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="ALL">All Roles</option>
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full px-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="ALL">All Account Standings</option>
                  <option value="ACTIVE">Active Staff Only</option>
                  <option value="SUSPENDED">Suspended Staff</option>
                </select>
              </div>
            </div>

            {/* Staff Directory Table */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Canonical Role & Branch</th>
                    <th className="py-3 px-4">Standing</th>
                    <th className="py-3 px-4">Governance Overrides</th>
                    <th className="py-3 px-4">Trusted Devices</th>
                    <th className="py-3 px-4 text-right">Inspection</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {isLoadingDirectory ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-indigo-400 mb-2" />
                        <span>Deriving staff access directory from authoritative store...</span>
                      </td>
                    </tr>
                  ) : directoryError ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-rose-400">
                        <AlertCircle className="w-8 h-8 mx-auto text-rose-500 mb-2" />
                        <p className="font-medium text-rose-300">Failed to load staff directory</p>
                        <p className="text-slate-400 text-xs mt-1">{directoryError}</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => loadDirectory()}
                          className="mt-3 border-rose-800 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 text-xs"
                        >
                          Retry
                        </Button>
                      </td>
                    </tr>
                  ) : staffList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <Users className="w-8 h-8 mx-auto text-slate-600 mb-2" />
                        <p className="font-medium text-slate-300">No staff accounts matched criteria.</p>
                        <p className="text-slate-500 text-[11px] mt-1">Try broadening your search or role filters.</p>
                      </td>
                    </tr>
                  ) : (
                    staffList.map((staff) => (
                      <tr
                        key={staff.id}
                        onClick={() => handleSelectStaff(staff.id)}
                        className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-2">
                            <div className="w-7 h-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 font-medium text-xs">
                              {staff.name ? staff.name.charAt(0).toUpperCase() : "U"}
                            </div>
                            <div>
                              <div className="font-medium text-slate-200 flex items-center space-x-1.5">
                                <span>{staff.name || "Unnamed Staff"}</span>
                                {staff.isPlatformOwner && (
                                  <Badge variant="brand" className="text-[10px] px-1 py-0 font-mono">
                                    Founder
                                  </Badge>
                                )}
                              </div>
                              <div className="text-slate-500 text-[11px]">{staff.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-300">
                            {staff.staffRole?.name || staff.role}
                          </div>
                          <div className="text-slate-500 text-[11px]">
                            {staff.staffBranch?.name || "Global Platform"}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          {staff.staffStatus === "ACTIVE" ? (
                            <Badge variant="success" className="text-[10px] font-mono">
                              ACTIVE
                            </Badge>
                          ) : (
                            <Badge variant="danger" className="text-[10px] font-mono">
                              {staff.staffStatus}
                            </Badge>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-1.5">
                            {staff.overridesCount > 0 ? (
                              <Badge variant="warning" className="text-[10px]">
                                {staff.overridesCount} override{staff.overridesCount > 1 ? "s" : ""}
                              </Badge>
                            ) : (
                              <span className="text-slate-500 text-[11px]">Role baseline</span>
                            )}
                            {staff.activeTemporaryGrantsCount > 0 && (
                              <Badge variant="info" className="text-[10px]">
                                {staff.activeTemporaryGrantsCount} temporary
                              </Badge>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-1.5">
                            <Monitor className="w-3.5 h-3.5 text-slate-400" />
                            <span className="text-slate-300 font-mono">
                              {staff.activeDeviceCount} active
                            </span>
                            <span className="text-slate-500 text-[11px]">
                              / {staff.deviceCount} total
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-indigo-400 hover:text-indigo-300 hover:bg-indigo-950/40 text-xs py-1 px-2"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectStaff(staff.id);
                            }}
                          >
                            <span>Inspect 360</span>
                            <ChevronRight className="w-3.5 h-3.5 ml-1" />
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* VIEW 2: DETAILED STAFF ACCESS PROFILE & 4.0 CAPABILITY MATRIX */}
        {/* =================================================================== */}
        {selectedStaffId && (
          <div className="space-y-6">
            {/* Back button and profile heading */}
            <div className="flex items-center justify-between">
              <button
                onClick={handleBackToDirectory}
                className="flex items-center space-x-1.5 text-xs text-slate-400 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Return to Staff Directory</span>
              </button>

              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectedStaffId && handleSelectStaff(selectedStaffId)}
                  disabled={isLoadingProfile}
                  className="border-slate-700 bg-slate-800 text-slate-300 text-xs py-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 mr-1 ${isLoadingProfile ? "animate-spin" : ""}`} />
                  Re-evaluate Engine
                </Button>
              </div>
            </div>

            {isLoadingProfile ? (
              <div className="py-20 text-center text-slate-400">
                <RefreshCw className="w-8 h-8 animate-spin mx-auto text-indigo-400 mb-3" />
                <p className="font-medium text-slate-300">
                  Executing Authoritative RBAC 4.0 Resolution Engine...
                </p>
                <p className="text-slate-500 text-xs mt-1">
                  Evaluating permanent invariants, branch ceilings, personal overrides, and DAG dependencies.
                </p>
              </div>
            ) : profileError || !selectedProfile ? (
              <div className="py-20 text-center text-rose-400">
                <AlertCircle className="w-8 h-8 mx-auto text-rose-500 mb-3" />
                <p className="font-medium text-rose-300">
                  {profileError || "Staff access profile could not be loaded."}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectedStaffId && handleSelectStaff(selectedStaffId)}
                  className="mt-4 border-rose-800 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 text-xs"
                >
                  Retry Resolution Engine
                </Button>
              </div>
            ) : (
              <>
                {/* Staff Summary Card */}
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start space-x-4">
                      <div className="w-12 h-12 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 text-lg font-bold">
                        {selectedProfile.user.name?.charAt(0).toUpperCase() || "U"}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h2 className="text-base font-semibold text-white">
                            {selectedProfile.user.name || "Staff Member"}
                          </h2>
                          {selectedProfile.user.isPlatformOwner && (
                            <Badge variant="brand" className="text-[10px] font-mono">
                              Platform Founder
                            </Badge>
                          )}
                          {selectedProfile.user.staffStatus === "ACTIVE" ? (
                            <Badge variant="success" className="text-[10px] font-mono">
                              ACTIVE
                            </Badge>
                          ) : (
                            <Badge variant="danger" className="text-[10px] font-mono">
                              {selectedProfile.user.staffStatus}
                            </Badge>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {selectedProfile.user.email} • ID: <span className="font-mono text-slate-300">{selectedProfile.user.id}</span>
                        </div>
                        <div className="flex items-center space-x-3 text-xs text-slate-400 mt-2">
                          <span>
                            Role: <strong className="text-slate-200">{selectedProfile.user.staffRole?.name || selectedProfile.user.role}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Branch: <strong className="text-slate-200">{selectedProfile.user.staffBranch?.name || "Global Platform"}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            MFA: <strong className={selectedProfile.user.mfaEnabled ? "text-emerald-400" : "text-amber-400"}>{selectedProfile.user.mfaEnabled ? "Enforced" : "Disabled"}</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Quick Metric Pills */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center text-xs">
                      <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700/60">
                        <div className="text-emerald-400 font-bold text-base font-mono">
                          {selectedProfile.summary.allowedCount}
                        </div>
                        <div className="text-slate-400 text-[10px] uppercase tracking-wider">Allowed</div>
                      </div>
                      <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700/60">
                        <div className="text-slate-300 font-bold text-base font-mono">
                          {selectedProfile.summary.lockedCount}
                        </div>
                        <div className="text-slate-400 text-[10px] uppercase tracking-wider">Locked</div>
                      </div>
                      <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700/60">
                        <div className="text-amber-400 font-bold text-base font-mono">
                          {selectedProfile.summary.overridesCount}
                        </div>
                        <div className="text-slate-400 text-[10px] uppercase tracking-wider">Overrides</div>
                      </div>
                      <div className="bg-slate-800/80 p-2.5 rounded border border-slate-700/60">
                        <div className="text-indigo-400 font-bold text-base font-mono">
                          {selectedProfile.summary.activeDevicesCount}
                        </div>
                        <div className="text-slate-400 text-[10px] uppercase tracking-wider">Devices</div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sub-tab navigation: Capability Matrix vs Trusted Devices */}
                <div className="flex items-center space-x-6 border-b border-slate-800 pb-2">
                  <button
                    onClick={() => setProfileSubTab("CAPABILITIES")}
                    className={`text-xs font-semibold flex items-center space-x-2 pb-1 border-b-2 transition-colors ${
                      profileSubTab === "CAPABILITIES"
                        ? "border-indigo-500 text-white"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>RBAC 4.0 Capability Matrix ({selectedProfile.capabilityItems.length})</span>
                  </button>

                  <button
                    onClick={() => setProfileSubTab("DEVICES")}
                    className={`text-xs font-semibold flex items-center space-x-2 pb-1 border-b-2 transition-colors ${
                      profileSubTab === "DEVICES"
                        ? "border-indigo-500 text-white"
                        : "border-transparent text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Registered Workstations ({selectedProfile.devices.length})</span>
                  </button>
                </div>

                {/* SUBTAB 1: CAPABILITY MATRIX */}
                {profileSubTab === "CAPABILITIES" && (
                  <div className="space-y-4">
                    {/* Capability Filter Bar */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-900/60 p-3 rounded-lg border border-slate-800">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          placeholder="Search capabilities by name, ID or route..."
                          value={capabilitySearch}
                          onChange={(e) => setCapabilitySearch(e.target.value)}
                          className="w-full pl-9 pr-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <select
                          value={capabilityCategoryFilter}
                          onChange={(e) => setCapabilityCategoryFilter(e.target.value)}
                          className="w-full px-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white focus:outline-none focus:border-indigo-500"
                        >
                          <option value="ALL">All Capability Groups</option>
                          {capabilitySections.map((sec) => (
                            <option key={sec} value={sec}>
                              {sec} Group
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => setCapabilityStatusFilter("ALL")}
                          className={`px-2.5 py-1 rounded text-xs transition-colors ${
                            capabilityStatusFilter === "ALL"
                              ? "bg-slate-700 text-white font-medium"
                              : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          All ({selectedProfile.capabilityItems.length})
                        </button>
                        <button
                          onClick={() => setCapabilityStatusFilter("ALLOWED")}
                          className={`px-2.5 py-1 rounded text-xs transition-colors ${
                            capabilityStatusFilter === "ALLOWED"
                              ? "bg-emerald-950 border border-emerald-700 text-emerald-300 font-medium"
                              : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          Allowed ({selectedProfile.summary.allowedCount})
                        </button>
                        <button
                          onClick={() => setCapabilityStatusFilter("LOCKED")}
                          className={`px-2.5 py-1 rounded text-xs transition-colors ${
                            capabilityStatusFilter === "LOCKED"
                              ? "bg-slate-800 border border-slate-600 text-slate-200 font-medium"
                              : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          Locked ({selectedProfile.summary.lockedCount})
                        </button>
                        <button
                          onClick={() => setCapabilityStatusFilter("OVERRIDDEN")}
                          className={`px-2.5 py-1 rounded text-xs transition-colors ${
                            capabilityStatusFilter === "OVERRIDDEN"
                              ? "bg-amber-950 border border-amber-700 text-amber-300 font-medium"
                              : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
                          }`}
                        >
                          Overrides
                        </button>
                      </div>
                    </div>

                    {/* Active Overrides & Temporary Grants Callouts (if present) */}
                    {(selectedProfile.overrides.length > 0 || selectedProfile.temporaryGrants.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {selectedProfile.overrides.length > 0 && (
                          <div className="bg-amber-950/20 border border-amber-900/50 rounded-lg p-3 space-y-2">
                            <div className="text-xs font-semibold text-amber-300 flex items-center space-x-1.5">
                              <Sliders className="w-3.5 h-3.5" />
                              <span>Explicit Individual Overrides ({selectedProfile.overrides.length})</span>
                            </div>
                            <div className="space-y-1.5">
                              {selectedProfile.overrides.map((ovr) => (
                                <div
                                  key={ovr.id}
                                  className="text-xs bg-slate-900/80 p-2 rounded border border-slate-800 flex items-start justify-between"
                                >
                                  <div>
                                    <div className="font-mono text-slate-200">{ovr.permission}</div>
                                    {ovr.reason && <div className="text-slate-400 text-[11px] mt-0.5">{ovr.reason}</div>}
                                  </div>
                                  <Badge
                                    variant={ovr.effect === "ALLOW" ? "success" : "danger"}
                                    className="text-[10px] font-mono ml-2 shrink-0"
                                  >
                                    {ovr.effect}
                                  </Badge>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {selectedProfile.temporaryGrants.length > 0 && (
                          <div className="bg-sky-950/20 border border-sky-900/50 rounded-lg p-3 space-y-2">
                            <div className="text-xs font-semibold text-sky-300 flex items-center space-x-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Active Temporary Elevations ({selectedProfile.temporaryGrants.length})</span>
                            </div>
                            <div className="space-y-1.5">
                              {selectedProfile.temporaryGrants.map((tmp) => (
                                <div
                                  key={tmp.id}
                                  className="text-xs bg-slate-900/80 p-2 rounded border border-slate-800 flex items-start justify-between"
                                >
                                  <div>
                                    <div className="font-mono text-slate-200">{tmp.capabilityId}</div>
                                    {tmp.reason && <div className="text-slate-400 text-[11px] mt-0.5">{tmp.reason}</div>}
                                    <div className="text-slate-500 text-[10px] mt-0.5">
                                      Expires: {new Date(tmp.expiresAt).toLocaleString()}
                                    </div>
                                  </div>
                                  <Badge variant="info" className="text-[10px] font-mono ml-2 shrink-0">
                                    ELEVATED
                                  </Badge>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Capabilities List */}
                    <div className="bg-slate-900/60 border border-slate-800 rounded-lg overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                          <tr>
                            <th className="py-3 px-4">Capability Name & ID</th>
                            <th className="py-3 px-4">Group</th>
                            <th className="py-3 px-4">Role Default</th>
                            <th className="py-3 px-4">Durable Override</th>
                            <th className="py-3 px-4">Effective Status</th>
                            <th className="py-3 px-4">Resolution Origin</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {filteredCapabilities.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-8 text-center text-slate-500">
                                No capabilities match the current search or status filter.
                              </td>
                            </tr>
                          ) : (
                            filteredCapabilities.map((cap) => (
                              <tr key={cap.id} className="hover:bg-slate-800/30 transition-colors">
                                <td className="py-3 px-4">
                                  <div className="font-medium text-slate-200">{cap.name}</div>
                                  <div className="font-mono text-[11px] text-slate-400">{cap.id}</div>
                                  {cap.description && (
                                    <div className="text-slate-500 text-[11px] mt-0.5 line-clamp-1">
                                      {cap.description}
                                    </div>
                                  )}
                                </td>

                                <td className="py-3 px-4">
                                  <Badge variant="neutral" className="text-[10px]">
                                    {cap.section}
                                  </Badge>
                                </td>

                                <td className="py-3 px-4">
                                  {cap.roleDefaultAllowed ? (
                                    <span className="text-emerald-400 font-mono text-[11px] flex items-center space-x-1">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>ALLOW</span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-500 font-mono text-[11px] flex items-center space-x-1">
                                      <XCircle className="w-3 h-3" />
                                      <span>DENY</span>
                                    </span>
                                  )}
                                </td>

                                <td className="py-3 px-4">
                                  {cap.individualOverride !== "DEFAULT" ? (
                                    <Badge
                                      variant={cap.individualOverride === "ALLOW" ? "success" : "danger"}
                                      className="text-[10px] font-mono"
                                    >
                                      OVERRIDE: {cap.individualOverride}
                                    </Badge>
                                  ) : cap.temporaryActive ? (
                                    <Badge variant="info" className="text-[10px] font-mono">
                                      TEMPORARY
                                    </Badge>
                                  ) : (
                                    <span className="text-slate-500 text-[11px]">—</span>
                                  )}
                                </td>

                                <td className="py-3 px-4">
                                  {cap.allowed ? (
                                    <Badge variant="success" className="text-[10px] font-mono">
                                      AVAILABLE
                                    </Badge>
                                  ) : (
                                    <Badge variant="neutral" className="text-[10px] font-mono">
                                      {cap.presentation}
                                    </Badge>
                                  )}
                                </td>

                                <td className="py-3 px-4">
                                  <div className="text-slate-300 text-[11px]">{cap.explanation}</div>
                                  <div className="text-slate-500 text-[10px] font-mono mt-0.5">
                                    Reason: {cap.reason}
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* SUBTAB 2: REGISTERED DEVICES FOR THIS STAFF */}
                {profileSubTab === "DEVICES" && (
                  <div className="space-y-4">
                    <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-4">
                      <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3">
                        Registered Desktop Workstations for {selectedProfile.user.name}
                      </h3>

                      {selectedProfile.devices.length === 0 ? (
                        <div className="py-8 text-center text-slate-500 text-xs">
                          <Monitor className="w-6 h-6 mx-auto mb-2 text-slate-600" />
                          <span>No desktop devices currently enrolled for this staff member.</span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {selectedProfile.devices.map((dev) => (
                            <div
                              key={dev.id}
                              className={`p-3.5 rounded-lg border text-xs space-y-2 ${
                                dev.status === "ACTIVE"
                                  ? "bg-slate-900 border-slate-700/80"
                                  : "bg-slate-950/60 border-rose-900/40 opacity-75"
                              }`}
                            >
                              <div className="flex items-start justify-between">
                                <div className="flex items-center space-x-2">
                                  <div className="w-8 h-8 rounded bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300">
                                    <Laptop className="w-4 h-4" />
                                  </div>
                                  <div>
                                    <div className="font-semibold text-white">{dev.deviceLabel}</div>
                                    <div className="text-slate-400 font-mono text-[11px]">
                                      ID: {dev.clientDeviceId}
                                    </div>
                                  </div>
                                </div>
                                <Badge
                                  variant={dev.status === "ACTIVE" ? "success" : "danger"}
                                  className="text-[10px] font-mono"
                                >
                                  {dev.status}
                                </Badge>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400 border-t border-slate-800/80 pt-2">
                                <div>
                                  OS: <span className="text-slate-200">{dev.osVersion || "Unknown"}</span>
                                </div>
                                <div>
                                  App Version: <span className="text-slate-200 font-mono">{dev.appVersion || "Unknown"}</span>
                                </div>
                                <div>
                                  Registered:{" "}
                                  <span className="text-slate-200">
                                    {new Date(dev.createdAt).toLocaleDateString()}
                                  </span>
                                </div>
                                <div>
                                  Last Seen:{" "}
                                  <span className="text-slate-200">
                                    {dev.lastSeenAt ? new Date(dev.lastSeenAt).toLocaleString() : "Never seen"}
                                  </span>
                                </div>
                                <div>
                                  IP Address:{" "}
                                  <span className="text-slate-200 font-mono">{dev.ipAddress || "[REDACTED]"}</span>
                                </div>
                              </div>

                              {dev.status === "REVOKED" && dev.revokedReason && (
                                <div className="bg-rose-950/40 border border-rose-900/50 p-2 rounded text-[11px] text-rose-300">
                                  <strong>Revoked:</strong> {dev.revokedReason}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* =================================================================== */}
        {/* VIEW 3: REMOTE TRUSTED DEVICES MANAGER INVENTORY */}
        {/* =================================================================== */}
        {activeMainTab === "DEVICES" && (
          <div className="space-y-4">
            {/* Filter & Metric Bar */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-900/60 p-3 rounded-lg border border-slate-800">
              <div className="relative md:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search devices by label, owner name, email or client device ID..."
                  value={devicesSearch}
                  onChange={(e) => setDevicesSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <select
                  value={devicesStatusFilter}
                  onChange={(e) => setDevicesStatusFilter(e.target.value as any)}
                  className="w-full px-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-md text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="ALL">All Device Statuses ({deviceStats.total})</option>
                  <option value="ACTIVE">Active Workstations Only ({deviceStats.active})</option>
                  <option value="REVOKED">Revoked Workstations ({deviceStats.revoked})</option>
                </select>
              </div>

              <div className="flex items-center justify-end space-x-2 text-xs">
                <div className="bg-slate-800/80 px-3 py-1 rounded border border-slate-700 text-emerald-400 font-mono">
                  {deviceStats.active} Active
                </div>
                <div className="bg-slate-800/80 px-3 py-1 rounded border border-slate-700 text-rose-400 font-mono">
                  {deviceStats.revoked} Revoked
                </div>
              </div>
            </div>

            {/* Devices Inventory Table */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Workstation Label & OS</th>
                    <th className="py-3 px-4">Authorized Staff Owner</th>
                    <th className="py-3 px-4">Trust Status</th>
                    <th className="py-3 px-4">Telemetry Activity</th>
                    <th className="py-3 px-4">Network / IP</th>
                    <th className="py-3 px-4 text-right">Revocation Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {isLoadingDevices ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-indigo-400 mb-2" />
                        <span>Querying trusted device posture and telemetry...</span>
                      </td>
                    </tr>
                  ) : devicesError ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-rose-400">
                        <AlertCircle className="w-8 h-8 mx-auto text-rose-500 mb-2" />
                        <p className="font-medium text-rose-300">Failed to load device inventory</p>
                        <p className="text-slate-400 text-xs mt-1">{devicesError}</p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => loadDevices()}
                          className="mt-3 border-rose-800 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 text-xs"
                        >
                          Retry
                        </Button>
                      </td>
                    </tr>
                  ) : devicesList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <Monitor className="w-8 h-8 mx-auto text-slate-600 mb-2" />
                        <p className="font-medium text-slate-300">No desktop devices match search query.</p>
                      </td>
                    </tr>
                  ) : (
                    devicesList.map((dev) => (
                      <tr key={dev.id} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-2.5">
                            <div className="w-8 h-8 rounded bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0">
                              <Laptop className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="font-semibold text-slate-200">{dev.deviceLabel}</div>
                              <div className="text-slate-400 text-[11px] font-mono">
                                {dev.osVersion || "Unknown OS"} • App {dev.appVersion ? `v${dev.appVersion}` : "version unknown"}
                              </div>
                              <div className="text-slate-500 text-[10px] font-mono">
                                ID: {dev.clientDeviceId}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-200">
                            {dev.userName || "Unknown Staff"}
                          </div>
                          <div className="text-slate-400 text-[11px]">{dev.userEmail}</div>
                          {dev.userRole && (
                            <Badge variant="neutral" className="text-[10px] mt-0.5">
                              {dev.userRole}
                            </Badge>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          {dev.status === "ACTIVE" ? (
                            <Badge variant="success" className="text-[10px] font-mono">
                              ACTIVE TRUST
                            </Badge>
                          ) : (
                            <div className="space-y-1">
                              <Badge variant="danger" className="text-[10px] font-mono">
                                REVOKED
                              </Badge>
                              {dev.revokedReason && (
                                <div className="text-rose-400 text-[10px] max-w-xs truncate" title={dev.revokedReason}>
                                  {dev.revokedReason}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="text-slate-300 text-[11px]">
                            Last Seen: {dev.lastSeenAt ? new Date(dev.lastSeenAt).toLocaleString() : "Never seen"}
                          </div>
                          <div className="text-slate-500 text-[10px]">
                            Enrolled: {new Date(dev.createdAt).toLocaleDateString()}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-slate-300 font-mono text-[11px]">
                            {dev.ipAddress || "[REDACTED]"}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            disabled
                            title="Remote device revocation mutations require dual-authorization (Phase 2.6 read-only foundation)"
                            className="px-2.5 py-1 rounded bg-slate-800 text-slate-500 border border-slate-700/50 cursor-not-allowed text-[11px] font-mono flex items-center space-x-1 ml-auto"
                          >
                            <Lock className="w-3 h-3 text-slate-500" />
                            <span>Revoke Locked</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
