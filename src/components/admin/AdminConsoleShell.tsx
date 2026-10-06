"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useAdminPermissions } from "./AdminPermissionsContext";
import { SimulationBanner, LockedPageShell } from "./LockedControl";
import { ADMIN_NAV_REGISTRY } from "@/lib/permissions/navigation";

/**
 * Pinned top-level simulation banner.
 * Placed outside of flex-row container to prevent flexbox blowout.
 * Renders ONLY when previewState.isPreview is true.
 */
export function AdminSimulationTopBanner() {
  const { previewState } = useAdminPermissions();
  if (!previewState.isPreview) return null;

  return (
    <SimulationBanner
      targetRole={previewState.previewRole}
      targetStaffName={previewState.previewStaffName}
      onExit={previewState.exitPreview}
    />
  );
}

/**
 * Route Guard that handles both server-side locked routes and client-side simulation locks.
 * Allows simulated staff to view permitted pages while cleanly locking restricted pages.
 */
export function AdminPreviewRouteGuard({
  children,
  serverLockedItem,
}: {
  children: React.ReactNode;
  serverLockedItem?: {
    label: string;
    section: string;
    requiredCapability?: string;
  } | null;
}) {
  const pathname = usePathname();
  const { hasCapability, previewState } = useAdminPermissions();

  if (serverLockedItem) {
    return (
      <LockedPageShell
        title={serverLockedItem.label}
        section={serverLockedItem.section}
        requiredCapability={serverLockedItem.requiredCapability}
      />
    );
  }

  // If in client simulation/preview mode, enforce the preview role's capabilities on the current route!
  if (previewState.isPreview && pathname && pathname !== "/admin" && pathname !== "/admin/") {
    const matched = ADMIN_NAV_REGISTRY.find(
      (item) => pathname === item.href || (pathname.startsWith(item.href) && item.href !== "/admin")
    );

    if (matched && matched.requiredCapability) {
      const allowed = hasCapability(matched.requiredCapability);
      if (!allowed) {
        return (
          <LockedPageShell
            title={matched.label}
            section={matched.section}
            requiredCapability={matched.requiredCapability}
            description={`This page is locked for the simulated ${previewState.previewStaffName || previewState.previewRole} role.`}
          />
        );
      }
    }
  }

  return <>{children}</>;
}
