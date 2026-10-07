"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useAdminPermissions } from "./AdminPermissionsContext";
import { SimulationBanner, LockedPageShell } from "./LockedControl";
import { ADMIN_NAV_REGISTRY, matchAdminNavRoute } from "@/lib/permissions/navigation";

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
 * Authoritative Route Guard for ALL sessions (Real Staff Sessions and Console Preview).
 * Ensures that if a user lacks the ENTRY capability for any route (including /admin),
 * the protected child components DO NOT mount, preventing unauthorized data fetching.
 */
export function AdminRouteGuard({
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

  // Canonical Route Enforcement across ALL sessions (real and preview)
  if (pathname) {
    const matched = matchAdminNavRoute(pathname);

    if (matched && matched.requiredCapability) {
      const allowed = hasCapability(matched.requiredCapability);
      if (!allowed) {
        return (
          <LockedPageShell
            title={matched.label}
            section={matched.section}
            requiredCapability={matched.requiredCapability}
            description={
              previewState.isPreview
                ? `This page is locked for the simulated ${previewState.previewStaffName || previewState.previewRole} role.`
                : `You do not have permission to access ${matched.label}. Required capability: ${matched.requiredCapability}.`
            }
          />
        );
      }
    }
  }

  return <>{children}</>;
}

export function AdminPreviewRouteGuard(props: {
  children: React.ReactNode;
  serverLockedItem?: {
    label: string;
    section: string;
    requiredCapability?: string;
  } | null;
}) {
  return <AdminRouteGuard {...props} />;
}
