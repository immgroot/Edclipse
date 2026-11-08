import React, { Suspense } from "react";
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
    <div className="min-h-screen bg-stone-50 dark:bg-[#09090d] flex flex-col text-stone-900 dark:text-zinc-100 transition-colors">
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center min-h-screen">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
              <span className="text-xs text-stone-500 dark:text-zinc-400 font-mono">
                Loading player...
              </span>
            </div>
          </div>
        }
      >
        <LearnPlayerClient
          slug={slug}
          lectureId={lectureId}
          user={session}
          watermarkEnabled={watermarkEnabled}
        />
      </Suspense>
    </div>
  );
}
