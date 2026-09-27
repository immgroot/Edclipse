import React from "react";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { StudentDashboardClient } from "./StudentDashboardClient";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const session = await getSession();

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar user={session} />
      <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
        <StudentDashboardClient user={session} />
      </main>
      <Footer />
    </div>
  );
}
