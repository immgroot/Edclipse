"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  CheckCircle2,
  AlertCircle,
  Settings,
  Sparkles,
  Subtitles,
  Check,
  ChevronRight,
  ShieldCheck,
  Film,
  Zap,
} from "lucide-react";
import { VideoProvider, LectureProgress, AttachmentData } from "@/lib/types";
import { resolveVideoSource } from "@/lib/video-providers";
import { formatTime } from "@/lib/utils";
import { VideoWatermark } from "@/components/player/VideoWatermark";

export type PlayerEngineType = "bunny-embed" | "custom-html5";

export const TRUSTED_BUNNY_PLAYER_ORIGINS: ReadonlySet<string> = new Set([
  "https://iframe.mediadelivery.net",
  "https://player.mediadelivery.net",
]);

interface VideoPlayerProps {
  provider: VideoProvider;
  videoUrl: string;
  embedUrl?: string;
  videoMetadata?: string | null;
  thumbnailUrl?: string | null;
  lectureId: string;
  lectureTitle: string;
  initialProgress?: LectureProgress | null;
  duration?: number;
  autoplayNext?: boolean;
  onNextLecture?: () => void;
  onProgressUpdate?: (pos: number, dur: number, completed: boolean) => void;
  attachments?: AttachmentData[];
  resources?: Array<{
    id: string;
    title: string;
    fileName?: string | null;
    mimeType?: string | null;
    fileUrl?: string | null;
    type?: string | null;
    role?: string | null;
  }>;
  userEmail?: string | null;
  userName?: string | null;
  userId?: string | null;
  watermarkEnabled?: boolean;
  preferredEngine?: PlayerEngineType;
  onEngineChange?: (engine: PlayerEngineType) => void;
  initialSeekTime?: number | null;
}

export function VideoPlayer({
  provider,
  videoUrl,
  embedUrl,
  videoMetadata,
  thumbnailUrl,
  lectureId,
  lectureTitle,
  initialProgress,
  duration = 0,
  autoplayNext = true,
  onNextLecture,
  onProgressUpdate,
  attachments = [],
  resources = [],
  userEmail,
  userName,
  userId,
  watermarkEnabled = true,
  preferredEngine,
  onEngineChange,
  initialSeekTime,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Engine mode:
  // - "bunny-embed": Bunny Stream iframe player (Exclusive standard provider)
  // - "custom-html5": Fallback direct stream player
  const isBunnyLecture = provider === "bunny";

  const getInitialEngine = (): PlayerEngineType => {
    if (preferredEngine) return preferredEngine;
    if (typeof window !== "undefined") {
      const savedEngine = localStorage.getItem("edclipse_preferred_player") || localStorage.getItem("vault_preferred_engine");
      if (savedEngine === "custom-html5") return "custom-html5";
      if (savedEngine === "bunny-embed") return "bunny-embed";
    }
    if (isBunnyLecture) return "bunny-embed";
    return "bunny-embed";
  };

  const [playerEngine, setPlayerEngine] = useState<PlayerEngineType>(getInitialEngine);

  useEffect(() => {
    if (preferredEngine && preferredEngine !== playerEngine) {
      setPlayerEngine(preferredEngine);
    }
  }, [preferredEngine]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(duration || 0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

  // Top-Center Fullscreen Island auto-hide state
  const [showFullscreenIsland, setShowFullscreenIsland] = useState(false);
  const [isIslandHovered, setIsIslandHovered] = useState(false);
  const islandTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const resetIslandTimer = useCallback(() => {
    setShowFullscreenIsland(true);
    if (islandTimeoutRef.current) {
      clearTimeout(islandTimeoutRef.current);
    }
    if (isPlaying && !isIslandHovered) {
      islandTimeoutRef.current = setTimeout(() => {
        setShowFullscreenIsland(false);
      }, 2500);
    }
  }, [isPlaying, isIslandHovered]);

  useEffect(() => {
    if (!isPlaying) {
      setShowFullscreenIsland(true);
      if (islandTimeoutRef.current) clearTimeout(islandTimeoutRef.current);
    } else {
      resetIslandTimer();
    }
  }, [isPlaying, resetIslandTimer]);

  // Multi-quality parsing from metadata
  const qualityOptions = useMemo(() => {
    if (!videoMetadata) return null;
    try {
      const parsed = JSON.parse(videoMetadata);
      if (parsed.qualities && typeof parsed.qualities === "object") {
        return parsed.qualities as Record<string, string>;
      }
    } catch {
      // Ignore JSON error
    }
    return null;
  }, [videoMetadata]);

  const [selectedQuality, setSelectedQuality] = useState<string>("auto");
  const [activeStreamUrl, setActiveStreamUrl] = useState<string>(() => {
    return videoUrl.startsWith("/") ? videoUrl : `/api/video/${lectureId}`;
  });

  // Subtitles / Captions (from legacy attachments and modern Workspace resources)
  const subtitleTracks = useMemo(() => {
    const list: Array<{ id: string; title: string; url: string; srcLang: string }> = [];

    // 1. Modern Workspace resources
    if (resources && resources.length > 0) {
      resources.forEach((r) => {
        const title = (r.title || "").toLowerCase();
        const fn = (r.fileName || "").toLowerCase();
        const mime = (r.mimeType || "").toLowerCase();
        if (
          fn.endsWith(".vtt") ||
          fn.endsWith(".srt") ||
          title.endsWith(".vtt") ||
          title.endsWith(".srt") ||
          mime.includes("vtt") ||
          mime.includes("subrip") ||
          r.role === "NOTE"
        ) {
          list.push({
            id: r.id,
            title: r.title || r.fileName || "Subtitles",
            url: r.fileUrl || `/api/resources/${r.id}/download`,
            srcLang: "en",
          });
        }
      });
    }

    // 2. Legacy attachments
    attachments.forEach((att) => {
      const ft = (att.fileType || "").toLowerCase();
      const title = att.title.toLowerCase();
      if (
        ft === "vtt" ||
        ft === "srt" ||
        title.endsWith(".vtt") ||
        title.endsWith(".srt") ||
        title.includes("caption") ||
        title.includes("subtitle")
      ) {
        list.push({
          id: att.id,
          title: att.title || "Captions",
          url: `/api/attachments/${att.id}?vtt=true`,
          srcLang: "en",
        });
      }
    });

    return list;
  }, [attachments, resources]);

  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [activeSubtitleIndex, setActiveSubtitleIndex] = useState<number>(0);

  // Load saved subtitle preference
  useEffect(() => {
    if (typeof window !== "undefined") {
      const pref = localStorage.getItem("vault_subtitles_pref");
      if (pref === "on" && subtitleTracks.length > 0) {
        setSubtitlesEnabled(true);
      }
    }
  }, [subtitleTracks.length]);

  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"main" | "speed" | "quality" | "subtitles" | "engine">("main");
  const [showControls, setShowControls] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPosition, setScrubPosition] = useState(0);

  // Resume overlay state
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [savedPosition, setSavedPosition] = useState(0);

  // Completion state - ONE WAY: once completed, remains completed!
  const [isCompleted, setIsCompleted] = useState(
    initialProgress ? initialProgress.completed : false
  );
  const [hasTriggeredCompletion, setHasTriggeredCompletion] = useState(false);

  const resolved = resolveVideoSource(provider, videoUrl, thumbnailUrl);

  // Sync initial completion
  useEffect(() => {
    if (initialProgress?.completed) {
      setIsCompleted(true);
      setHasTriggeredCompletion(true);
    }
  }, [initialProgress]);

  // Check if we should offer resume
  useEffect(() => {
    if (initialSeekTime !== null && initialSeekTime !== undefined && initialSeekTime >= 0) {
      setShowResumePrompt(false);
      return;
    }
    if (initialProgress && initialProgress.currentPosition > 10) {
      const isNearEnd =
        initialProgress.duration > 0 &&
        initialProgress.currentPosition >= initialProgress.duration - 15;
      if (!isNearEnd) {
        setSavedPosition(initialProgress.currentPosition);
        if (playerEngine === "custom-html5") {
          setShowResumePrompt(true);
        }
      }
    }
  }, [initialProgress, lectureId, playerEngine, initialSeekTime]);

  // Toggle player engine preference
  const handleSwitchEngine = (newEngine: PlayerEngineType) => {
    setPlayerEngine(newEngine);
    setShowSettingsMenu(false);
    if (typeof window !== "undefined") {
      localStorage.setItem("edclipse_preferred_player", newEngine);
      localStorage.setItem("vault_preferred_engine", newEngine);
    }
    if (onEngineChange) {
      onEngineChange(newEngine);
    }
  };

  // Periodic server progress save
  const lastSavedRef = useRef<number>(0);
  const saveProgress = useCallback(
    async (pos: number, dur: number, markCompleted = false) => {
      if (!lectureId || pos < 1) return;
      const now = Date.now();
      if (!markCompleted && now - lastSavedRef.current < 4000) return;
      lastSavedRef.current = now;

      try {
        const finalCompleted = markCompleted || isCompleted;
        await fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lectureId,
            currentPosition: Math.floor(pos),
            duration: Math.floor(dur || videoDuration),
            completed: finalCompleted,
          }),
        });

        if (onProgressUpdate) {
          onProgressUpdate(pos, dur || videoDuration, finalCompleted);
        }
      } catch (err) {
        console.error("Progress save failed:", err);
      }
    },
    [lectureId, videoDuration, isCompleted, onProgressUpdate]
  );

  // Memoize canonical embed URL for Bunny Stream player
  const canonicalBunnyEmbedUrl = useMemo(() => {
    return embedUrl || resolved.embedUrl || `/api/embed/${lectureId}?provider=bunny`;
  }, [embedUrl, resolved.embedUrl, lectureId]);

  // Player.js postMessage integration for Bunny Stream embedded player
  useEffect(() => {
    if (playerEngine !== "bunny-embed" && provider !== "bunny") return;

    const handleMessage = (event: MessageEvent) => {
      // 1. Strict exact origin validation (reject substrings and untrusted domains)
      if (typeof event.origin !== "string" || !TRUSTED_BUNNY_PLAYER_ORIGINS.has(event.origin)) {
        return;
      }

      // 2. Strict iframe window identity: event.source must strictly equal active iframe's contentWindow
      // Rejects messages from stale, unmounted, or unrelated iframes / windows
      if (!iframeRef.current || !iframeRef.current.contentWindow || event.source !== iframeRef.current.contentWindow) {
        return;
      }

      try {
        let payload = event.data;
        if (typeof payload === "string") {
          try {
            payload = JSON.parse(payload);
          } catch {
            return;
          }
        }

        if (!payload || payload.context !== "player.js") return;

        if (payload.event === "ready") {
          const hasValidSeek =
            initialSeekTime !== null &&
            initialSeekTime !== undefined &&
            Number.isFinite(initialSeekTime) &&
            initialSeekTime >= 0;
          const targetPos = hasValidSeek
            ? (videoDuration > 0 ? Math.min(initialSeekTime, videoDuration) : initialSeekTime)
            : (savedPosition > 10 ? savedPosition : null);
          if (targetPos !== null && iframeRef.current?.contentWindow) {
            iframeRef.current.contentWindow.postMessage(
              JSON.stringify({
                context: "player.js",
                method: "setCurrentTime",
                value: targetPos,
              }),
              event.origin
            );
          }
        } else if (payload.event === "timeupdate") {
          const sec = payload.value?.seconds ?? payload.value?.currentTime ?? 0;
          const dur = payload.value?.duration ?? videoDuration;
          if (dur > 0 && (!videoDuration || videoDuration === 0)) {
            setVideoDuration(dur);
          }
          setCurrentTime(sec);

          // Auto-mark completed at 90% (one-way rule)
          if (dur > 20 && sec >= dur * 0.9 && !isCompleted && !hasTriggeredCompletion) {
            setIsCompleted(true);
            setHasTriggeredCompletion(true);
            saveProgress(sec, dur, true);
          } else {
            saveProgress(sec, dur);
          }
        } else if (payload.event === "ended") {
          setIsCompleted(true);
          setHasTriggeredCompletion(true);
          saveProgress(videoDuration, videoDuration, true);
          if (autoplayNext && onNextLecture) {
            setTimeout(() => {
              onNextLecture();
            }, 1500);
          }
        } else if (payload.event === "error") {
          setHasError(true);
          setErrorMessage("Playback token expired or video unavailable.");
        }
      } catch {
        // Ignore unformatted messages
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [
    playerEngine,
    provider,
    savedPosition,
    videoDuration,
    isCompleted,
    hasTriggeredCompletion,
    saveProgress,
    autoplayNext,
    onNextLecture,
    initialSeekTime,
  ]);

  // Handle resume action
  const handleResume = () => {
    setShowResumePrompt(false);
    if (videoRef.current && savedPosition > 0) {
      videoRef.current.currentTime = savedPosition;
      videoRef.current.playbackRate = playbackSpeed;
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const handleStartFromBeginning = () => {
    setShowResumePrompt(false);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.playbackRate = playbackSpeed;
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  // Video loaded metadata
  const handleLoadedMetadata = () => {
    if (!videoRef.current) return;
    const dur = videoRef.current.duration;
    if (dur && !isNaN(dur) && dur > 0) {
      setVideoDuration(dur);
    }
    videoRef.current.playbackRate = playbackSpeed;

    if (
      initialSeekTime !== null &&
      initialSeekTime !== undefined &&
      Number.isFinite(initialSeekTime) &&
      initialSeekTime >= 0
    ) {
      const target = dur > 0 ? Math.min(initialSeekTime, dur) : initialSeekTime;
      videoRef.current.currentTime = target;
      setCurrentTime(target);
    }

    // Apply subtitle tracks mode
    applySubtitleMode(subtitlesEnabled, activeSubtitleIndex);
  };

  // Subtitle track activation helper
  const applySubtitleMode = (enabled: boolean, trackIdx: number) => {
    if (!videoRef.current || !videoRef.current.textTracks) return;
    for (let i = 0; i < videoRef.current.textTracks.length; i++) {
      if (enabled && i === trackIdx) {
        videoRef.current.textTracks[i].mode = "showing";
      } else {
        videoRef.current.textTracks[i].mode = "hidden";
      }
    }
  };

  // Time update
  const handleTimeUpdate = () => {
    if (!videoRef.current || isScrubbing) return;
    const cur = videoRef.current.currentTime;
    const dur = videoRef.current.duration || videoDuration;
    setCurrentTime(cur);

    if (dur && dur > 0 && !isNaN(dur)) {
      setVideoDuration(dur);
    }

    // Update buffered progress
    if (videoRef.current.buffered.length > 0) {
      for (let i = 0; i < videoRef.current.buffered.length; i++) {
        if (
          videoRef.current.buffered.start(i) <= cur &&
          cur <= videoRef.current.buffered.end(i)
        ) {
          setBufferedTime(videoRef.current.buffered.end(i));
          break;
        }
      }
    }

    // Auto-mark completed at 90%
    if (dur > 20 && cur >= dur * 0.9 && !isCompleted && !hasTriggeredCompletion) {
      setIsCompleted(true);
      setHasTriggeredCompletion(true);
      saveProgress(cur, dur, true);
    } else {
      saveProgress(cur, dur);
    }
  };

  const handleVideoEnded = () => {
    setIsPlaying(false);
    setIsCompleted(true);
    saveProgress(videoDuration, videoDuration, true);

    if (autoplayNext && onNextLecture) {
      setTimeout(() => {
        onNextLecture();
      }, 1500);
    }
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.playbackRate = playbackSpeed;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
      saveProgress(videoRef.current.currentTime, videoDuration);
    }
  };

  // Seeking & Scrubbing
  const handleScrubStart = () => {
    setIsScrubbing(true);
  };

  const handleScrubChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setCurrentTime(val);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
    }
  };

  const handleScrubEnd = () => {
    setIsScrubbing(false);
    if (videoRef.current) {
      saveProgress(videoRef.current.currentTime, videoDuration);
    }
  };

  const skipTime = (seconds: number) => {
    if (!videoRef.current) return;
    const target = Math.max(0, Math.min(videoDuration, videoRef.current.currentTime + seconds));
    videoRef.current.currentTime = target;
    setCurrentTime(target);
    saveProgress(target, videoDuration);
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const newMuted = !isMuted;
    videoRef.current.muted = newMuted;
    setIsMuted(newMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    setShowSettingsMenu(false);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  // Quality Switching
  const handleQualityChange = (qualityKey: string) => {
    setSelectedQuality(qualityKey);
    setShowSettingsMenu(false);

    if (!videoRef.current) return;
    const curTime = videoRef.current.currentTime;
    const wasPlaying = !videoRef.current.paused;

    const newUrl =
      qualityKey === "auto"
        ? `/api/video/${lectureId}`
        : `/api/video/${lectureId}?quality=${qualityKey}`;

    setActiveStreamUrl(newUrl);

    // After setting new source, preserve playback timestamp
    const videoEl = videoRef.current;
    const handleCanPlay = () => {
      videoEl.currentTime = curTime;
      if (wasPlaying) {
        videoEl.play().catch(() => {});
      }
      videoEl.removeEventListener("canplay", handleCanPlay);
    };
    videoEl.addEventListener("canplay", handleCanPlay);
  };

  // Subtitle Toggle
  const handleToggleSubtitles = () => {
    const nextState = !subtitlesEnabled;
    setSubtitlesEnabled(nextState);
    applySubtitleMode(nextState, activeSubtitleIndex);
    if (typeof window !== "undefined") {
      localStorage.setItem("vault_subtitles_pref", nextState ? "on" : "off");
    }
  };

  const handleSelectSubtitleTrack = (index: number) => {
    setActiveSubtitleIndex(index);
    setSubtitlesEnabled(true);
    applySubtitleMode(true, index);
    setShowSettingsMenu(false);
    if (typeof window !== "undefined") {
      localStorage.setItem("vault_subtitles_pref", "on");
    }
  };

  const handleDisableSubtitles = () => {
    setSubtitlesEnabled(false);
    applySubtitleMode(false, activeSubtitleIndex);
    setShowSettingsMenu(false);
    if (typeof window !== "undefined") {
      localStorage.setItem("vault_subtitles_pref", "off");
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Sync fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);


  // Keyboard Shortcuts (Space, Arrows, F, M, C)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !target ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable ||
        Boolean(target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"], .notes-editor'))
      ) {
        return;
      }

      // Video-control shortcuts only apply to the custom HTML5 video element
      if (playerEngine !== "custom-html5") return;

      // 'F' key toggles fullscreen for custom HTML5 engine
      if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        skipTime(5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        skipTime(-5);
      } else if (e.code === "KeyM") {
        e.preventDefault();
        toggleMute();
      } else if (e.code === "KeyC") {
        e.preventDefault();
        if (subtitleTracks.length > 0) {
          handleToggleSubtitles();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [playerEngine, videoDuration, isCompleted, subtitleTracks.length, subtitlesEnabled, isPlaying]);

  // Controls auto-hide timeout
  useEffect(() => {
    if (playerEngine !== "custom-html5") return;

    let timeout: NodeJS.Timeout;
    const handleMouseMove = () => {
      setShowControls(true);
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (isPlaying && !showSettingsMenu) setShowControls(false);
      }, 3000);
    };

    const container = containerRef.current;
    if (container) {
      container.addEventListener("mousemove", handleMouseMove);
    }
    return () => {
      if (container) container.removeEventListener("mousemove", handleMouseMove);
      clearTimeout(timeout);
    };
  }, [playerEngine, isPlaying, showSettingsMenu]);

  const activeDisplayTime = isScrubbing ? scrubPosition : currentTime;
  const progressPercent = videoDuration > 0 ? (activeDisplayTime / videoDuration) * 100 : 0;
  const bufferPercent = videoDuration > 0 ? (bufferedTime / videoDuration) * 100 : 0;

  // Decide effective iframe URL for embed mode
  const effectiveEmbedUrl = embedUrl || resolved.embedUrl || `/api/embed/${lectureId}`;

  // Google Drive course-video provider has been completely removed.
  if (provider === "google-drive") {
    return (
      <div className="relative w-full py-8 px-4 sm:p-8 bg-zinc-900/60 rounded-xl border border-zinc-800 flex flex-col items-center justify-center text-center select-none shadow-lg">
        <div className="w-12 h-12 rounded-full bg-violet-500/10 border border-violet-500/30 text-violet-400 flex items-center justify-center mb-4">
          <Film className="w-6 h-6" />
        </div>
        <h4 className="text-base font-semibold text-zinc-100 mb-1">
          Bunny Stream Exclusive Delivery
        </h4>
        <p className="text-sm text-zinc-400 max-w-md mb-4 leading-relaxed">
          Google Drive course video playback has been retired. Bunny Stream is now the exclusive video delivery provider for Edclipse.
          This lecture ({lectureTitle}) will stream once uploaded to Bunny Stream.
        </p>
        <span className="text-xs text-zinc-500 font-mono">
          Status: Awaiting Bunny Stream Ingest • ID: {lectureId}
        </span>
      </div>
    );
  }

  // Bunny Stream: Pure native player without watermark, fullscreen island, or fake controls
  if (provider === "bunny" || playerEngine === "bunny-embed") {
    return (
      <div ref={containerRef} className="relative w-full aspect-video overflow-hidden rounded-xl bg-black">
        {hasError ? (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-zinc-950/95 border border-zinc-800 rounded-xl select-none">
            <AlertCircle className="w-10 h-10 text-amber-400 mb-3" />
            <h4 className="text-base font-semibold text-zinc-100 mb-1">
              Playback Session Expired
            </h4>
            <p className="text-xs text-zinc-400 max-w-sm mb-4 leading-relaxed">
              Your secure streaming token has elapsed or was interrupted. Click below to refresh your authenticated playback session.
            </p>
            <button
              onClick={() => {
                setHasError(false);
                if (iframeRef.current) {
                  iframeRef.current.src = canonicalBunnyEmbedUrl;
                }
              }}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-2 shadow-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Refresh Player</span>
            </button>
          </div>
        ) : null}
        <iframe
          ref={iframeRef}
          src={canonicalBunnyEmbedUrl}
          loading="lazy"
          className="absolute inset-0 h-full w-full border-0"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen *"
          allowFullScreen
          title={lectureTitle}
        />
        {/* Floating anti-piracy watermark overlay over Bunny Stream player */}
        <VideoWatermark userName={userName} enabled={watermarkEnabled} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => {
        if (playerEngine === "custom-html5") e.preventDefault();
      }}
      onMouseMove={resetIslandTimer}
      onMouseEnter={resetIslandTimer}
      onMouseLeave={() => {
        if (isPlaying && !isIslandHovered) {
          setShowFullscreenIsland(false);
        }
      }}
      className={`relative w-full bg-black overflow-hidden shadow-2xl group select-none transition-all ${
        isFullscreen
          ? "fixed inset-0 z-50 w-screen h-screen max-w-none rounded-none border-none flex items-center justify-center"
          : "aspect-video rounded-xl border border-zinc-800"
      }`}
    >
      {/* Top-Center Fullscreen Island (Only for custom HTML5 video element) */}
      {playerEngine === "custom-html5" && (
        <div
          className={`absolute top-2.5 left-1/2 -translate-x-1/2 z-40 transition-all duration-300 ease-in-out ${
            showFullscreenIsland || !isPlaying || isIslandHovered
              ? "opacity-100 translate-y-0 pointer-events-auto"
              : "opacity-0 -translate-y-2 pointer-events-none"
          }`}
          onMouseEnter={() => setIsIslandHovered(true)}
          onMouseLeave={() => setIsIslandHovered(false)}
        >
        <button
          type="button"
          onClick={toggleFullscreen}
          className="flex items-center justify-center p-1.5 sm:px-3 sm:py-1 rounded-full bg-zinc-900/90 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700/60 shadow-lg backdrop-blur-md text-[11px] font-medium transition-all active:scale-95 cursor-pointer"
          title={isFullscreen ? "Exit Fullscreen (F)" : "Enter Fullscreen (F)"}
          aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? (
            <>
              <Minimize className="w-3.5 h-3.5 text-zinc-200" />
              <span className="hidden sm:inline sm:ml-1.5">Exit Fullscreen</span>
            </>
          ) : (
            <>
              <Maximize className="w-3.5 h-3.5 text-zinc-200" />
              <span className="hidden sm:inline sm:ml-1.5">Fullscreen</span>
            </>
          )}
        </button>
      </div>
      )}

      {/* 1. Invalid Source / Video Unavailable State */}
      {(!resolved.isValid || hasError) && (
        <div className="flex flex-col items-center justify-center p-8 text-center bg-zinc-950/90 text-zinc-300 w-full h-full">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h4 className="text-base font-semibold text-zinc-100 mb-1">
            Video unavailable
          </h4>
          <p className="text-sm text-zinc-400 max-w-md mb-5 leading-relaxed">
            {errorMessage ||
              resolved.errorMessage ||
              "This lecture does not currently have a playable video source configured or it is temporarily unreachable."}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setHasError(false);
                setErrorMessage("");
                if (videoRef.current) {
                  videoRef.current.load();
                }
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            <a
              href="/contact"
              className="px-4 py-2 text-xs font-medium text-violet-300 bg-violet-950/50 hover:bg-violet-900/50 border border-violet-700/50 rounded-lg transition-colors flex items-center gap-2"
            >
              <span>Contact Support</span>
            </a>
          </div>
        </div>
      )}

      {/* 4. MODE B: Secure Custom Player (HTML5 / HLS / WebVTT) */}
      {resolved.isValid && !hasError && playerEngine === "custom-html5" && (
        <>
          <video
            ref={videoRef}
            src={activeStreamUrl}
            poster={resolved.posterUrl}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={handleLoadedMetadata}
            onEnded={handleVideoEnded}
            onPlay={() => {
              setIsPlaying(true);
              if (videoRef.current) videoRef.current.playbackRate = playbackSpeed;
            }}
            onPause={() => setIsPlaying(false)}
            onError={() => {
              setHasError(true);
              setErrorMessage("Video stream connection interrupted. Please click Retry.");
            }}
            onClick={togglePlay}
            onDoubleClick={toggleFullscreen}
            className="w-full h-full object-contain cursor-pointer"
            playsInline
            crossOrigin="anonymous"
            controlsList="nodownload"
            disablePictureInPicture={false}
          >
            {/* Mounted WebVTT Subtitle Tracks */}
            {subtitleTracks.map((sub, idx) => (
              <track
                key={sub.id}
                kind="subtitles"
                src={sub.url}
                srcLang={sub.srcLang || "en"}
                label={sub.title || `Track ${idx + 1}`}
                default={idx === activeSubtitleIndex && subtitlesEnabled}
              />
            ))}
          </video>

          {/* Big Center Play Button when paused */}
          {!isPlaying && !showResumePrompt && (
            <button
              onClick={togglePlay}
              className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-violet-600/90 hover:bg-violet-600 text-white flex items-center justify-center shadow-2xl backdrop-blur-sm transition-transform hover:scale-110 active:scale-95 z-20 cursor-pointer"
              aria-label="Play video"
            >
              <Play className="w-8 h-8 fill-current ml-1" />
            </button>
          )}

          {/* Custom Controls Bar */}
          <div
            className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pb-3 pt-6 flex flex-col gap-2 transition-opacity duration-300 z-30 ${
              showControls || !isPlaying || showSettingsMenu ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {/* Custom Interactive Seek Bar with Buffer Bar */}
            <div className="relative flex items-center w-full group/seek h-3 cursor-pointer">
              {/* Background Track */}
              <div className="absolute inset-x-0 h-1.5 bg-zinc-800 rounded-full overflow-hidden pointer-events-none group-hover/seek:h-2 transition-all">
                {/* Buffered Track */}
                <div
                  className="h-full bg-zinc-700/60 rounded-full"
                  style={{ width: `${Math.min(100, bufferPercent)}%` }}
                />
              </div>

              {/* Played Track */}
              <div
                className="absolute left-0 h-1.5 bg-violet-500 rounded-full pointer-events-none group-hover/seek:h-2 transition-all"
                style={{ width: `${Math.min(100, progressPercent)}%` }}
              />

              {/* Native range input overlay for accessible dragging & seeking */}
              <input
                type="range"
                min="0"
                max={videoDuration || 100}
                step="0.1"
                value={activeDisplayTime}
                onMouseDown={handleScrubStart}
                onTouchStart={handleScrubStart}
                onChange={handleScrubChange}
                onMouseUp={handleScrubEnd}
                onTouchEnd={handleScrubEnd}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                title="Seek video"
              />
            </div>

            {/* Controls Row */}
            <div className="flex items-center justify-between text-zinc-200 mt-1 flex-nowrap">
              {/* Left Controls: Play/Pause, Replay 10s, Forward 10s, Time */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                <button
                  onClick={togglePlay}
                  className="p-1.5 hover:text-white transition-colors cursor-pointer"
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )}
                </button>

                {/* 10s Backward */}
                <button
                  onClick={() => skipTime(-10)}
                  className="p-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  title="Rewind 10 seconds (←)"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {/* 10s Forward */}
                <button
                  onClick={() => skipTime(10)}
                  className="p-1.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  title="Forward 10 seconds (→)"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                {/* Time Display */}
                <span className="text-[11px] sm:text-xs font-mono text-zinc-300 ml-0.5 sm:ml-1 whitespace-nowrap">
                  {formatTime(activeDisplayTime)} / {formatTime(videoDuration)}
                </span>
              </div>

              {/* Right Controls: Volume, Subtitles (CC), 1x Speed, Settings, Fullscreen */}
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                {/* Volume & Mute */}
                <div className="flex items-center gap-1 group/vol">
                  <button
                    onClick={toggleMute}
                    className="p-1.5 hover:text-white transition-colors cursor-pointer"
                    aria-label={isMuted ? "Unmute (M)" : "Mute (M)"}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4 sm:w-5 sm:h-5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeChange}
                    className="w-12 sm:w-16 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-violet-400 hidden sm:block"
                    title="Volume"
                  />
                </div>

                {/* Subtitles / CC Toggle */}
                <button
                  type="button"
                  onClick={handleToggleSubtitles}
                  disabled={subtitleTracks.length === 0}
                  className={`p-1.5 rounded-lg transition-colors relative cursor-pointer ${
                    subtitleTracks.length === 0
                      ? "text-zinc-600 cursor-not-allowed opacity-50"
                      : subtitlesEnabled
                      ? "text-violet-400 bg-violet-950/60 border border-violet-700/50"
                      : "text-zinc-400 hover:text-white hover:bg-zinc-800/80"
                  }`}
                  title={
                    subtitleTracks.length === 0
                      ? "No captions configured for this lecture"
                      : subtitlesEnabled
                      ? "Disable Captions (C)"
                      : "Enable Captions (C)"
                  }
                >
                  <Subtitles className="w-4 h-4" />
                </button>

                {/* 1x Quick Speed Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    const speeds = [1, 1.25, 1.5, 1.75, 2, 0.75];
                    const nextIdx = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
                    handleSpeedChange(speeds[nextIdx]);
                  }}
                  className="px-2 py-1 rounded-lg text-xs font-mono font-medium text-zinc-300 hover:text-white hover:bg-zinc-800/80 transition-colors cursor-pointer"
                  title="Cycle playback speed"
                >
                  {playbackSpeed}x
                </button>

                {/* Settings Menu (Speed, Quality, Subtitles, Engine) */}
                <div className="relative">
                  <button
                    onClick={() => {
                      setShowSettingsMenu(!showSettingsMenu);
                      setSettingsTab("main");
                    }}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      showSettingsMenu
                        ? "text-violet-400 bg-violet-950/60"
                        : "text-zinc-400 hover:text-white hover:bg-zinc-800/80"
                    }`}
                    title="Player Settings"
                  >
                    <Settings className="w-4 h-4" />
                  </button>

                  {/* Settings Popover */}
                  {showSettingsMenu && (
                    <div className="absolute bottom-10 right-0 bg-zinc-900/95 backdrop-blur-md border border-zinc-700/80 rounded-xl shadow-2xl py-2 w-64 flex flex-col z-50 animate-fade-in text-xs">
                      {settingsTab === "main" && (
                        <>
                          <div className="px-3 py-1.5 border-b border-zinc-800 text-[10px] font-mono uppercase text-zinc-400 font-semibold flex items-center justify-between">
                            <span>Playback Settings</span>
                          </div>

                          {/* Speed Option */}
                          <button
                            onClick={() => setSettingsTab("speed")}
                            className="flex items-center justify-between px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                          >
                            <span>Speed</span>
                            <div className="flex items-center gap-1 text-violet-400 font-semibold">
                              <span>{playbackSpeed}x</span>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                            </div>
                          </button>

                          {/* Quality Option */}
                          <button
                            onClick={() => setSettingsTab("quality")}
                            className="flex items-center justify-between px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                          >
                            <span>Quality</span>
                            <div className="flex items-center gap-1 text-violet-400 font-semibold">
                              <span className="capitalize">{selectedQuality === "auto" ? "Auto" : selectedQuality}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                            </div>
                          </button>

                          {/* Subtitles Option */}
                          <button
                            onClick={() => setSettingsTab("subtitles")}
                            className="flex items-center justify-between px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                          >
                            <span>Captions / CC</span>
                            <div className="flex items-center gap-1 text-zinc-400">
                              <span>
                                {subtitleTracks.length === 0
                                  ? "None"
                                  : subtitlesEnabled
                                  ? subtitleTracks[activeSubtitleIndex]?.title || "On"
                                  : "Off"}
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                            </div>
                          </button>
                        </>
                      )}

                      {/* Speed Submenu */}
                      {settingsTab === "speed" && (
                        <>
                          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800">
                            <button
                              onClick={() => setSettingsTab("main")}
                              className="text-zinc-400 hover:text-white cursor-pointer"
                            >
                              ←
                            </button>
                            <span className="text-[11px] font-semibold text-zinc-200">
                              Playback Speed
                            </span>
                          </div>
                          {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((spd) => (
                            <button
                              key={spd}
                              onClick={() => handleSpeedChange(spd)}
                              className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                            >
                              <span>{spd === 1 ? "1x (Normal)" : `${spd}x`}</span>
                              {playbackSpeed === spd && (
                                <Check className="w-3.5 h-3.5 text-violet-400" />
                              )}
                            </button>
                          ))}
                        </>
                      )}

                      {/* Quality Submenu */}
                      {settingsTab === "quality" && (
                        <>
                          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800">
                            <button
                              onClick={() => setSettingsTab("main")}
                              className="text-zinc-400 hover:text-white cursor-pointer"
                            >
                              ←
                            </button>
                            <span className="text-[11px] font-semibold text-zinc-200">
                              Stream Quality
                            </span>
                          </div>

                          {/* If multi-quality renditions configured in videoMetadata */}
                          {qualityOptions ? (
                            <>
                              <button
                                onClick={() => handleQualityChange("auto")}
                                className="flex items-center justify-between px-3 py-2 text-left hover:bg-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                              >
                                <div>
                                  <p className="font-medium">Auto (Default Stream)</p>
                                  <p className="text-[10px] text-zinc-500">Original high-definition stream</p>
                                </div>
                                {selectedQuality === "auto" && (
                                  <Check className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                                )}
                              </button>
                              {Object.keys(qualityOptions).map((qKey) => (
                                <button
                                  key={qKey}
                                  onClick={() => handleQualityChange(qKey)}
                                  className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                                >
                                  <span className="font-medium">{qKey.toUpperCase()}</span>
                                  {selectedQuality === qKey && (
                                    <Check className="w-3.5 h-3.5 text-violet-400" />
                                  )}
                                </button>
                              ))}
                            </>
                          ) : (
                            /* Single source stream without multi-bitrate encodes */
                            <div className="p-3 space-y-2.5">
                              <div className="flex items-start gap-2">
                                <div className="w-2 h-2 rounded-full bg-violet-400 mt-1 shrink-0" />
                                <div>
                                  <p className="font-medium text-zinc-200">Source Stream (Original)</p>
                                  <p className="text-[10px] text-zinc-400 mt-0.5 leading-relaxed">
                                    Direct progressive stream via authenticated proxy. Switch players anytime from the lesson bar below.
                                  </p>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {/* Subtitles Submenu */}
                      {settingsTab === "subtitles" && (
                        <>
                          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800">
                            <button
                              onClick={() => setSettingsTab("main")}
                              className="text-zinc-400 hover:text-white cursor-pointer"
                            >
                              ←
                            </button>
                            <span className="text-[11px] font-semibold text-zinc-200">
                              Captions & Subtitles
                            </span>
                          </div>
                          {subtitleTracks.length === 0 ? (
                            <div className="p-3 text-[11px] text-zinc-500 leading-relaxed">
                              No subtitle tracks attached to this lecture. You can upload .vtt or .srt files in the Curriculum Editor.
                            </div>
                          ) : (
                            <>
                              <button
                                onClick={handleDisableSubtitles}
                                className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                              >
                                <span>Off</span>
                                {!subtitlesEnabled && (
                                  <Check className="w-3.5 h-3.5 text-violet-400" />
                                )}
                              </button>
                              {subtitleTracks.map((tr, idx) => (
                                <button
                                  key={tr.id}
                                  onClick={() => handleSelectSubtitleTrack(idx)}
                                  className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span>{tr.title}</span>
                                    {tr.title.toLowerCase().endsWith(".srt") && (
                                      <span className="text-[9px] font-mono text-zinc-500 bg-zinc-800 px-1 rounded">
                                        Auto-VTT
                                      </span>
                                    )}
                                  </div>
                                  {subtitlesEnabled && activeSubtitleIndex === idx && (
                                    <Check className="w-3.5 h-3.5 text-violet-400" />
                                  )}
                                </button>
                              ))}
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Fullscreen */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                  aria-label="Toggle Fullscreen (F)"
                >
                  {isFullscreen ? (
                    <Minimize className="w-5 h-5" />
                  ) : (
                    <Maximize className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* 4. Resume Prompt Overlay ("Pick up where you left off") */}
      {showResumePrompt && playerEngine === "custom-html5" && (
        <div className="absolute inset-0 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center z-40 animate-fade-in">
          <div className="w-12 h-12 rounded-full bg-violet-600/20 border border-violet-500/30 text-violet-400 flex items-center justify-center mb-3">
            <Sparkles className="w-6 h-6" />
          </div>
          <h4 className="text-lg font-semibold text-zinc-100 mb-1">
            Pick up where you left off
          </h4>
          <p className="text-sm text-zinc-400 mb-6">
            Continue from{" "}
            <span className="font-mono font-medium text-violet-300">
              {formatTime(savedPosition)}
            </span>
            ?
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={handleResume}
              className="px-5 py-2.5 text-sm font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-xl shadow-lg shadow-violet-600/30 transition-transform active:scale-95 flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume ({formatTime(savedPosition)})</span>
            </button>
            <button
              onClick={handleStartFromBeginning}
              className="px-4 py-2.5 text-sm font-medium text-zinc-300 hover:text-zinc-100 bg-zinc-800/80 hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer"
            >
              Start from beginning
            </button>
          </div>
        </div>
      )}
      {/* Fixed Top-Left Anti-Piracy Watermark: EDCLIPSE@username */}
      <VideoWatermark userName={userName} enabled={watermarkEnabled} />
    </div>
  );
}
