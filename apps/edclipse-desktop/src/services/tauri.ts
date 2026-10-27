/**
 * Edclipse 7.0 Desktop — Tauri IPC Client Bridge & Local Service Layer
 */

import {
  AppSettings,
  HistoryEntry,
  HardwareInfo,
  SubtitleCue,
  TranscribeProgressEvent,
  TranscribeRequest,
  TranscribeResult,
  TranslateCuesRequest,
  TranslateProgressEvent,
  TranslateCuesResult,
  WhisperModelItem,
  ScannedCoursePackage,
  SubtitleBatchJob,
  ImporterQueueState,
} from "../types";
import { LECTURE_SEGMENTS, LECTURE_VTT, LECTURE_SRT } from "./lectureBenchmarkData";

// Detect if running inside Tauri webview
export const isTauriEnvironment = (): boolean => {
  return typeof window !== "undefined" && Boolean((window as any).__TAURI_INTERNALS__);
};

// Fallback Hardware Info for Web Preview / Mock Testing
const FALLBACK_HARDWARE: HardwareInfo = {
  os: "Windows-11-10.0.26300-SP0",
  python_version: "3.12.14",
  ctranslate2_version: "4.8.3",
  cpu_model: "AMD Ryzen 9 9950X3D 16-Core Processor",
  cpu_logical_cores: 32,
  supported_cpu_types: ["float32", "int8", "int8_float32"],
  gpu_detected: true,
  gpu_name: "NVIDIA GeForce RTX 5080",
  gpu_vram_total_mb: 16303,
  gpu_vram_free_mb: 14502,
  gpu_driver_version: "617.42",
  gpu_cuda_version: "13.4",
  supported_cuda_types: ["bfloat16", "float16", "float32", "int8", "int8_float16"],
  gpu_compatible: true,
  gpu_verified: true,
};

const FALLBACK_MODELS: WhisperModelItem[] = [
  {
    name: "tiny",
    size_mb: 75,
    actual_size_mb: 74.6,
    vram_req_mb: 500,
    speed: "10x",
    description: "Ultra-fast preview, lowest resource footprint",
    is_installed: true,
  },
  {
    name: "base",
    size_mb: 145,
    actual_size_mb: 0,
    vram_req_mb: 1000,
    speed: "7x",
    description: "Fast balanced model for quick drafts",
    is_installed: false,
  },
  {
    name: "small",
    size_mb: 485,
    actual_size_mb: 0,
    vram_req_mb: 2000,
    speed: "4x",
    description: "Recommended daily driver for lecture transcripts",
    is_installed: false,
  },
  {
    name: "medium",
    size_mb: 1500,
    actual_size_mb: 0,
    vram_req_mb: 4000,
    speed: "2x",
    description: "High accuracy for technical & accented speech",
    is_installed: false,
  },
  {
    name: "large-v3",
    size_mb: 3100,
    actual_size_mb: 0,
    vram_req_mb: 8000,
    speed: "1x",
    description: "State-of-the-art maximum accuracy across 99+ languages",
    is_installed: false,
  },
];

export async function probeHardware(): Promise<HardwareInfo> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<HardwareInfo>("probe_hardware");
  }
  // Simulated delay for UI realism in browser dev mode
  await new Promise((r) => setTimeout(r, 400));
  return FALLBACK_HARDWARE;
}

export async function listModels(): Promise<WhisperModelItem[]> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<WhisperModelItem[]>("list_models");
  }
  await new Promise((r) => setTimeout(r, 200));
  return FALLBACK_MODELS;
}

export async function transcribeMedia(
  request: TranscribeRequest,
  onProgress?: (progress: TranscribeProgressEvent) => void
): Promise<TranscribeResult> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");

    const unlisten = onProgress
      ? await listen<TranscribeProgressEvent>("transcribe-progress", (event) => {
          onProgress(event.payload);
        })
      : null;

    try {
      const result = await invoke<TranscribeResult>("transcribe_media", { request });
      return result;
    } finally {
      if (unlisten) unlisten();
    }
  }

  // Simulated browser development mode mock
  if (onProgress) {
    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "EXTRACTING_AUDIO",
      progress_pct: 10,
      message: "Probing container and extracting 16kHz mono audio via FFmpeg...",
    });
    await new Promise((r) => setTimeout(r, 800));

    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "LOADING_MODEL",
      progress_pct: 30,
      message: `Loading Faster-Whisper '${request.model}' on ${request.device.toUpperCase()}...`,
    });
    await new Promise((r) => setTimeout(r, 900));

    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "TRANSCRIBING",
      progress_pct: 65,
      latest_text: "Welcome to the Edclipse desktop control center.",
    });
    await new Promise((r) => setTimeout(r, 1200));

    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "FORMATTING",
      progress_pct: 95,
      message: "Generating WebVTT and SubRip subtitle tracks...",
    });
    await new Promise((r) => setTimeout(r, 500));
  }

  if (request.input_path.includes("001 Teaser") || request.input_path.includes("lecture") || request.input_path.includes("Teaser")) {
    return {
      job_id: request.job_id,
      status: "COMPLETED",
      elapsed_seconds: 7.14,
      detected_language: "en",
      language_probability: 0.992,
      duration_seconds: 440.58,
      segments_count: LECTURE_SEGMENTS.length,
      segments: LECTURE_SEGMENTS as SubtitleCue[],
      vtt_content: LECTURE_VTT,
      srt_content: LECTURE_SRT,
    };
  }

  const vtt = `WEBVTT\n\n1\n00:00:00.000 --> 00:00:05.000\nWelcome to the Edclipse desktop control center and local AI subtitle studio.\n\n2\n00:00:05.100 --> 00:00:09.500\nAccelerated neural speech transcription running on your local workstation.\n`;
  const srt = `1\n00:00:00,000 --> 00:00:05,000\nWelcome to the Edclipse desktop control center and local AI subtitle studio.\n\n2\n00:00:05,100 --> 00:00:09,500\nAccelerated neural speech transcription running on your local workstation.\n`;

  return {
    job_id: request.job_id,
    status: "COMPLETED",
    elapsed_seconds: 3.4,
    detected_language: "en",
    language_probability: 0.99,
    duration_seconds: 9.5,
    segments_count: 2,
    segments: [
      {
        id: "1",
        startTime: 0.0,
        endTime: 5.0,
        startTimeStr: "00:00:00.000",
        endTimeStr: "00:00:05.000",
        text: "Welcome to the Edclipse desktop control center and local AI subtitle studio.",
      },
      {
        id: "2",
        startTime: 5.1,
        endTime: 9.5,
        startTimeStr: "00:00:05.100",
        endTimeStr: "00:00:09.500",
        text: "Accelerated neural speech transcription running on your local workstation.",
      },
    ],
    vtt_content: vtt,
    srt_content: srt,
  };
}



export function formatVttTimestamp(seconds: number): string {
  const totalMs = Math.round(seconds * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms.toString().padStart(3, "0")}`;
}

export function formatSrtTimestamp(seconds: number): string {
  const totalMs = Math.round(seconds * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")},${ms.toString().padStart(3, "0")}`;
}

export async function translateCues(
  request: TranslateCuesRequest,
  onProgress?: (progress: TranslateProgressEvent) => void
): Promise<TranslateCuesResult> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");

    const unlisten = onProgress
      ? await listen<TranslateProgressEvent>("translate-progress", (event) => {
          onProgress(event.payload);
        })
      : null;

    try {
      const result = await invoke<TranslateCuesResult>("translate_cues", { request });
      return result;
    } finally {
      if (unlisten) unlisten();
    }
  }

  // Simulated browser development mode mock
  if (onProgress) {
    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "INITIALIZING_TRANSLATOR",
      progress_pct: 10,
      message: `Initializing neural translation engine from '${request.source_language}' to '${request.target_language}'...`,
    });
    await new Promise((r) => setTimeout(r, 400));

    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "TRANSLATING_CUES",
      progress_pct: 60,
      cues_translated: Math.floor(request.cues.length / 2),
      total_cues: request.cues.length,
      latest_translated_text: "Neural translation in progress...",
    });
    await new Promise((r) => setTimeout(r, 600));

    onProgress({
      type: "progress",
      job_id: request.job_id,
      stage: "PACKAGING_OUTPUT",
      progress_pct: 95,
      message: "Packaging WebVTT and SubRip translated tracks...",
    });
    await new Promise((r) => setTimeout(r, 300));
  }

  // Offline translation dictionary for browser mock
  const translatedCues: SubtitleCue[] = request.cues.map((c, i) => {
    let transText = c.text;
    if (request.target_language === "ur") {
      transText = c.text
        .replace(/welcome to/gi, "خوش آمدید")
        .replace(/learn ethical hacking from scratch/gi, "بنیاد سے ایتھیکل ہیکنگ سیکھیں")
        .replace(/lecture/gi, "لیکچر")
        .replace(/video/gi, "ویڈیو")
        .replace(/security/gi, "سیکیورٹی");
      if (transText === c.text) transText = `[اردو] ${c.text}`;
    } else if (request.target_language === "ar") {
      transText = c.text
        .replace(/welcome to/gi, "مرحبًا بكم في")
        .replace(/learn ethical hacking from scratch/gi, "تعلم القرصنة الأخلاقية من الصفر")
        .replace(/lecture/gi, "المحاضرة")
        .replace(/video/gi, "الفيديو")
        .replace(/security/gi, "الأمان");
      if (transText === c.text) transText = `[عربي] ${c.text}`;
    } else if (request.target_language === "es") {
      transText = c.text
        .replace(/welcome to/gi, "bienvenido a")
        .replace(/learn ethical hacking from scratch/gi, "aprende hacking ético desde cero")
        .replace(/lecture/gi, "clase")
        .replace(/video/gi, "video")
        .replace(/security/gi, "seguridad");
      if (transText === c.text) transText = `[Español] ${c.text}`;
    } else if (request.target_language === "fr") {
      transText = c.text
        .replace(/welcome to/gi, "bienvenue dans")
        .replace(/learn ethical hacking from scratch/gi, "apprenez le hacking éthique de zéro")
        .replace(/lecture/gi, "cours")
        .replace(/video/gi, "vidéo")
        .replace(/security/gi, "sécurité");
      if (transText === c.text) transText = `[Français] ${c.text}`;
    } else if (request.target_language === "de") {
      transText = c.text
        .replace(/welcome to/gi, "willkommen zu")
        .replace(/learn ethical hacking from scratch/gi, "Ethisches Hacken von Grund auf lernen")
        .replace(/lecture/gi, "Vorlesung")
        .replace(/video/gi, "Video")
        .replace(/security/gi, "Sicherheit");
      if (transText === c.text) transText = `[Deutsch] ${c.text}`;
    } else if (request.target_language === "hi") {
      transText = c.text
        .replace(/welcome to/gi, "में आपका स्वागत है")
        .replace(/learn ethical hacking from scratch/gi, "शुरुआत से एथिकल हैकिंग सीखें")
        .replace(/lecture/gi, "व्याख्यान")
        .replace(/video/gi, "वीडियो")
        .replace(/security/gi, "सुरक्षा");
      if (transText === c.text) transText = `[हिन्दी] ${c.text}`;
    } else {
      transText = `[${request.target_language.toUpperCase()}] ${c.text}`;
    }

    return {
      id: c.id || String(i + 1),
      startTime: c.startTime,
      endTime: c.endTime,
      startTimeStr: c.startTimeStr,
      endTimeStr: c.endTimeStr,
      text: transText,
    };
  });

  const vttLines = ["WEBVTT", ""];
  const srtLines: string[] = [];
  translatedCues.forEach((c, idx) => {
    vttLines.push(String(idx + 1));
    vttLines.push(`${c.startTimeStr} --> ${c.endTimeStr}`);
    vttLines.push(c.text);
    vttLines.push("");

    srtLines.push(String(idx + 1));
    srtLines.push(`${formatSrtTimestamp(c.startTime)} --> ${formatSrtTimestamp(c.endTime)}`);
    srtLines.push(c.text);
    srtLines.push("");
  });

  return {
    job_id: request.job_id,
    status: "COMPLETED",
    source_language: request.source_language,
    target_language: request.target_language,
    elapsed_seconds: 1.25,
    cues: translatedCues,
    vtt_content: vttLines.join("\n"),
    srt_content: srtLines.join("\n"),
  };
}

export function parseSubtitleFile(rawContent: string): { cues: SubtitleCue[]; vttContent: string; srtContent: string } {
  const clean = rawContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = clean.split("\n");
  const cues: SubtitleCue[] = [];

  const timeRegex = /(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})/;

  let currentCue: Partial<SubtitleCue> | null = null;
  let textLines: string[] = [];
  let cueCounter = 1;

  function parseTime(hours: string | undefined, mins: string, secs: string, ms: string): number {
    const h = hours ? parseInt(hours, 10) : 0;
    const m = parseInt(mins, 10);
    const s = parseInt(secs, 10);
    const milli = parseInt(ms, 10);
    return h * 3600 + m * 60 + s + milli / 1000;
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "WEBVTT" || line.startsWith("NOTE") || line.startsWith("STYLE")) {
      continue;
    }

    const match = line.match(timeRegex);
    if (match) {
      if (currentCue && textLines.length > 0) {
        currentCue.text = textLines.join(" ");
        cues.push(currentCue as SubtitleCue);
        textLines = [];
      }

      const startTime = parseTime(match[1], match[2], match[3], match[4]);
      const endTime = parseTime(match[5], match[6], match[7], match[8]);

      // Look back for optional cue identifier line (supports both numeric and alphanumeric IDs)
      let cueId = String(cueCounter++);
      if (i > 0 && lines[i - 1].trim() !== "" && !timeRegex.test(lines[i - 1].trim()) && !lines[i - 1].trim().startsWith("WEBVTT")) {
        cueId = lines[i - 1].trim();
      }

      currentCue = {
        id: cueId,
        startTime,
        endTime,
        startTimeStr: formatVttTimestamp(startTime),
        endTimeStr: formatVttTimestamp(endTime),
      };
    } else if (currentCue) {
      if (line === "") {
        if (textLines.length > 0) {
          currentCue.text = textLines.join(" ");
          cues.push(currentCue as SubtitleCue);
          currentCue = null;
          textLines = [];
        }
      } else {
        // Any non-empty line after the timestamp line is part of the cue text
        textLines.push(line);
      }
    }
  }

  if (currentCue && textLines.length > 0) {
    currentCue.text = textLines.join(" ");
    cues.push(currentCue as SubtitleCue);
  }

  const vttLines = ["WEBVTT", ""];
  const srtLines: string[] = [];
  cues.forEach((c, idx) => {
    vttLines.push(String(idx + 1));
    vttLines.push(`${c.startTimeStr} --> ${c.endTimeStr}`);
    vttLines.push(c.text);
    vttLines.push("");

    srtLines.push(String(idx + 1));
    srtLines.push(`${formatSrtTimestamp(c.startTime)} --> ${formatSrtTimestamp(c.endTime)}`);
    srtLines.push(c.text);
    srtLines.push("");
  });

  return {
    cues,
    vttContent: vttLines.join("\n"),
    srtContent: srtLines.join("\n"),
  };
}

export async function cancelTranscription(jobId: string): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("cancel_transcription", { jobId });
  }
}

export async function pickSaveSubtitleFile(
  defaultName: string,
  format: "vtt" | "srt" | "json" = "vtt"
): Promise<string | null> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    let filter = "WebVTT Subtitles (*.vtt)|*.vtt|All Files (*.*)|*.*";
    if (format === "srt") {
      filter = "SubRip Subtitles (*.srt)|*.srt|All Files (*.*)|*.*";
    } else if (format === "json") {
      filter = "JSON Course Manifest (*.json)|*.json|All Files (*.*)|*.*";
    }
    return await invoke<string | null>("save_file_picker", { defaultName, filter });
  }
  return null;
}

export async function openPathInExplorer(targetPath: string): Promise<boolean> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<boolean>("open_in_file_explorer", { targetPath });
  }
  return false;
}

export async function exportSubtitles(
  targetPath: string,
  content: string,
  format: "vtt" | "srt" | "json" = "vtt"
): Promise<string> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");

    // If only filename was passed, prompt user with native Windows Save As dialog
    let finalPath = targetPath;
    if (!targetPath.includes("/") && !targetPath.includes("\\")) {
      const chosen = await pickSaveSubtitleFile(targetPath, format);
      if (!chosen) {
        throw new Error("Export cancelled by user.");
      }
      finalPath = chosen;
    }

    return await invoke<string>("export_subtitles", { targetPath: finalPath, content });
  }

  // Browser download fallback
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = targetPath.split(/[/\\]/).pop() || "subtitles.vtt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return targetPath;
}

export async function loadSettings(): Promise<AppSettings> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<AppSettings>("load_settings");
  }
  const stored = localStorage.getItem("edclipse_desktop_settings");
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {}
  }
  return {
    default_model: "tiny",
    default_device: "auto",
    default_compute_type: "default",
    cpu_thread_limit: 8,
    default_export_format: "vtt",
    theme: "dark",
    enable_gpu: true,
    auto_scroll_cues: true,
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_settings", { settings });
    return;
  }
  localStorage.setItem("edclipse_desktop_settings", JSON.stringify(settings));
}

export async function loadHistory(): Promise<HistoryEntry[]> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<HistoryEntry[]>("load_history");
  }
  const stored = localStorage.getItem("edclipse_desktop_history");
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {}
  }
  return [];
}

export async function addHistoryEntry(entry: HistoryEntry): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("add_history_entry", { entry });
    return;
  }
  const current = await loadHistory();
  current.unshift(entry);
  localStorage.setItem("edclipse_desktop_history", JSON.stringify(current.slice(0, 100)));
}

export async function clearHistory(): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("clear_history");
    return;
  }
  localStorage.removeItem("edclipse_desktop_history");
}

export async function loadSubtitleQueue(): Promise<SubtitleBatchJob[]> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const raw = await invoke<any>("load_subtitle_queue");
    return Array.isArray(raw) ? raw : [];
  }
  const stored = localStorage.getItem("edclipse_desktop_subtitle_queue");
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {}
  }
  return [];
}

export async function saveSubtitleQueue(jobs: SubtitleBatchJob[]): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_subtitle_queue", { queue: jobs });
    return;
  }
  localStorage.setItem("edclipse_desktop_subtitle_queue", JSON.stringify(jobs));
}

export async function clearSubtitleQueue(): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("clear_subtitle_queue");
    return;
  }
  localStorage.removeItem("edclipse_desktop_subtitle_queue");
}

export async function loadImporterQueue(userId: string): Promise<ImporterQueueState> {
  const defaultState: ImporterQueueState = {
    version: 1,
    userId,
    updatedAt: new Date().toISOString(),
    items: [],
  };

  if (!userId) return defaultState;

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const raw = await invoke<any>("load_importer_queue", { userId });
      if (raw && typeof raw === "object" && Array.isArray(raw.items)) {
        return {
          version: typeof raw.version === "number" ? raw.version : 1,
          userId: typeof raw.userId === "string" ? raw.userId : userId,
          updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
          items: raw.items,
        };
      }
    } catch (err) {
      console.warn("[Edclipse Desktop] Failed to load native importer queue:", err);
    }
    return defaultState;
  }

  // Web / Test Fallback
  if (typeof localStorage !== "undefined") {
    const key = `edclipse_importer_queue_${userId}`;
    const stored = localStorage.getItem(key);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed && Array.isArray(parsed.items)) {
          return parsed;
        }
      } catch {}
    }
  }
  return defaultState;
}

export async function saveImporterQueue(userId: string, queueState: ImporterQueueState): Promise<void> {
  if (!userId) return;

  const sanitizedState: ImporterQueueState = {
    version: queueState.version || 1,
    userId,
    updatedAt: new Date().toISOString(),
    items: (queueState.items || []).map((item) => ({
      id: item.id,
      courseTitle: item.courseTitle,
      sectionTitle: item.sectionTitle,
      lectureTitle: item.lectureTitle,
      lectureIndex: item.lectureIndex,
      sectionIndex: item.sectionIndex,
      filePath: item.filePath,
      fileSizeBytes: item.fileSizeBytes,
      fileMtimeMs: item.fileMtimeMs,
      bunnyVideoId: item.bunnyVideoId || null,
      uploadEndpoint: item.uploadEndpoint || null,
      bytesUploaded: item.bytesUploaded || 0,
      progressPct: item.progressPct || 0,
      status: item.status,
      retryCount: item.retryCount || 0,
      maxRetries: item.maxRetries || 5,
      error: item.error || null,
      startedAt: item.startedAt || null,
      completedAt: item.completedAt || null,
      updatedAt: item.updatedAt || new Date().toISOString(),
    })),
  };

  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_importer_queue", { userId, queue: sanitizedState });
    return;
  }

  if (typeof localStorage !== "undefined") {
    const key = `edclipse_importer_queue_${userId}`;
    localStorage.setItem(key, JSON.stringify(sanitizedState));
  }
}

export async function clearImporterQueue(userId: string): Promise<void> {
  if (!userId) return;

  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("clear_importer_queue", { userId });
    return;
  }

  if (typeof localStorage !== "undefined") {
    const key = `edclipse_importer_queue_${userId}`;
    localStorage.removeItem(key);
  }
}


export async function checkDependencies(): Promise<any> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<any>("check_dependencies");
  }
  return {
    python_version: "3.12.14",
    ctranslate2_version: "4.8.3",
    pyav_version: "14.2.0",
    cuda_devices_detected: 1,
    models_dir: "apps/edclipse-desktop/sidecar/models",
  };
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) {
    return `${hrs}:${(mins % 60).toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export async function pickCourseFolder(): Promise<string | null> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<string | null>("pick_course_folder");
  }
  // Browser fallback prompt
  return window.prompt("Enter path to local course directory (e.g. C:\\Courses\\MyCourse):");
}

export async function scanCourseDirectory(dirPath: string): Promise<ScannedCoursePackage> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<ScannedCoursePackage>("scan_course_directory", { dirPath });
  }

  // Web dev mode mock
  return {
    root_path: dirPath,
    course_title: "Mock Course (Web Mode)",
    sections: [
      {
        name: "01 - Introduction",
        clean_title: "Introduction",
        section_index: 1,
        relative_path: "01 - Introduction",
        absolute_path: `${dirPath}\\01 - Introduction`,
        lectures: [
          {
            name: "001 - Welcome & Course Overview.mp4",
            clean_title: "Welcome & Course Overview",
            lecture_index: 1,
            relative_path: "01 - Introduction/001 - Welcome & Course Overview.mp4",
            absolute_path: `${dirPath}\\01 - Introduction\\001 - Welcome & Course Overview.mp4`,
            file_size_bytes: 45000000,
            duration_seconds: 320,
            extension: "mp4",
            resources: [],
          },
        ],
        section_resources: [
          {
            name: "Course_Syllabus.pdf",
            relative_path: "01 - Introduction/Course_Syllabus.pdf",
            absolute_path: `${dirPath}\\01 - Introduction\\Course_Syllabus.pdf`,
            file_size_bytes: 1200000,
            extension: "pdf",
            resource_type: "PDF",
          },
        ],
      },
    ],
    total_sections: 1,
    total_lectures: 1,
    total_resources: 1,
    total_size_bytes: 46200000,
    total_duration_seconds: 320,
    warnings: [],
  };
}

export async function getSampleAudioPath(): Promise<string> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<string>("get_sample_audio_path");
  }
  return "scratch/sample_spoken.wav";
}



export async function minimizeWindow(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().minimize();
    } catch (e) {
      console.warn("Failed to minimize window:", e);
    }
  }
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().toggleMaximize();
    } catch (e) {
      console.warn("Failed to toggle maximize window:", e);
    }
  }
}

export async function closeWindow(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } catch (e) {
      console.warn("Failed to close window:", e);
    }
  }
}
