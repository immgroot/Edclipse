"use client";

import React from "react";
import { VideoWatermark } from "@/components/player/VideoWatermark";

interface GoogleDrivePlayerProps {
  lectureId: string;
  lectureTitle: string;
  googleDriveId?: string | null;
  userName?: string | null;
  watermarkEnabled?: boolean;
}

/**
 * Hard-reset baseline Google Drive player.
 *
 * Rules:
 * 1. Single geometry owner: relative w-full aspect-video bg-black overflow-hidden rounded-xl border border-zinc-800.
 * 2. Absolute fill iframe: absolute inset-0 w-full h-full border-0 pointer-events-auto.
 * 3. NO nested aspect-ratio or h-full fighting wrappers.
 * 4. NO PopOutBlocker overlay or touch interceptors.
 * 5. NO FullscreenIsland — Google Drive native controls own fullscreen.
 * 6. Minimal permissions: allow="autoplay; encrypted-media; fullscreen" only.
 * 7. Non-blocking watermark: pointer-events-none only.
 */
export function GoogleDrivePlayer({
  lectureId,
  lectureTitle,
}: GoogleDrivePlayerProps) {
  return (
    <div className="relative w-full aspect-video bg-zinc-950 flex flex-col items-center justify-center p-6 text-center rounded-xl border border-zinc-800 text-zinc-400">
      <h4 className="text-sm font-semibold text-zinc-200 mb-1">Google Drive Video Playback Retired</h4>
      <p className="text-xs text-zinc-400 max-w-md">
        Course video streaming from Google Drive has been retired. Bunny Stream is the exclusive video delivery network for Edclipse.
      </p>
      <span className="text-[10px] text-zinc-600 font-mono mt-3">ID: {lectureId} • {lectureTitle}</span>
    </div>
  );
}
