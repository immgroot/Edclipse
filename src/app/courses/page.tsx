import React from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CourseCatalogClient } from "@/components/courses/CourseCatalogClient";
import { getUserCourseEntitlements } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CourseCatalogPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login?from=/courses");
  }

  if (!isPlatformStaffRole(session.role) && session.status !== "ACTIVE") {
    redirect("/account-status");
  }

  let initialCourses: any[] = [];

  if (session?.userId) {
    try {
      initialCourses = await getUserCourseEntitlements(session.userId);
    } catch {
      initialCourses = [];
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar user={session} />
      <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
            <span>Edclipse</span>
            <span>/</span>
            <span className="text-zinc-400">Curriculum Catalog</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 mt-1">
            Course Catalog &amp; Academy
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Browse our curated curriculum of hands-on technical tracks, red teaming labs, and production engineering.
          </p>
        </div>
        <CourseCatalogClient user={session} initialCourses={initialCourses} />
      </main>
      <Footer />
    </div>
  );
}
