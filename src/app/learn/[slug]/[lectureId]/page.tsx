import React from "react";
import { getSession } from "@/lib/auth";
import { LearnPlayerClient } from "./LearnPlayerClient";

export const dynamic = "force-dynamic";

export default async function LearnLecturePage({
  params,
}: {
  params: Promise<{ slug: string; lectureId: string }>;
}) {
  const session = await getSession();
  const { slug, lectureId } = await params;

  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col text-zinc-100">
      <LearnPlayerClient slug={slug} lectureId={lectureId} user={session} />
    </div>
  );
}
