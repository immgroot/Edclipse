"use client";

import React, { createContext, useContext, useMemo } from "react";

export interface AdminPermissionsContextValue {
  userId: string;
  role: string | null;
  isSuperAdmin: boolean;
  permissions: Record<string, boolean>;
  hasPermission: (permissionId: string) => boolean;
  can: (permissionId: string) => boolean;
  hasAnyPermission: (...permissionIds: string[]) => boolean;
  hasAllPermissions: (...permissionIds: string[]) => boolean;
}

const AdminPermissionsContext = createContext<AdminPermissionsContextValue | null>(null);

export function AdminPermissionsProvider({
  value,
  children,
}: {
  value: {
    userId: string;
    role: string | null;
    isSuperAdmin: boolean;
    permissions: Record<string, boolean>;
  } | null;
  children: React.ReactNode;
}) {
  const contextValue = useMemo<AdminPermissionsContextValue>(() => {
    const isSuperAdmin = Boolean(value?.isSuperAdmin);
    const perms = value?.permissions || {};

    const hasPermission = (id: string): boolean => {
      if (isSuperAdmin) return true;
      return Boolean(perms[id]);
    };

    const hasAnyPermission = (...ids: string[]): boolean => {
      if (isSuperAdmin) return true;
      return ids.some((id) => Boolean(perms[id]));
    };

    const hasAllPermissions = (...ids: string[]): boolean => {
      if (isSuperAdmin) return true;
      return ids.every((id) => Boolean(perms[id]));
    };

    return {
      userId: value?.userId || "",
      role: value?.role || null,
      isSuperAdmin,
      permissions: perms,
      hasPermission,
      can: hasPermission,
      hasAnyPermission,
      hasAllPermissions,
    };
  }, [value]);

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
      isSuperAdmin: false,
      permissions: {},
      hasPermission: () => false,
      can: () => false,
      hasAnyPermission: () => false,
      hasAllPermissions: () => false,
    };
  }
  return ctx;
}
