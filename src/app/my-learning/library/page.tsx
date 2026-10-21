import React from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PersonalLibraryClient } from "@/components/learning/PersonalLibraryClient";

export const dynamic = "force-dynamic";

export default async function PersonalLibraryPage() {
  const session = await getSession();

  if (!session) {
    redirect("/login?redirect=/my-learning/library");
  }

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 transition-colors">
      <Navbar user={session} />
      <main className="flex-1 max-w-[1536px] w-full mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-600 dark:text-violet-400">
            <span>Student Portal</span>
            <span className="text-stone-300 dark:text-zinc-600">/</span>
            <Link href="/my-learning" className="hover:underline">
              My Learning
            </Link>
            <span className="text-stone-300 dark:text-zinc-600">/</span>
            <span className="text-stone-500 dark:text-zinc-400">Personal Library</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 dark:text-zinc-100 mt-1">
            Personal Course Library
          </h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-zinc-400 mt-1">
            Browse and manage all curriculum you are actively enrolled in, with advanced sorting and status filtering.
          </p>
        </div>

        <PersonalLibraryClient user={session} />
      </main>
      <Footer />
    </div>
  );
}
