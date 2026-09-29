import React from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { StudentDashboardClient } from "@/app/StudentDashboardClient";

export const dynamic = "force-dynamic";

export default async function MyLearningPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login?redirect=/my-learning");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar user={session} />
      <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
            <span>Student Portal</span>
            <span>/</span>
            <span className="text-zinc-400">Personal Workspace</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mt-1">
            My Learning Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Pick up where you left off, review enrolled courses, and track curriculum completion.
          </p>
        </div>
        <StudentDashboardClient user={session} />
      </main>
      <Footer />
    </div>
  );
}
