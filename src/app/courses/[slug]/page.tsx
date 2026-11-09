import React from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CourseOverviewClient } from "./CourseOverviewClient";
import { isPlatformStaffRole } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const session = await getSession();
  const { slug } = await params;

  if (!session) {
    redirect(`/login?from=/courses/${encodeURIComponent(slug)}`);
  }

  if (!isPlatformStaffRole(session.role) && session.status !== "ACTIVE") {
    redirect("/account-status");
  }

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
      <Navbar user={session} />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <CourseOverviewClient slug={slug} user={session} />
      </main>
      <Footer />
    </div>
  );
}
