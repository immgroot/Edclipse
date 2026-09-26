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
  Tv,
  Check,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Film,
  Zap,
} from "lucide-react";
import { VideoProvider, LectureProgress, AttachmentData } from "@/lib/types";
import { resolveVideoSource } from "@/lib/video-providers";
import { formatTime } from "@/lib/utils";
import { VideoWatermark } from "@/components/player/VideoWatermark";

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
  userEmail?: string | null;
  userId?: string | null;
  watermarkEnabled?: boolean;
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
  userEmail,
  userId,
  watermarkEnabled = true,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Engine mode: For Google Drive lectures, allow choosing between:
  // 1. "google-embed": Original Google player with cloud-transcoded 1080p, 720p, 480p, 360p, and Google CC
  // 2. "custom-html5": Secure custom player with WebVTT subtitles, custom controls, and multi-quality API support
  const isGoogleDriveLecture = provider === "google-drive";
  const [playerEngine, setPlayerEngine] = useState<"google-embed" | "custom-html5">(() => {
    if (typeof window !== "undefined") {
      const savedEngine = localStorage.getItem("vault_preferred_engine");
      if (savedEngine === "custom-html5") return "custom-html5";
      if (savedEngine === "google-embed") return "google-embed";
    }
    // Default to google-embed for Google Drive to restore the original 1080p/720p/480p/360p behavior
    return isGoogleDriveLecture ? "google-embed" : "custom-html5";
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(duration || 0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);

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

  // Subtitles / Captions
  const subtitleTracks = useMemo(() => {
    return attachments.filter((att) => {
      const ft = (att.fileType || "").toLowerCase();
      const title = att.title.toLowerCase();
      return (
        ft === "vtt" ||
        ft === "srt" ||
        title.endsWith(".vtt") ||
        title.endsWith(".srt") ||
        title.includes("caption") ||
        title.includes("subtitle")
      );
    });
  }, [attachments]);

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
  }, [initialProgress, lectureId, playerEngine]);

  // Toggle player engine preference
  const handleSwitchEngine = (newEngine: "google-embed" | "custom-html5") => {
    setPlayerEngine(newEngine);
    setShowSettingsMenu(false);
    if (typeof window !== "undefined") {
      localStorage.setItem("vault_preferred_engine", newEngine);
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

  const togglePictureInPicture = async () => {
    if (!videoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await videoRef.current.requestPictureInPicture();
      }
    } catch (err) {
      console.error("PiP error:", err);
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

  // One-way Mark as Done button click
  const handleMarkDone = () => {
    if (isCompleted) return; // Non-interactive once completed
    setIsCompleted(true);
    setHasTriggeredCompletion(true);
    saveProgress(currentTime || videoDuration || 100, videoDuration || 100, true);
  };

  // Keyboard Shortcuts (Space, Arrows, F, M, C)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }

      // 'F' key toggles fullscreen for ALL engines (Google Drive & Custom HTML5)
      if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      // The following video-control shortcuts only apply to the custom HTML5 video element
      if (playerEngine !== "custom-html5") return;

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

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => {
        if (playerEngine === "custom-html5") e.preventDefault();
      }}
      className={`relative w-full bg-black overflow-hidden shadow-2xl group select-none flex items-center justify-center transition-all ${
        isFullscreen
          ? "fixed inset-0 z-50 w-screen h-screen max-w-none rounded-none border-none"
          : "aspect-video rounded-xl border border-zinc-800"
      }`}
    >
      {/* 1. Invalid Source Error State */}
      {(!resolved.isValid || hasError) && (
        <div className="flex flex-col items-center justify-center p-8 text-center bg-zinc-950/90 text-zinc-300 w-full h-full">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h4 className="text-base font-semibold text-zinc-100 mb-1">
            Unable to stream this video
          </h4>
          <p className="text-sm text-zinc-400 max-w-md mb-4">
            {errorMessage ||
              resolved.errorMessage ||
              "The video stream may be initializing, private, or temporarily unreachable."}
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
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors flex items-center gap-2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Stream</span>
            </button>
            {isGoogleDriveLecture && (
              <button
                onClick={() => handleSwitchEngine("google-embed")}
                className="px-4 py-2 text-xs font-medium text-violet-300 bg-violet-950/60 border border-violet-700/50 hover:bg-violet-900/60 rounded-lg transition-colors flex items-center gap-2"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Switch to Google Player</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. MODE A: Google Drive Native Player (Original Experience) */}
      {/* Provides real cloud-transcoded 1080p, 720p, 480p, 360p quality selection and Google CC */}
      {resolved.isValid && !hasError && isGoogleDriveLecture && playerEngine === "google-embed" && (
        <div className="relative w-full h-full">
          <iframe
            src={effectiveEmbedUrl}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen={true}
            title={lectureTitle}
          />

          {/* Top HUD: One-Way Mark as Done + Fullscreen + Engine Switcher (No "Open in Drive" links!) */}
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-auto opacity-0 hover:opacity-100 transition-opacity duration-200 bg-zinc-950/85 backdrop-blur-md px-3 py-1.5 rounded-lg border border-zinc-700/60 text-xs text-zinc-300 shadow-xl z-20">
            {/* Left: Mode Badge */}
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-medium text-zinc-200 hidden sm:inline">
                Google Cloud Player
              </span>
              <span className="text-[10px] text-zinc-400 bg-zinc-800/80 px-1.5 py-0.5 rounded font-mono">
                1080p • 720p • 480p • 360p • CC
              </span>
            </div>

            {/* Right: Engine Switch + Fullscreen + One-Way Mark Done */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSwitchEngine("custom-html5")}
                className="px-2.5 py-1 rounded text-xs font-medium bg-zinc-800/90 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/50 transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Switch to Custom HTML5 Player (WebVTT subtitles & keyboard shortcuts)"
              >
                <Film className="w-3.5 h-3.5 text-violet-400" />
                <span className="hidden sm:inline">Custom Player</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="px-2.5 py-1 rounded text-xs font-medium bg-zinc-800/90 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/50 transition-colors flex items-center gap-1.5 cursor-pointer"
                title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              >
                {isFullscreen ? (
                  <>
                    <Minimize className="w-3.5 h-3.5 text-zinc-300" />
                    <span className="hidden sm:inline">Exit Fullscreen</span>
                  </>
                ) : (
                  <>
                    <Maximize className="w-3.5 h-3.5 text-zinc-300" />
                    <span className="hidden sm:inline">Fullscreen</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleMarkDone}
                disabled={isCompleted}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                  isCompleted
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default"
                    : "bg-violet-600 hover:bg-violet-500 text-white shadow-md active:scale-95 cursor-pointer"
                }`}
                title={
                  isCompleted
                    ? "Lecture is marked as completed (Permanent)"
                    : "Click to mark lecture as completed"
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isCompleted ? "✓ Completed" : "Mark as Done"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. MODE B: Secure Custom Player (HTML5 / HLS / WebVTT) */}
      {resolved.isValid && !hasError && (playerEngine === "custom-html5" || !isGoogleDriveLecture) && (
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
                src={`/api/attachments/${sub.id}?vtt=true`}
                srcLang="en"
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
            <div className="flex items-center justify-between text-zinc-200 mt-1">
              {/* Left Controls: Play/Pause, Replay 10s, Forward 10s, Volume, Time */}
              <div className="flex items-center gap-2 sm:gap-3">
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

                {/* Volume & Mute */}
                <div className="flex items-center gap-1.5 group/vol">
                  <button
                    onClick={toggleMute}
                    className="p-1.5 hover:text-white transition-colors cursor-pointer"
                    aria-label={isMuted ? "Unmute (M)" : "Mute (M)"}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-5 h-5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-5 h-5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isMuted ? 0 : volume}
                    onChange={handleVolumeChange}
                    className="w-14 sm:w-20 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-violet-400"
                    title="Volume"
                  />
                </div>

                {/* Time Display */}
                <span className="text-xs font-mono text-zinc-300 ml-1 hidden sm:inline">
                  {formatTime(activeDisplayTime)} / {formatTime(videoDuration)}
                </span>
              </div>

              {/* Right Controls: Mark as Done, Subtitles (CC), Settings, PiP, Fullscreen */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                {/* ONE-WAY "Mark as Done" / "✓ Completed" button */}
                <button
                  type="button"
                  onClick={handleMarkDone}
                  disabled={isCompleted}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                    isCompleted
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default"
                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200 active:scale-95 cursor-pointer"
                  }`}
                  title={
                    isCompleted
                      ? "Lecture is marked as completed (Permanent)"
                      : "Click to mark lecture as completed"
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{isCompleted ? "✓ Completed" : "Mark as Done"}</span>
                </button>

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
                            {isGoogleDriveLecture && (
                              <span className="text-[9px] text-emerald-400 font-normal">Secure HTML5</span>
                            )}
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

                          {/* Player Engine Option for Google Drive */}
                          {isGoogleDriveLecture && (
                            <div className="border-t border-zinc-800 mt-1 pt-1">
                              <button
                                onClick={() => handleSwitchEngine("google-embed")}
                                className="w-full flex items-center justify-between px-3 py-2 text-zinc-300 hover:bg-zinc-800/80 transition-colors cursor-pointer text-left"
                              >
                                <div>
                                  <p className="font-medium text-violet-300">Switch to Google Player</p>
                                  <p className="text-[10px] text-zinc-500">1080p, 720p, 480p, 360p cloud streams</p>
                                </div>
                                <Zap className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                              </button>
                            </div>
                          )}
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
                                    Direct progressive stream via authenticated proxy.
                                  </p>
                                </div>
                              </div>

                              {isGoogleDriveLecture && (
                                <div className="pt-2 border-t border-zinc-800">
                                  <p className="text-[10px] text-zinc-400 mb-2 leading-relaxed">
                                    Need 720p, 480p, or 360p lower resolutions? Switch to Google Cloud Player.
                                  </p>
                                  <button
                                    onClick={() => handleSwitchEngine("google-embed")}
                                    className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-violet-600 hover:bg-violet-500 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                                  >
                                    <Zap className="w-3.5 h-3.5" />
                                    <span>Switch to Google Player</span>
                                  </button>
                                </div>
                              )}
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

                {/* Picture in Picture */}
                <button
                  type="button"
                  onClick={togglePictureInPicture}
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg transition-colors hidden sm:block cursor-pointer"
                  title="Picture in Picture"
                >
                  <Tv className="w-4 h-4" />
                </button>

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
      {/* Dynamic Drifting Anti-Piracy Watermark (Layered over custom HTML5 and Google Drive wrapper in both standard & fullscreen) */}
      <VideoWatermark email={userEmail} userId={userId} enabled={watermarkEnabled} />
    </div>
  );
}
