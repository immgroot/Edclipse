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
    <div className="min-h-screen bg-[#09090b] flex flex-col md:flex-row text-zinc-100">
      {/* Admin Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPalette />

      {/* Admin Sidebar Navigation */}
      <AdminNav user={session} />

      {/* Main Admin Content Area */}
      <main className="flex-1 overflow-y-auto max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
}
