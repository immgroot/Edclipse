"use client";

import React, { createContext, useContext, useMemo, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { PresentationPolicy } from "@/lib/permissions/capability-registry-4-0";
import {
  evaluateAllEffectiveCapabilities40,
  UserContext40,
  CapabilityExplanation,
} from "@/lib/permissions/effective-4-0";
import { LEGACY_PERMISSION_MAPPINGS_4_0 } from "@/lib/permissions/legacy-mapping-4-0";

export interface AdminPermissionsContextValue {
  userId: string;
  role: string | null;
  branch: string | null;
  isSuperAdmin: boolean;
  isOwner: boolean;
  permissions: Record<string, boolean>;
  capabilities: Record<string, boolean>;
  presentations: Record<string, PresentationPolicy>;
  explanations?: Record<string, CapabilityExplanation>;

  // 4.0 Capability Methods
  hasCapability: (capabilityId: string) => boolean;
  can: (capabilityOrPermissionId: string) => boolean;
  getPresentation: (capabilityId: string) => PresentationPolicy;
  explain: (capabilityId: string) => CapabilityExplanation | undefined;
  refreshPermissions: () => Promise<void>;

  // 3.4 Legacy Compatibility Methods
  hasPermission: (permissionId: string) => boolean;
  hasAnyPermission: (...permissionIds: string[]) => boolean;
  hasAllPermissions: (...permissionIds: string[]) => boolean;

  // Console Preview / Simulation Mode
  startPreview: (params: {
    role: string;
    name?: string | null;
    capabilities?: Record<string, boolean>;
    presentations?: Record<string, PresentationPolicy>;
  }) => void;
  endPreview: () => void;
  previewState: {
    isPreview: boolean;
    previewRole: string | null;
    previewStaffName: string | null;
    setPreview: (role: string | null, staffName?: string | null) => void;
    exitPreview: () => void;
  };
}

const AdminPermissionsContext = createContext<AdminPermissionsContextValue | null>(null);

export function AdminPermissionsProvider({
  value,
  children,
}: {
  value: {
    userId: string;
    role: string | null;
    branch?: string | null;
    isSuperAdmin: boolean;
    isOwner?: boolean;
    permissions?: Record<string, boolean>;
    capabilities?: Record<string, boolean>;
    presentations?: Record<string, PresentationPolicy>;
    explanations?: Record<string, CapabilityExplanation>;
  } | null;
  children: React.ReactNode;
}) {
  const [effectiveContext, setEffectiveContext] = useState(value);
  const [previewRole, setPreviewRole] = useState<string | null>(null);
  const [previewStaffName, setPreviewStaffName] = useState<string | null>(null);

  useEffect(() => {
    setEffectiveContext(value);
  }, [value]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const storedRole = sessionStorage.getItem("edclipse_preview_role");
      const storedName = sessionStorage.getItem("edclipse_preview_name");
      if (storedRole) {
        setPreviewRole(storedRole);
        setPreviewStaffName(storedName || null);
      }
    }
  }, []);

  const setPreview = (role: string | null, staffName?: string | null) => {
    if (typeof window !== "undefined") {
      if (role) {
        sessionStorage.setItem("edclipse_preview_role", role);
        if (staffName) sessionStorage.setItem("edclipse_preview_name", staffName);
        else sessionStorage.removeItem("edclipse_preview_name");
        setPreviewRole(role);
        setPreviewStaffName(staffName || null);
      } else {
        sessionStorage.removeItem("edclipse_preview_role");
        sessionStorage.removeItem("edclipse_preview_name");
        setPreviewRole(null);
        setPreviewStaffName(null);
      }
    }
  };

  const exitPreview = () => setPreview(null, null);

  const router = useRouter();
  const refreshPermissions = async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.ok) {
        const data = await res.json();
        if (data.effectivePermissions) {
          setEffectiveContext(data.effectivePermissions);
        }
      }
    } catch (e) {
      console.error("Failed to refresh live permissions:", e);
    }
    router.refresh();
  };

  // Centralized client-side simulation guard:
  // Intercepts window.fetch and HTML form submit events to guarantee
  // that Simulation Mode CANNOT trigger any real backend mutations
  // (via forms, buttons, keyboard shortcuts, modal handlers, etc.)
  // and passes simulation context on read requests for server-side data isolation.
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (previewRole) {
      const originalFetch = window.fetch;
      window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
        let method = "GET";
        if (init?.method) {
          method = init.method.toUpperCase();
        } else if (typeof input === "object" && "method" in input && (input as any).method) {
          method = String((input as any).method).toUpperCase();
        }

        const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
        if (isMutation) {
          console.warn(`[Preview Guard] Blocked ${method} mutation during simulation:`, input);
          alert(`Console Simulation Active: Mutation actions (${method}) are safely disabled in preview mode.`);
          return new Response(
            JSON.stringify({
              error: "Console Simulation Active: Mutation actions are disabled in preview mode.",
              isSimulationBlocked: true,
            }),
            {
              status: 403,
              headers: { "Content-Type": "application/json" },
            }
          );
        }

        // For GET requests: append preview headers so the backend evaluates data under simulated context
        const modifiedInit: RequestInit = { ...(init || {}) };
        const headersObj = new Headers(
          modifiedInit.headers ||
            (typeof input === "object" && "headers" in input ? (input as any).headers : undefined)
        );
        headersObj.set("x-edclipse-preview-role", previewRole);
        modifiedInit.headers = headersObj;

        return originalFetch.call(this, input, modifiedInit);
      };

      const handleSubmit = (e: SubmitEvent) => {
        e.preventDefault();
        e.stopPropagation();
        alert("Console Simulation Active: Form submissions are disabled in preview mode.");
      };
      window.addEventListener("submit", handleSubmit, true);

      return () => {
        window.fetch = originalFetch;
        window.removeEventListener("submit", handleSubmit, true);
      };
    }
  }, [previewRole]);

  const contextValue = useMemo<AdminPermissionsContextValue>(() => {
    let isOwner = Boolean(!previewRole && (effectiveContext?.isOwner || effectiveContext?.role === "FOUNDER" || effectiveContext?.isSuperAdmin));
    let isSuperAdmin = Boolean(!previewRole && effectiveContext?.isSuperAdmin);
    let perms = effectiveContext?.permissions || {};
    let caps = effectiveContext?.capabilities || {};
    let pres = effectiveContext?.presentations || {};
    let expls = effectiveContext?.explanations;

    // Authoritative simulated evaluation if in preview mode
    if (previewRole) {
      isOwner = previewRole === "FOUNDER";
      isSuperAdmin = false;
      const simulatedCtx: UserContext40 = {
        userId: effectiveContext?.userId || "simulated-user",
        name: previewStaffName || "Simulated Staff",
        email: previewStaffName ? `${previewStaffName.toLowerCase().replace(/\s+/g, ".")}@simulated.local` : "simulated@edclipse.local",
        role: previewRole,
        previewRole,
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        isTrueOwner: isOwner,
        overrides: {},
      };
      const simulatedEp = evaluateAllEffectiveCapabilities40(simulatedCtx, { includeExplanations: true });
      caps = simulatedEp.capabilities;
      pres = simulatedEp.presentations;
      expls = simulatedEp.explanations;
      perms = {};
    }

    const hasCapability = (id: string): boolean => {
      if (isOwner && !previewRole) return true;
      if (caps[id] !== undefined) return Boolean(caps[id]);
      // Fallback check in legacy permissions
      return Boolean(perms[id]);
    };

    const getPresentation = (id: string): PresentationPolicy => {
      if (isOwner && !previewRole) return "AVAILABLE";
      if (pres[id]) return pres[id];
      if (hasCapability(id)) return "AVAILABLE";
      return "LOCKED";
    };

    const explain = (id: string): CapabilityExplanation | undefined => {
      return expls?.[id];
    };

    const can = (id: string): boolean => {
      // 1. Direct 4.0 capability check
      if (caps[id] !== undefined) return Boolean(caps[id]);
      // 2. Direct 3.4 permission check
      if (perms[id] !== undefined) return Boolean(perms[id]);
      // 3. Translation from 3.4 legacy name to 4.0 capability
      const mapped = LEGACY_PERMISSION_MAPPINGS_4_0[id];
      if (mapped && mapped.targetCapabilities && mapped.targetCapabilities.length > 0) {
        return mapped.targetCapabilities.some((capId) => hasCapability(capId));
      }
      return false;
    };

    const hasPermission = (id: string): boolean => {
      return can(id);
    };

    const hasAnyPermission = (...ids: string[]): boolean => {
      if (isSuperAdmin) return true;
      return ids.some((id) => can(id));
    };

    const hasAllPermissions = (...ids: string[]): boolean => {
      if (isSuperAdmin) return true;
      return ids.every((id) => can(id));
    };

    const startPreview = (params: {
      role: string;
      name?: string | null;
      capabilities?: Record<string, boolean>;
      presentations?: Record<string, PresentationPolicy>;
    }) => {
      setPreview(params.role, params.name || null);
    };

    const endPreview = () => exitPreview();

    return {
      userId: effectiveContext?.userId || "",
      role: previewRole || effectiveContext?.role || null,
      branch: effectiveContext?.branch || null,
      isSuperAdmin,
      isOwner,
      permissions: perms,
      capabilities: caps,
      presentations: pres,
      explanations: expls,
      hasCapability,
      can,
      getPresentation,
      explain,
      refreshPermissions,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      startPreview,
      endPreview,
      previewState: {
        isPreview: Boolean(previewRole),
        previewRole,
        previewStaffName,
        setPreview,
        exitPreview,
      },
    };
  }, [effectiveContext, previewRole, previewStaffName, router]);

  return (
    <AdminPermissionsContext.Provider value={contextValue}>
      {children}
    </AdminPermissionsContext.Provider>
  );
}

export function useAdminPermissions(): AdminPermissionsContextValue {
  const ctx = useContext(AdminPermissionsContext);
  if (!ctx) {
    // Fail closed if used outside of AdminPermissionsProvider
    return {
      userId: "",
      role: null,
      branch: null,
      isSuperAdmin: false,
      isOwner: false,
      permissions: {},
      capabilities: {},
      presentations: {},
      hasCapability: () => false,
      can: () => false,
      getPresentation: () => "LOCKED",
      explain: () => undefined,
      refreshPermissions: async () => {},
      hasPermission: () => false,
      hasAnyPermission: () => false,
      hasAllPermissions: () => false,
      startPreview: () => {},
      endPreview: () => {},
      previewState: {
        isPreview: false,
        previewRole: null,
        previewStaffName: null,
        setPreview: () => {},
        exitPreview: () => {},
      },
    };
  }
  return ctx;
}
