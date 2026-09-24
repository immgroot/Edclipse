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
  Settings,
  Sparkles,
  Subtitles,
  Tv,
  RotateCw,
  Sliders,
  Check,
  ChevronRight,
} from "lucide-react";
import { VideoProvider, LectureProgress, AttachmentData } from "@/lib/types";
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
  attachments?: AttachmentData[];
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
  attachments = [],
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(duration || 0);
  const [bufferedTime, setBufferedTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [selectedQuality, setSelectedQuality] = useState<string>("auto");
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"main" | "speed" | "quality" | "subtitles">("main");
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

  // Detect subtitle / caption attachments (.vtt or .srt)
  const subtitleTracks = React.useMemo(() => {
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
        setShowResumePrompt(true);
      }
    }
  }, [initialProgress, lectureId]);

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
    // Re-apply playback speed
    videoRef.current.playbackRate = playbackSpeed;

    // Apply subtitle tracks mode if previously enabled
    if (videoRef.current.textTracks) {
      for (let i = 0; i < videoRef.current.textTracks.length; i++) {
        videoRef.current.textTracks[i].mode = subtitlesEnabled ? "showing" : "hidden";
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

  const handleToggleSubtitles = () => {
    const nextState = !subtitlesEnabled;
    setSubtitlesEnabled(nextState);
    if (videoRef.current && videoRef.current.textTracks) {
      for (let i = 0; i < videoRef.current.textTracks.length; i++) {
        videoRef.current.textTracks[i].mode = nextState ? "showing" : "hidden";
      }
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
    saveProgress(currentTime || videoDuration, videoDuration, true);
  };

  // Keyboard Shortcuts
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

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        skipTime(5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        skipTime(-5);
      } else if (e.code === "KeyF") {
        e.preventDefault();
        toggleFullscreen();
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
  }, [videoDuration, isCompleted, subtitleTracks.length, subtitlesEnabled]);

  // Controls auto-hide timeout
  useEffect(() => {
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
  }, [isPlaying, showSettingsMenu]);

  const activeDisplayTime = isScrubbing ? scrubPosition : currentTime;
  const progressPercent = videoDuration > 0 ? (activeDisplayTime / videoDuration) * 100 : 0;
  const bufferPercent = videoDuration > 0 ? (bufferedTime / videoDuration) * 100 : 0;

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-zinc-800 shadow-2xl group select-none flex items-center justify-center"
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
          </div>
        </div>
      )}

      {/* 2. Direct HTML5 Player / Authenticated Stream */}
      {resolved.isValid && !hasError && (
        <>
          <video
            ref={videoRef}
            src={resolved.isEmbed ? undefined : resolved.streamUrl}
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
            controlsList="nodownload"
            disablePictureInPicture={false}
          >
            {/* Mounted Subtitle Tracks */}
            {subtitleTracks.map((sub, idx) => (
              <track
                key={sub.id}
                kind="subtitles"
                src={`/api/attachments/${sub.id}`}
                srcLang="en"
                label={sub.title || `Track ${idx + 1}`}
                default={idx === 0 && subtitlesEnabled}
              />
            ))}
          </video>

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
                  className="p-1.5 hover:text-white transition-colors"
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
                  className="p-1.5 text-zinc-400 hover:text-white transition-colors"
                  title="Rewind 10 seconds (←)"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {/* 10s Forward */}
                <button
                  onClick={() => skipTime(10)}
                  className="p-1.5 text-zinc-400 hover:text-white transition-colors"
                  title="Forward 10 seconds (→)"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                {/* Volume & Mute */}
                <div className="flex items-center gap-1.5 group/vol">
                  <button
                    onClick={toggleMute}
                    className="p-1.5 hover:text-white transition-colors"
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
                  className={`p-1.5 rounded-lg transition-colors relative ${
                    subtitleTracks.length === 0
                      ? "text-zinc-600 cursor-not-allowed opacity-50"
                      : subtitlesEnabled
                      ? "text-violet-400 bg-violet-950/60 border border-violet-700/50"
                      : "text-zinc-400 hover:text-white hover:bg-zinc-800/80"
                  }`}
                  title={
                    subtitleTracks.length === 0
                      ? "No captions available for this lecture"
                      : subtitlesEnabled
                      ? "Disable Captions (C)"
                      : "Enable Captions (C)"
                  }
                >
                  <Subtitles className="w-4 h-4" />
                </button>

                {/* Settings Menu (Speed, Quality, Audio) */}
                <div className="relative">
                  <button
                    onClick={() => {
                      setShowSettingsMenu(!showSettingsMenu);
                      setSettingsTab("main");
                    }}
                    className={`p-1.5 rounded-lg transition-colors ${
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
                    <div className="absolute bottom-10 right-0 bg-zinc-900/95 backdrop-blur-md border border-zinc-700/80 rounded-xl shadow-2xl py-2 w-56 flex flex-col z-50 animate-fade-in text-xs">
                      {settingsTab === "main" && (
                        <>
                          <div className="px-3 py-1.5 border-b border-zinc-800 text-[10px] font-mono uppercase text-zinc-400 font-semibold">
                            Playback Settings
                          </div>

                          {/* Speed Option */}
                          <button
                            onClick={() => setSettingsTab("speed")}
                            className="flex items-center justify-between px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 transition-colors"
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
                            className="flex items-center justify-between px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                          >
                            <span>Quality</span>
                            <div className="flex items-center gap-1 text-violet-400 font-semibold">
                              <span className="capitalize">{selectedQuality}</span>
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-500" />
                            </div>
                          </button>

                          {/* Subtitles Option */}
                          <button
                            onClick={() => setSettingsTab("subtitles")}
                            className="flex items-center justify-between px-3 py-2 text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                          >
                            <span>Captions / CC</span>
                            <div className="flex items-center gap-1 text-zinc-400">
                              <span>
                                {subtitleTracks.length === 0
                                  ? "Unavailable"
                                  : subtitlesEnabled
                                  ? "On"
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
                              className="text-zinc-400 hover:text-white"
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
                              className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors"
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
                              className="text-zinc-400 hover:text-white"
                            >
                              ←
                            </button>
                            <span className="text-[11px] font-semibold text-zinc-200">
                              Quality
                            </span>
                          </div>
                          <button
                            onClick={() => {
                              setSelectedQuality("auto");
                              setShowSettingsMenu(false);
                            }}
                            className="flex items-center justify-between px-3 py-2 text-left hover:bg-zinc-800 text-zinc-300 transition-colors"
                          >
                            <div>
                              <p className="font-medium">Auto (Source Original)</p>
                              <p className="text-[10px] text-zinc-500">
                                Native HD streaming via authenticated proxy
                              </p>
                            </div>
                            {selectedQuality === "auto" && (
                              <Check className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                            )}
                          </button>
                        </>
                      )}

                      {/* Subtitles Submenu */}
                      {settingsTab === "subtitles" && (
                        <>
                          <div className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800">
                            <button
                              onClick={() => setSettingsTab("main")}
                              className="text-zinc-400 hover:text-white"
                            >
                              ←
                            </button>
                            <span className="text-[11px] font-semibold text-zinc-200">
                              Captions & Subtitles
                            </span>
                          </div>
                          {subtitleTracks.length === 0 ? (
                            <div className="p-3 text-[11px] text-zinc-500">
                              No subtitles configured for this lecture. Subtitles (.vtt files) can be uploaded in the Curriculum Editor.
                            </div>
                          ) : (
                            <>
                              <button
                                onClick={() => {
                                  setSubtitlesEnabled(false);
                                  if (videoRef.current?.textTracks) {
                                    for (let i = 0; i < videoRef.current.textTracks.length; i++) {
                                      videoRef.current.textTracks[i].mode = "hidden";
                                    }
                                  }
                                  setShowSettingsMenu(false);
                                }}
                                className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors"
                              >
                                <span>Off</span>
                                {!subtitlesEnabled && (
                                  <Check className="w-3.5 h-3.5 text-violet-400" />
                                )}
                              </button>
                              {subtitleTracks.map((tr) => (
                                <button
                                  key={tr.id}
                                  onClick={() => {
                                    setSubtitlesEnabled(true);
                                    if (videoRef.current?.textTracks) {
                                      for (let i = 0; i < videoRef.current.textTracks.length; i++) {
                                        videoRef.current.textTracks[i].mode = "showing";
                                      }
                                    }
                                    setShowSettingsMenu(false);
                                  }}
                                  className="flex items-center justify-between px-3 py-1.5 text-left hover:bg-zinc-800 text-zinc-300 transition-colors"
                                >
                                  <span>{tr.title}</span>
                                  {subtitlesEnabled && (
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
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg transition-colors hidden sm:block"
                  title="Picture in Picture"
                >
                  <Tv className="w-4 h-4" />
                </button>

                {/* Fullscreen */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg transition-colors"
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

      {/* 3. Resume Prompt Overlay ("Pick up where you left off") */}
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
    </div>
  );
}
