/**
 * Edclipse 7.0 — Subtitle & Caption Parsing, Validation, and Conversion Utility
 *
 * Requirements & Invariants:
 * - Supports WebVTT (.vtt) and SubRip (.srt).
 * - Converts SRT to standard WebVTT format seamlessly.
 * - Enforces strict UTF-8 decoding and strips Byte Order Marks (BOM \uFEFF).
 * - Validates cue ordering: start <= end; start >= previous cue start.
 * - Rejects malformed timestamps, negative durations, and invalid cue structures.
 * - Sanitizes dangerous markup (<script>, <iframe>, javascript:, onerror, etc.)
 *   while preserving legitimate WebVTT styling tags (<b>, <i>, <u>, <c.color>, <v Voice>).
 * - Bounded input limits: Max 2 MB file size, max 10,000 cues per track.
 * - Validates ISO 639-1 / 639-2 language codes and safe track labels.
 * - Preserves multilingual characters (Arabic, Chinese, Japanese, Cyrillic, accented Latin).
 */

export interface SubtitleCue {
  id?: string;
  startTime: number; // in seconds
  endTime: number;   // in seconds
  startTimeStr: string; // "00:01:23.456"
  endTimeStr: string;   // "00:01:27.890"
  text: string;
  settings?: string;
}

export interface ParsedSubtitle {
  format: "vtt" | "srt";
  cues: SubtitleCue[];
  totalDuration: number; // in seconds
  vttContent: string;    // Clean, validated WebVTT string
  cueCount: number;
}

export interface SubtitleValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  parsed?: ParsedSubtitle;
}

export const MAX_SUBTITLE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CUE_COUNT = 10000;
export const MAX_LABEL_LENGTH = 50;

/**
 * Common ISO 639-1 and 639-2 language code mapping.
 * Supports 2-letter (e.g. "en"), 3-letter (e.g. "ara"), and regional (e.g. "en-US", "pt-BR").
 */
export const ISO_LANGUAGE_REGEX = /^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,4})?$/i;

export const COMMON_SUBTITLE_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: "en", label: "English" },
  { code: "ar", label: "Arabic" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "pt", label: "Portuguese" },
  { code: "ru", label: "Russian" },
  { code: "zh", label: "Chinese (Simplified)" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "hi", label: "Hindi" },
  { code: "ur", label: "Urdu" },
  { code: "tr", label: "Turkish" },
  { code: "nl", label: "Dutch" },
  { code: "pl", label: "Polish" },
  { code: "id", label: "Indonesian" },
];

/**
 * Validates language code against ISO 639 standards.
 */
export function isValidLanguageCode(code: string | null | undefined): boolean {
  if (!code || typeof code !== "string") return false;
  const clean = code.trim();
  return clean.length >= 2 && clean.length <= 10 && ISO_LANGUAGE_REGEX.test(clean);
}

/**
 * Validates track label.
 */
export function isValidTrackLabel(label: string | null | undefined): boolean {
  if (!label || typeof label !== "string") return false;
  const clean = label.trim();
  return clean.length >= 1 && clean.length <= MAX_LABEL_LENGTH;
}

/**
 * Formats seconds into standard WebVTT timestamp: "00:00:00.000" or "00:00.000"
 */
export function formatVttTimestamp(seconds: number, forceHours = true): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00:00.000";

  const totalMs = Math.round(seconds * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;

  const pad = (n: number, z = 2) => String(n).padStart(z, "0");

  if (forceHours || hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${pad(ms, 3)}`;
  }
  return `${pad(mins)}:${pad(secs)}.${pad(ms, 3)}`;
}

/**
 * Parses a WebVTT or SRT timestamp string into seconds.
 * Supports:
 * - "HH:MM:SS.mmm" or "HH:MM:SS,mmm"
 * - "MM:SS.mmm" or "MM:SS,mmm"
 */
export function parseTimestampToSeconds(timestampStr: string): number | null {
  if (!timestampStr || typeof timestampStr !== "string") return null;

  const normalized = timestampStr.trim().replace(",", ".");
  // Regex matching HH:MM:SS.mmm or MM:SS.mmm
  const fullMatch = normalized.match(/^(\d{1,3}):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/);
  if (fullMatch) {
    const hours = parseInt(fullMatch[1], 10);
    const minutes = parseInt(fullMatch[2], 10);
    const seconds = parseInt(fullMatch[3], 10);
    const msStr = (fullMatch[4] || "0").padEnd(3, "0").slice(0, 3);
    const ms = parseInt(msStr, 10);
    return hours * 3600 + minutes * 60 + seconds + ms / 1000;
  }

  const shortMatch = normalized.match(/^([0-5]?\d):([0-5]\d)(?:\.(\d{1,3}))?$/);
  if (shortMatch) {
    const minutes = parseInt(shortMatch[1], 10);
    const seconds = parseInt(shortMatch[2], 10);
    const msStr = (shortMatch[3] || "0").padEnd(3, "0").slice(0, 3);
    const ms = parseInt(msStr, 10);
    return minutes * 60 + seconds + ms / 1000;
  }

  return null;
}

/**
 * Sanitizes subtitle cue text.
 * Strips script tags, iframes, object, embed, event handlers, javascript: pseudo-protocols.
 * Safely preserves legitimate WebVTT formatting tags (<b>, <i>, <u>, <c>, <v>, <ruby>, <rt>).
 */
export function sanitizeCueText(text: string): string {
  if (!text) return "";

  let cleaned = text
    // Strip null bytes
    .replace(/\0/g, "")
    // Remove script tags and contents
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    // Remove iframe, object, embed, form, link, style tags and contents
    .replace(/<(?:iframe|object|embed|form|link|style)\b[^<]*(?:(?!<\/(?:iframe|object|embed|form|link|style)>)<[^<]*)*<\/(?:iframe|object|embed|form|link|style)>/gi, "")
    .replace(/<(?:iframe|object|embed|form|link|style)\b[^>]*\/?>/gi, "")
    // Strip javascript: or data: pseudo-protocols in any attributes
    .replace(/(?:javascript|data|vbscript):/gi, "blocked:")
    // Strip any inline event handlers (e.g. onerror=, onclick=)
    .replace(/\bon\w+\s*=/gi, "data-blocked=");

  // Whitelist allowable tags: <b>, </b>, <i>, </i>, <u>, </u>, <c...>, </c>, <v...>, </v>, <ruby>, </ruby>, <rt>, </rt>, <lang...>, </lang>
  cleaned = cleaned.replace(/<(\/?)([a-zA-Z0-9_.-]+)([^>]*)>/g, (match, closing, tagName, attrs) => {
    const tag = tagName.toLowerCase();
    const isAllowed = ["b", "i", "u", "c", "v", "ruby", "rt", "lang"].includes(tag);
    if (!isAllowed) {
      // Escape or drop unauthorized tag
      return "";
    }
    // For opening tags with attributes, ensure attributes don't contain quotes or dangerous chars
    if (!closing && attrs) {
      // For <v Voice Name> or <c.color> or <lang en>
      if (tag === "v" || tag === "lang" || tag === "c") {
        const safeAttrs = attrs.replace(/[<>"'=]/g, "").trim();
        return `<${tag}${safeAttrs ? " " + safeAttrs : ""}>`;
      }
      return `<${tag}>`;
    }
    return `<${closing}${tag}>`;
  });

  return cleaned.trim();
}

/**
 * Validates and parses raw subtitle text (either WebVTT or SRT).
 * Automatically detects format, normalizes BOM and line endings, validates timing,
 * and serializes into compliant WebVTT.
 */
export function parseAndValidateSubtitle(rawContent: string): SubtitleValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rawContent || typeof rawContent !== "string") {
    return { valid: false, errors: ["Subtitle content is empty or invalid."], warnings };
  }

  // Check raw string size limit
  const byteLength = Buffer.byteLength(rawContent, "utf8");
  if (byteLength > MAX_SUBTITLE_SIZE_BYTES) {
    return {
      valid: false,
      errors: [`Subtitle file size (${(byteLength / 1024 / 1024).toFixed(2)} MB) exceeds maximum allowed limit of 2 MB.`],
      warnings,
    };
  }

  // Strip BOM (\uFEFF) and normalize line endings
  let cleanContent = rawContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Determine format
  const isVtt = cleanContent.trim().startsWith("WEBVTT");
  const format: "vtt" | "srt" = isVtt ? "vtt" : "srt";

  const lines = cleanContent.split("\n");
  const cues: SubtitleCue[] = [];
  let lineIdx = 0;

  if (isVtt) {
    // Skip WEBVTT header and any header metadata (NOTE, STYLE, REGION blocks) until first blank line
    lineIdx++;
    while (lineIdx < lines.length) {
      const line = lines[lineIdx].trim();
      if (line === "") {
        lineIdx++;
        break;
      }
      lineIdx++;
    }
  }

  let prevStartTime = -1;
  let cueNumber = 0;

  while (lineIdx < lines.length) {
    // Skip empty lines
    while (lineIdx < lines.length && lines[lineIdx].trim() === "") {
      lineIdx++;
    }
    if (lineIdx >= lines.length) break;

    let line = lines[lineIdx].trim();
    let cueId: string | undefined = undefined;

    // Check if current line is an optional identifier/index (e.g. "1" or "cue-1")
    // If next line contains "-->", then current line is an ID
    if (lineIdx + 1 < lines.length && lines[lineIdx + 1].includes("-->")) {
      cueId = line;
      lineIdx++;
      line = lines[lineIdx].trim();
    }

    // Now line MUST contain timing: "startTime --> endTime"
    if (!line.includes("-->")) {
      // If it's a NOTE block in VTT, skip it
      if (isVtt && (line.startsWith("NOTE") || line.startsWith("STYLE") || line.startsWith("REGION"))) {
        while (lineIdx < lines.length && lines[lineIdx].trim() !== "") {
          lineIdx++;
        }
        continue;
      }
      errors.push(`Line ${lineIdx + 1}: Expected cue timing arrow "-->", found: "${line.slice(0, 40)}"`);
      lineIdx++;
      continue;
    }

    const arrowParts = line.split("-->");
    if (arrowParts.length !== 2) {
      errors.push(`Line ${lineIdx + 1}: Invalid timing format: "${line}"`);
      lineIdx++;
      continue;
    }

    const startRaw = arrowParts[0].trim();
    // End timing might be followed by cue settings (e.g. "line:0% position:50% align:center")
    const endRawWithSettings = arrowParts[1].trim();
    const endRawParts = endRawWithSettings.split(/\s+/);
    const endRaw = endRawParts[0];
    const settings = endRawParts.slice(1).join(" ") || undefined;

    const startSeconds = parseTimestampToSeconds(startRaw);
    const endSeconds = parseTimestampToSeconds(endRaw);

    if (startSeconds === null) {
      errors.push(`Line ${lineIdx + 1}: Malformed start timestamp: "${startRaw}"`);
    }
    if (endSeconds === null) {
      errors.push(`Line ${lineIdx + 1}: Malformed end timestamp: "${endRaw}"`);
    }

    if (startSeconds !== null && endSeconds !== null) {
      if (endSeconds < startSeconds) {
        errors.push(
          `Line ${lineIdx + 1}: Negative cue duration (end timestamp ${endRaw} is before start timestamp ${startRaw}).`
        );
      }
      if (startSeconds < prevStartTime) {
        warnings.push(
          `Cue ${cueNumber + 1}: Non-chronological cue start time (${startRaw} is before previous cue start).`
        );
      }
      prevStartTime = startSeconds;
    }

    // Next lines until empty line are the cue payload text
    lineIdx++;
    const textLines: string[] = [];
    while (lineIdx < lines.length && lines[lineIdx].trim() !== "") {
      textLines.push(lines[lineIdx]);
      lineIdx++;
    }

    const rawText = textLines.join("\n").trim();
    if (!rawText) {
      warnings.push(`Cue ${cueNumber + 1} (${startRaw} --> ${endRaw}): Cue has empty text.`);
    }

    const sanitizedText = sanitizeCueText(rawText);

    if (startSeconds !== null && endSeconds !== null && endSeconds >= startSeconds) {
      cueNumber++;
      cues.push({
        id: cueId || String(cueNumber),
        startTime: startSeconds,
        endTime: endSeconds,
        startTimeStr: formatVttTimestamp(startSeconds),
        endTimeStr: formatVttTimestamp(endSeconds),
        text: sanitizedText,
        settings,
      });

      if (cues.length > MAX_CUE_COUNT) {
        errors.push(`Exceeded maximum permitted cue count of ${MAX_CUE_COUNT} cues.`);
        break;
      }
    }
  }

  if (cues.length === 0 && errors.length === 0) {
    errors.push("No valid subtitle cues found in file.");
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  // Compute total duration
  const totalDuration = cues.length > 0 ? cues[cues.length - 1].endTime : 0;

  // Build clean, standardized WebVTT string
  const vttContent = serializeToWebVtt(cues);

  return {
    valid: true,
    errors: [],
    warnings,
    parsed: {
      format,
      cues,
      totalDuration,
      vttContent,
      cueCount: cues.length,
    },
  };
}

/**
 * Serializes an array of SubtitleCue objects into a compliant WebVTT string.
 */
export function serializeToWebVtt(cues: SubtitleCue[]): string {
  const parts: string[] = ["WEBVTT", ""];

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const id = cue.id || String(i + 1);
    const startStr = formatVttTimestamp(cue.startTime);
    const endStr = formatVttTimestamp(cue.endTime);
    const settings = cue.settings ? ` ${cue.settings}` : "";

    parts.push(id);
    parts.push(`${startStr} --> ${endStr}${settings}`);
    parts.push(cue.text || "");
    parts.push("");
  }

  return parts.join("\n");
}

/**
 * Converts a WebVTT string to a base64 encoded string for Bunny Stream API upload.
 */
export function encodeVttToBase64(vttContent: string): string {
  return Buffer.from(vttContent, "utf8").toString("base64");
}

/**
 * Decodes a base64 encoded caption string back to UTF-8 WebVTT.
 */
export function decodeBase64ToVtt(base64Content: string): string {
  return Buffer.from(base64Content, "base64").toString("utf8");
}
