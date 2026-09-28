import { VideoProvider } from "./types";

export interface ResolvedVideoSource {
  provider: VideoProvider;
  isEmbed: boolean;
  streamUrl?: string;
  embedUrl?: string;
  fileId?: string;
  isValid: boolean;
  errorMessage?: string;
  posterUrl?: string;
}

/**
 * Extracts a Google Drive File ID from various link formats:
 * - https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view?usp=sharing
 * - https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/preview
 * - https://drive.google.com/open?id=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs
 * - https://drive.google.com/uc?id=1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs
 * - Plain ID: 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs
 */
export function extractGoogleDriveId(urlOrId: string): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();

  // If already a 25-50 char alphanumeric ID with hyphens/underscores
  if (/^[a-zA-Z0-9_-]{25,55}$/.test(trimmed)) {
    return trimmed;
  }

  // /file/d/{id} pattern
  const fileDMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileDMatch && fileDMatch[1]) {
    return fileDMatch[1];
  }

  // ?id={id} or &id={id} pattern
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch && idParamMatch[1]) {
    return idParamMatch[1];
  }

  return null;
}

/**
 * Extracts YouTube video ID
 */
export function extractYouTubeId(url: string): string | null {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.trim().match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
}

/**
 * Extracts Vimeo video ID
 */
export function extractVimeoId(url: string): string | null {
  if (!url) return null;
  const regExp = /(?:vimeo)\.com.*(?:videos|video|channels|)\/([\d]+)/i;
  const match = url.trim().match(regExp);
  return match && match[1] ? match[1] : null;
}

/**
 * Extracts a Bunny Stream Video ID (GUID) and optional Library ID from:
 * - Direct GUID: 9f8e7d6c-5b4a-3210-fedc-ba9876543210
 * - Embed URL: https://player.mediadelivery.net/embed/{libraryId}/{videoId}
 * - Direct Play URL: https://{cdnHostname}/{videoId}/playlist.m3u8
 */
export function extractBunnyVideoId(urlOrId: string): { libraryId?: string; videoId: string } | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();

  // Check embed or play pattern: /(embed|play)/{libraryId}/{videoId}
  const match = trimmed.match(/\/(?:embed|play)\/(\d+)\/([a-f0-9-]+)/i);
  if (match && match[1] && match[2]) {
    return { libraryId: match[1], videoId: match[2] };
  }

  // Standard UUID/GUID pattern
  const guidMatch = trimmed.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i);
  if (guidMatch && guidMatch[0]) {
    return { videoId: guidMatch[0] };
  }

  return null;
}

/**
 * Resolves any configured video source into player-ready URLs and flags
 */
export function resolveVideoSource(
  provider: VideoProvider,
  videoUrl: string,
  thumbnailUrl?: string | null
): ResolvedVideoSource {
  if (!videoUrl || !videoUrl.trim()) {
    return {
      provider,
      isEmbed: false,
      isValid: false,
      errorMessage: "No video URL provided for this lecture.",
      posterUrl: thumbnailUrl || undefined,
    };
  }

  const url = videoUrl.trim();

  switch (provider) {
    case "google-drive": {
      if (url.startsWith("/api/embed")) {
        return {
          provider,
          isEmbed: true,
          embedUrl: url,
          streamUrl: url.replace("/api/embed/", "/api/video/"),
          isValid: true,
          posterUrl: thumbnailUrl || undefined,
        };
      }
      if (url.startsWith("/api/video")) {
        return {
          provider,
          isEmbed: false,
          embedUrl: url.replace("/api/video/", "/api/embed/"),
          streamUrl: url,
          isValid: true,
          posterUrl: thumbnailUrl || undefined,
        };
      }

      const fileId = extractGoogleDriveId(url);
      if (!fileId) {
        return {
          provider,
          isEmbed: true,
          isValid: false,
          errorMessage: "Invalid Google Drive link or ID format. Please verify the URL.",
          posterUrl: thumbnailUrl || undefined,
        };
      }
      return {
        provider,
        isEmbed: true,
        fileId,
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        streamUrl: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
        isValid: true,
        posterUrl: thumbnailUrl || undefined,
      };
    }

    case "youtube": {
      const ytId = extractYouTubeId(url);
      if (!ytId) {
        return {
          provider,
          isEmbed: true,
          isValid: false,
          errorMessage: "Invalid YouTube URL format.",
          posterUrl: thumbnailUrl || undefined,
        };
      }
      return {
        provider,
        isEmbed: true,
        embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`,
        isValid: true,
        posterUrl: thumbnailUrl || undefined,
      };
    }

    case "vimeo": {
      const vimeoId = extractVimeoId(url);
      if (!vimeoId) {
        return {
          provider,
          isEmbed: true,
          isValid: false,
          errorMessage: "Invalid Vimeo URL format.",
          posterUrl: thumbnailUrl || undefined,
        };
      }
      return {
        provider,
        isEmbed: true,
        embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
        isValid: true,
        posterUrl: thumbnailUrl || undefined,
      };
    }

    case "bunny": {
      if (url.includes("mediadelivery.net/embed/")) {
        const normalized = url.replace("iframe.mediadelivery.net", "player.mediadelivery.net");
        return {
          provider,
          isEmbed: true,
          embedUrl: normalized,
          isValid: true,
          posterUrl: thumbnailUrl || undefined,
        };
      }

      const extracted = extractBunnyVideoId(url);
      if (extracted) {
        const libId =
          extracted.libraryId ||
          process.env.BUNNY_STREAM_LIBRARY_ID ||
          process.env.NEXT_PUBLIC_BUNNY_STREAM_LIBRARY_ID ||
          "763761";
        const cdnHost = process.env.BUNNY_STREAM_CDN_HOSTNAME || "vz-default.b-cdn.net";
        const embedUrl = libId
          ? `https://player.mediadelivery.net/embed/${libId}/${extracted.videoId}?autoplay=false&preload=true&responsive=true`
          : undefined;
        const streamUrl = `https://${cdnHost}/${extracted.videoId}/playlist.m3u8`;

        return {
          provider,
          isEmbed: Boolean(embedUrl),
          embedUrl: embedUrl || url,
          streamUrl,
          fileId: extracted.videoId,
          isValid: true,
          posterUrl: thumbnailUrl || undefined,
        };
      }

      if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/")) {
        return {
          provider,
          isEmbed: false,
          streamUrl: url,
          isValid: true,
          posterUrl: thumbnailUrl || undefined,
        };
      }

      return {
        provider,
        isEmbed: false,
        isValid: false,
        errorMessage: "Invalid Bunny Stream video ID or URL format.",
        posterUrl: thumbnailUrl || undefined,
      };
    }

    case "r2":
    case "direct":
    default: {
      // Direct stream or CDN URL (MP4, WebM, HLS m3u8, /api/video/...)
      const isHttp = url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/");
      if (!isHttp) {
        return {
          provider,
          isEmbed: false,
          isValid: false,
          errorMessage: "Video URL must start with http://, https://, or /api/",
          posterUrl: thumbnailUrl || undefined,
        };
      }
      return {
        provider,
        isEmbed: false,
        streamUrl: url,
        isValid: true,
        posterUrl: thumbnailUrl || undefined,
      };
    }
  }
}
