import React from "react";
import { getSession } from "@/lib/auth";
import { AdminNav } from "@/components/admin/AdminNav";
import { CommandPalette } from "@/components/admin/CommandPalette";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  return (
    <div className="h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#09090b] flex flex-col md:flex-row text-zinc-100 select-none md:select-auto">
      {/* Admin Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPalette />

      {/* Admin Sidebar Navigation - Fixed 100dvh Viewport Shell (Bug #3 Fix) */}
      <AdminNav user={session} />

      {/* Main Admin Workspace - Full Available Width & Independent Viewport Scroll (Bug #3 & #4 Fix) */}
      <main className="flex-1 h-full md:h-[100dvh] overflow-y-auto overflow-x-hidden p-3 sm:p-5 lg:p-6 flex flex-col min-w-0 bg-[#09090b]">
        {children}
      </main>
    </div>
  );
}
