/**
 * Converts SubRip (.srt) subtitles text into compliant WebVTT format for native HTML5 video playback.
 */
export function srtToVtt(srtContent: string): string {
  if (!srtContent || typeof srtContent !== "string") {
    return "WEBVTT\n\n";
  }

  // Normalize line endings to \n and strip UTF-8 BOM
  let cleaned = srtContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Replace SRT timestamp comma with WebVTT dot:
  // e.g. 00:01:20,000 --> 00:01:23,450  =>  00:01:20.000 --> 00:01:23.450
  cleaned = cleaned.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    "$1.$2 --> $3.$4"
  );

  // If timestamp has no hours (e.g. 00:20,000 --> 00:24,000), handle:
  cleaned = cleaned.replace(
    /(\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}),(\d{3})/g,
    "00:$1.$2 --> 00:$3.$4"
  );

  // If already starts with WEBVTT, return cleaned
  if (cleaned.trimStart().startsWith("WEBVTT")) {
    return cleaned;
  }

  return `WEBVTT\n\n${cleaned.trim()}\n`;
}
