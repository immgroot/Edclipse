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
  googleDriveId,
  userName,
  watermarkEnabled = true,
}: GoogleDrivePlayerProps) {
  // Use authoritative proxy redirect endpoint which validates entitlement and redirects to Google Drive preview
  const embedSrc = `/api/embed/${lectureId}?provider=google-drive`;

  return (
    <div className="relative w-full aspect-video bg-black overflow-hidden rounded-xl border border-zinc-800 select-none shadow-2xl">
      <iframe
        src={embedSrc}
        className="absolute inset-0 w-full h-full border-0 pointer-events-auto"
        allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen={true}
        title={lectureTitle}
        scrolling="no"
        loading="eager"
      />

      {/* Non-blocking anti-piracy watermark with strict pointer-events-none */}
      <VideoWatermark userName={userName} enabled={watermarkEnabled} />
    </div>
  );
}
