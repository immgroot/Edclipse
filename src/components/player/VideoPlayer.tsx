"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  Settings,
  Sparkles,
} from "lucide-react";
import { VideoProvider, LectureProgress } from "@/lib/types";
import { resolveVideoSource } from "@/lib/video-providers";
import { formatTime } from "@/lib/utils";

interface VideoPlayerProps {
  provider: VideoProvider;
  videoUrl: string;
  thumbnailUrl?: string | null;
  lectureId: string;
  lectureTitle: string;
  initialProgress?: LectureProgress | null;
  duration?: number;
  autoplayNext?: boolean;
  onNextLecture?: () => void;
  onProgressUpdate?: (pos: number, dur: number, completed: boolean) => void;
}

export function VideoPlayer({
  provider,
  videoUrl,
  thumbnailUrl,
  lectureId,
  lectureTitle,
  initialProgress,
  duration = 0,
  autoplayNext = true,
  onNextLecture,
  onProgressUpdate,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(duration || 0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Resume overlay state
  const [showResumePrompt, setShowResumePrompt] = useState(false);
  const [savedPosition, setSavedPosition] = useState(0);

  // Completion state
  const [isCompleted, setIsCompleted] = useState(
    initialProgress ? initialProgress.completed : false
  );
  const [hasTriggeredCompletion, setHasTriggeredCompletion] = useState(false);

  // Google Drive embed timer simulation for progress tracking
  const embedTimerRef = useRef<NodeJS.Timeout | null>(null);

  const resolved = resolveVideoSource(provider, videoUrl, thumbnailUrl);

  // Check if we should offer resume
  useEffect(() => {
    if (initialProgress && initialProgress.currentPosition > 10) {
      // If watched more than 10 seconds and not within 15 seconds of the end
      const isNearEnd =
        initialProgress.duration > 0 &&
        initialProgress.currentPosition >= initialProgress.duration - 15;
      if (!isNearEnd) {
        setSavedPosition(initialProgress.currentPosition);
        setShowResumePrompt(true);
      }
    }
  }, [initialProgress, lectureId]);

  // Periodic server progress save
  const lastSavedRef = useRef<number>(0);
  const saveProgress = useCallback(
    async (pos: number, dur: number, markCompleted = false) => {
      if (!lectureId || pos < 1) return;
      // Debounce saving: at least 4 seconds between non-completion saves
      const now = Date.now();
      if (!markCompleted && now - lastSavedRef.current < 4000) return;
      lastSavedRef.current = now;

      try {
        await fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lectureId,
            currentPosition: Math.floor(pos),
            duration: Math.floor(dur || videoDuration),
            completed: markCompleted || isCompleted,
          }),
        });

        if (onProgressUpdate) {
          onProgressUpdate(pos, dur || videoDuration, markCompleted || isCompleted);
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
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const handleStartFromBeginning = () => {
    setShowResumePrompt(false);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  // HTML5 Video event listeners
  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const cur = videoRef.current.currentTime;
    const dur = videoRef.current.duration || videoDuration;
    setCurrentTime(cur);

    if (dur && dur > 0 && !isNaN(dur)) {
      setVideoDuration(dur);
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
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
      saveProgress(videoRef.current.currentTime, videoDuration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setCurrentTime(val);
    if (videoRef.current) {
      videoRef.current.currentTime = val;
    }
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
    setShowSpeedMenu(false);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Keyboard Shortcuts (Space, Arrows, F, M)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if typing in input or textarea
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        if (videoRef.current) {
          videoRef.current.currentTime = Math.min(
            videoDuration,
            videoRef.current.currentTime + 5
          );
        }
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        if (videoRef.current) {
          videoRef.current.currentTime = Math.max(
            0,
            videoRef.current.currentTime - 5
          );
        }
      } else if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === "KeyM") {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [videoDuration, togglePlay, toggleFullscreen, toggleMute]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (embedTimerRef.current) clearInterval(embedTimerRef.current);
    };
  }, []);

  // Controls auto-hide timeout
  useEffect(() => {
    let timeout: NodeJS.Timeout;
    const handleMouseMove = () => {
      setShowControls(true);
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (isPlaying) setShowControls(false);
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
  }, [isPlaying]);

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-zinc-800 shadow-2xl group select-none flex items-center justify-center"
    >
      {/* 1. Invalid Source Error State */}
      {(!resolved.isValid || hasError) && (
        <div className="flex flex-col items-center justify-center p-8 text-center bg-zinc-950/90 text-zinc-300 w-full h-full">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h4 className="text-base font-semibold text-zinc-100 mb-1">
            Unable to load this video
          </h4>
          <p className="text-sm text-zinc-400 max-w-md mb-4">
            {errorMessage ||
              resolved.errorMessage ||
              "The video source may be private, restricted, or incorrectly configured."}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setHasError(false);
                setErrorMessage("");
              }}
              className="px-4 py-2 text-xs font-medium text-white bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors flex items-center gap-2"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            {resolved.embedUrl && (
              <a
                href={videoUrl}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 text-xs font-medium text-violet-300 hover:text-violet-200 bg-violet-950/40 border border-violet-700/40 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <span>Open in Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* 2. Google Drive / Iframe Embed Mode */}
      {resolved.isValid && !hasError && resolved.isEmbed && (
        <div className="relative w-full h-full">
          <iframe
            src={resolved.embedUrl}
            className="w-full h-full border-0"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            title={lectureTitle}
          />

          {/* Drive Helper Overlay Bar */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-auto opacity-0 hover:opacity-100 transition-opacity bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-xs text-zinc-300">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Google Drive Embed</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const newCompleted = !isCompleted;
                  setIsCompleted(newCompleted);
                  saveProgress(videoDuration || 300, videoDuration || 300, newCompleted);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  isCompleted
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isCompleted ? "Completed ✓" : "Mark as Completed"}</span>
              </button>
              <a
                href={videoUrl}
                target="_blank"
                rel="noreferrer"
                className="text-zinc-400 hover:text-zinc-100 flex items-center gap-1 p-1"
                title="Open in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 3. Direct HTML5 Player (MP4 / WebM / CDN Stream) */}
      {resolved.isValid && !hasError && !resolved.isEmbed && (
        <>
          <video
            ref={videoRef}
            src={resolved.streamUrl}
            poster={resolved.posterUrl}
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleVideoEnded}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => {
              setHasError(true);
              setErrorMessage("Video playback failed. Source may be unreachable.");
            }}
            onClick={togglePlay}
            className="w-full h-full object-contain cursor-pointer"
            playsInline
          />

          {/* Big Center Play Button when paused */}
          {!isPlaying && !showResumePrompt && (
            <button
              onClick={togglePlay}
              className="absolute inset-0 m-auto w-16 h-16 rounded-full bg-violet-600/90 hover:bg-violet-600 text-white flex items-center justify-center shadow-2xl backdrop-blur-sm transition-transform hover:scale-110 active:scale-95 z-20"
              aria-label="Play video"
            >
              <Play className="w-8 h-8 fill-current ml-1" />
            </button>
          )}

          {/* Custom Controls Bar */}
          <div
            className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-4 flex flex-col gap-2 transition-opacity duration-300 z-30 ${
              showControls || !isPlaying ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {/* Seek Bar */}
            <div className="relative flex items-center w-full group/seek">
              <input
                type="range"
                min="0"
                max={videoDuration || 100}
                value={currentTime}
                onChange={handleSeek}
                className="w-full h-1.5 bg-zinc-700/80 rounded-lg appearance-none cursor-pointer accent-violet-500 hover:h-2.5 transition-all"
              />
            </div>

            {/* Controls Row */}
            <div className="flex items-center justify-between text-zinc-200">
              {/* Left: Play/Pause, Volume, Time */}
              <div className="flex items-center gap-3">
                <button
                  onClick={togglePlay}
                  className="p-1.5 hover:text-white transition-colors"
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-current" />
                  ) : (
                    <Play className="w-5 h-5 fill-current" />
                  )}
                </button>

                {/* Volume & Mute */}
                <div className="flex items-center gap-1.5 group/vol">
                  <button
                    onClick={toggleMute}
                    className="p-1.5 hover:text-white transition-colors"
                    aria-label={isMuted ? "Unmute" : "Mute"}
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-5 h-5" />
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
                    className="w-16 h-1 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-violet-400"
                  />
                </div>

                {/* Time Display */}
                <span className="text-xs font-mono text-zinc-300 ml-1">
                  {formatTime(currentTime)} / {formatTime(videoDuration)}
                </span>
              </div>

              {/* Right: Completion toggle, Speed, Fullscreen */}
              <div className="flex items-center gap-2">
                {/* Manual Completion Toggle */}
                <button
                  onClick={() => {
                    const nextVal = !isCompleted;
                    setIsCompleted(nextVal);
                    saveProgress(currentTime, videoDuration, nextVal);
                  }}
                  className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
                    isCompleted
                      ? "text-emerald-400 hover:text-emerald-300"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                  title={isCompleted ? "Marked as completed" : "Mark lecture completed"}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span className="hidden sm:inline">
                    {isCompleted ? "Completed" : "Mark done"}
                  </span>
                </button>

                {/* Playback Speed Menu */}
                <div className="relative">
                  <button
                    onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                    className="px-2 py-1 text-xs font-medium hover:text-white rounded bg-zinc-800/80 hover:bg-zinc-800 transition-colors"
                  >
                    {playbackSpeed}x
                  </button>

                  {showSpeedMenu && (
                    <div className="absolute bottom-8 right-0 bg-zinc-900 border border-zinc-700 rounded-lg shadow-xl py-1 w-20 flex flex-col z-40">
                      {[0.75, 1, 1.25, 1.5, 1.75, 2].map((sp) => (
                        <button
                          key={sp}
                          onClick={() => handleSpeedChange(sp)}
                          className={`px-3 py-1 text-xs text-left hover:bg-zinc-800 transition-colors ${
                            playbackSpeed === sp
                              ? "text-violet-400 font-semibold"
                              : "text-zinc-300"
                          }`}
                        >
                          {sp}x
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Fullscreen */}
                <button
                  onClick={toggleFullscreen}
                  className="p-1.5 hover:text-white transition-colors"
                  aria-label="Toggle Fullscreen"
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

      {/* 4. Resume Prompt Overlay ("Continue from 07:42") */}
      {showResumePrompt && (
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
              className="px-5 py-2.5 text-sm font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-xl shadow-lg shadow-violet-600/30 transition-transform active:scale-95 flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume ({formatTime(savedPosition)})</span>
            </button>
            <button
              onClick={handleStartFromBeginning}
              className="px-4 py-2.5 text-sm font-medium text-zinc-300 hover:text-zinc-100 bg-zinc-800/80 hover:bg-zinc-800 rounded-xl transition-colors"
            >
              Start from beginning
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
