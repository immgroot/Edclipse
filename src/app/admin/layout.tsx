import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { CommandPalette } from "@/components/admin/CommandPalette";
import { getEffectivePermissions } from "@/lib/permissions/service";
import { getAuthorizedWorkspaces, AdminWorkspace, checkDirectUrlAccess } from "@/lib/permissions/navigation";
import { AdminPermissionsProvider } from "@/components/admin/AdminPermissionsContext";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  let effectivePermissions: {
    userId: string;
    isSuperAdmin: boolean;
    isPlatformStaff: boolean;
    permissions: Record<string, boolean>;
    role: string | null;
    branch?: string | null;
    team?: string | null;
    details?: Record<string, any>;
    authorizedWorkspaces: AdminWorkspace[];
  } | null = null;

  if (session?.userId) {
    try {
      const ep = await getEffectivePermissions(session.userId);
      effectivePermissions = {
        userId: ep.userId,
        isSuperAdmin: ep.isSuperAdmin,
        isPlatformStaff: true,
        permissions: ep.permissions,
        role: ep.role,
        branch: ep.branchCode,
        team: null,
        details: ep.details,
        authorizedWorkspaces: getAuthorizedWorkspaces(ep),
      };

      // Server-Side Fail-Closed Direct-URL Navigation Guard
      const headersList = await headers();
      const currentPath = headersList.get("x-admin-pathname");
      if (currentPath && currentPath !== "/admin" && currentPath !== "/admin/") {
        const check = checkDirectUrlAccess(currentPath, ep);
        if (!check.authorized) {
          redirect("/admin");
        }
      }
    } catch (e: any) {
      if (e?.digest?.startsWith("NEXT_REDIRECT")) {
        throw e;
      }
      console.error("[AdminLayout] Failed to load effective permissions:", e);
    }
  }

  return (
    <AdminPermissionsProvider value={effectivePermissions}>
      <div className="h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#09090b] flex flex-col md:flex-row text-zinc-100 select-none md:select-auto">
        {/* Admin Command Palette (Ctrl+K / Cmd+K) */}
        <CommandPalette />

        {/* Admin Sidebar Navigation - Fixed 100dvh Viewport Shell (Bug #3 Fix) */}
        <AdminNav user={session} effectivePermissions={effectivePermissions} />

        {/* Main Admin Workspace - Full Available Width & Independent Viewport Scroll (Bug #3 & #4 Fix) */}
        <main className="flex-1 h-full md:h-[100dvh] overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 flex flex-col min-w-0 bg-[#09090b]">
          {children}
        </main>
      </div>
    </AdminPermissionsProvider>
  );
}
