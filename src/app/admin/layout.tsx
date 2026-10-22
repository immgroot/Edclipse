import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { CommandPalette } from "@/components/admin/CommandPalette";
import { getEffectivePermissions } from "@/lib/permissions/service";
import {
  AdminWorkspace,
  checkDirectUrlAccess40,
  getAuthorizedWorkspaces40,
} from "@/lib/permissions/navigation";
import { AdminPermissionsProvider } from "@/components/admin/AdminPermissionsContext";
import { loadUserContext40 } from "@/lib/permissions/service-4-0";
import { evaluateAllEffectiveCapabilities40 } from "@/lib/permissions/effective-4-0";
import { AdminSimulationTopBanner, AdminPreviewRouteGuard } from "@/components/admin/AdminConsoleShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  let effectiveContext: {
    userId: string;
    role: string | null;
    branch: string | null;
    isSuperAdmin: boolean;
    isOwner: boolean;
    isPlatformStaff: boolean;
    permissions: Record<string, boolean>;
    capabilities: Record<string, boolean>;
    presentations: Record<string, any>;
    explanations?: Record<string, any>;
    authorizedWorkspaces: AdminWorkspace[];
  } | null = null;

  let directUrlLockedItem: {
    label: string;
    section: string;
    requiredCapability?: string;
  } | null = null;

  if (session?.userId) {
    try {
      // 1. Authoritative 4.0 Effective Capabilities Resolution
      const userCtx40 = await loadUserContext40(session.userId);
      if (userCtx40) {
        const ep40 = evaluateAllEffectiveCapabilities40(userCtx40, { includeExplanations: true });

        // 2. 3.4 Backward Compatibility Resolution
        const ep34 = await getEffectivePermissions(session.userId);

        const authorizedWorkspaces = getAuthorizedWorkspaces40({
          isOwner: ep40.isOwner,
          capabilities: ep40.capabilities,
        });

      effectiveContext = {
        userId: ep40.userId,
        role: ep40.role,
        branch: ep40.branchCode,
        isSuperAdmin: ep40.isOwner || session.role === "SUPER_ADMIN" || session.role === "FOUNDER",
        isOwner: ep40.isOwner,
        isPlatformStaff: true,
        permissions: ep34.permissions || {},
        capabilities: ep40.capabilities,
        presentations: ep40.presentations,
        explanations: ep40.explanations,
        authorizedWorkspaces,
      };

      // 3. Server-Side Direct-URL Access Check
      const headersList = await headers();
      const currentPath = headersList.get("x-admin-pathname");

      if (currentPath) {
        const check = checkDirectUrlAccess40(currentPath, {
          isOwner: ep40.isOwner,
          capabilities: ep40.capabilities,
        });

        if (!check.authorized) {
          if (check.status === "HIDDEN" && currentPath !== "/admin" && currentPath !== "/admin/") {
            // Concealment policy: Redirect completely to dashboard
            redirect("/admin");
          } else if (check.matchedItem) {
            // Visible-but-locked policy (or locked /admin): Render locked page shell
            // Protected page children are NOT rendered, preventing unauthorized data fetching
            directUrlLockedItem = {
              label: check.matchedItem.label,
              section: check.matchedItem.section,
              requiredCapability: check.matchedItem.requiredCapability,
            };
          }
        }
      }
      }
    } catch (e: any) {
      if (e?.digest?.startsWith("NEXT_REDIRECT")) {
        throw e;
      }
      console.error("[AdminLayout] Failed to load effective capabilities:", e);
    }
  }

  return (
    <AdminPermissionsProvider value={effectiveContext}>
      <div className="h-[100dvh] max-h-[100dvh] overflow-hidden dark:bg-[#09090d] bg-[#f9f8f6] flex flex-col text-stone-900 dark:text-stone-100 select-none md:select-auto">
        {/* Pinned Top Simulation Banner (renders only when previewing) */}
        <AdminSimulationTopBanner />

        {/* Horizontal Container: Sidebar + Workspace */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          {/* Admin Command Palette (Ctrl+K / Cmd+K) */}
          <CommandPalette />

          {/* Admin Sidebar Navigation */}
          <AdminNav user={session} effectivePermissions={effectiveContext as any} />

          {/* Main Admin Workspace */}
          <main className="flex-1 h-full overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 flex flex-col min-w-0 dark:bg-[#09090d] bg-[#f9f8f6]">
            <AdminPreviewRouteGuard serverLockedItem={directUrlLockedItem}>
              {children}
            </AdminPreviewRouteGuard>
          </main>
        </div>
      </div>
    </AdminPermissionsProvider>
  );
}
