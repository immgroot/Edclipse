import React from "react";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { LearnPlayerClient } from "./LearnPlayerClient";

export const dynamic = "force-dynamic";

export default async function LearnLecturePage({
  params,
}: {
  params: Promise<{ slug: string; lectureId: string }>;
}) {
  const session = await getSession();
  const { slug, lectureId } = await params;

  const siteSetting = await prisma.siteSetting.findUnique({
    where: { id: "default" },
    select: { videoWatermarkEnabled: true },
  });

  const watermarkEnabled = siteSetting?.videoWatermarkEnabled ?? true;

  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col text-zinc-100">
      <LearnPlayerClient
        slug={slug}
        lectureId={lectureId}
        user={session}
        watermarkEnabled={watermarkEnabled}
      />
    </div>
  );
}
