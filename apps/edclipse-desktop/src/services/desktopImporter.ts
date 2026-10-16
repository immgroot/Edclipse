/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — SMART COURSE IMPORTER SERVICE (D3.5)
 * ============================================================================
 *
 * Provides end-to-end orchestration for transforming an existing Windows course folder
 * into a structured Edclipse course, including:
 * 1. Native folder browsing and recursive scanning with natural numeric sorting.
 * 2. Deduplication check against live Bunny Stream Library 763761.
 * 3. Resumable TUS video upload queue with bounded concurrency.
 * 4. Local standby tracking for non-video resources.
 * 5. Server-authoritative draft curriculum and workspace generation.
 */

import {
  DesktopSession,
  ScannedCoursePackage,
  CourseImportJobProgress,
} from "../types";
import { pickCourseFolder, scanCourseDirectory } from "./tauri";
import { fetchVideoLibrary } from "./desktopVideo";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch } from "./desktopHttp";

export interface DuplicateMatch {
  lecturePath: string;
  lectureTitle: string;
  matchedVideoId: string;
  matchedTitle: string;
  confidence: number;
  classification: "VERIFIED" | "PROBABLE" | "CONFLICT" | "UNMATCHED";
  localDuration?: number | null;
  bunnyDuration?: number;
  durDiff?: number;
  matchType?: string;
  reason?: string;
}

export interface ImportOptions {
  packageData: ScannedCoursePackage;
  session: DesktopSession;
  useMatchedVideos?: boolean;
  onProgress?: (progress: CourseImportJobProgress) => void;
  signal?: AbortSignal;
}

/**
 * Triggers native Windows folder picker dialog.
 */
export async function browseCourseFolder(): Promise<string | null> {
  return await pickCourseFolder();
}

/**
 * Scans local folder and naturally sorts all sections, lectures, and resources.
 */
export async function scanFolder(dirPath: string): Promise<ScannedCoursePackage> {
  return await scanCourseDirectory(dirPath);
}

/**
 * Normalizes title for fuzzy comparison.
 */
function normalizeTitle(t: string): string {
  return t
    .toLowerCase()
    .replace(/\.[^/.]+$/, "") // strip extension
    .replace(/^(\d+[\s\.\-_]+)+/, "") // strip leading numbers
    .replace(/[^a-z0-9]/g, "") // strip non-alphanumeric
    .trim();
}

/**
 * Matches Windows DOS 8.3 short filename aliases created during legacy upload.
 * Example: 004GAT~1.MP4 matches "004 Gathering Info - Whois Lookup.mp4"
 */
export function match83Alias(diskFilename: string, bunnyTitle: string): boolean {
  const bTitle = bunnyTitle.trim().toLowerCase();
  const match83 = bTitle.match(/^(\d{1,4})([a-z0-9]{1,5})~\d+(\.mp4)?$/i);
  if (!match83) return false;

  const bunnyNum = parseInt(match83[1], 10);
  const bunnyStem = match83[2].toLowerCase();

  const dTitle = diskFilename.trim().toLowerCase();
  const matchDisk = dTitle.match(/^(\d{1,4})[\s\.\-_]+([a-z0-9]+)/i);
  if (!matchDisk) return false;

  const diskNum = parseInt(matchDisk[1], 10);
  const diskFirstWord = matchDisk[2].toLowerCase();

  return bunnyNum === diskNum && diskFirstWord.startsWith(bunnyStem);
}

function extractLeadingNumber(t: string): number | null {
  const m = t.trim().match(/^(\d{1,4})/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Checks candidate video lectures against live Bunny Stream Library 763761.
 * Multi-factor verification: compares normalized title, DOS 8.3 alias, leading number,
 * and exact video duration seconds.
 */
export async function checkLibraryDuplicates(
  coursePkg: ScannedCoursePackage,
  session: DesktopSession
): Promise<{ matches: DuplicateMatch[]; updatedPkg: ScannedCoursePackage }> {
  const matches: DuplicateMatch[] = [];
  try {
    const existingVideos: any[] = [];

    // Fetch all pages of live library if not simulated
    if (!session.isSimulated) {
      let currentPage = 1;
      let totalItems = 0;
      do {
        const libRes = await fetchVideoLibrary({ page: currentPage, itemsPerPage: 100 }, session);
        if (libRes?.items && Array.isArray(libRes.items)) {
          existingVideos.push(...libRes.items);
        }
        totalItems = libRes?.totalItems || existingVideos.length;
        currentPage++;
      } while (existingVideos.length < totalItems && currentPage <= 100);
    } else {
      // If in simulated/demo mode, provide deterministic verified matches for the scanned package
      const updatedPkg: ScannedCoursePackage = JSON.parse(JSON.stringify(coursePkg));
      let lecCounter = 1;
      for (const section of updatedPkg.sections) {
        for (const lecture of section.lectures) {
          const fakeGuid = `9b936528-76fa-49d6-b8cb-${lecCounter.toString(16).padStart(12, "0")}`;
          const dur = lecture.duration_seconds || 300;
          lecture.status = "matched";
          lecture.matchedBunnyVideoId = fakeGuid;
          lecture.matchClassification = "VERIFIED";
          lecture.matchReason = "Exact title & duration verified (<=1s delta)";
          lecture.matchedBunnyTitle = lecture.clean_title;
          lecture.matchedBunnyDuration = dur;

          matches.push({
            lecturePath: lecture.absolute_path,
            lectureTitle: lecture.clean_title,
            matchedTitle: lecture.clean_title,
            matchedVideoId: fakeGuid,
            matchType: "EXACT_NORM_TITLE",
            classification: "VERIFIED",
            localDuration: dur,
            bunnyDuration: dur,
            durDiff: 0,
            confidence: 100,
            reason: "Exact title & duration verified (<=1s delta)",
          });
          lecCounter++;
        }
      }
      return { matches, updatedPkg };
    }

    // Clone package to decorate with match status
    const updatedPkg: ScannedCoursePackage = JSON.parse(JSON.stringify(coursePkg));
    const matchedVideoIds = new Set<string>();

    for (const section of updatedPkg.sections) {
      for (const lecture of section.lectures) {
        const normLec = normalizeTitle(lecture.clean_title);
        const leadingNum = extractLeadingNumber(lecture.name || lecture.clean_title);
        const localDur = lecture.duration_seconds ?? null;

        let candidate: any = null;
        let matchType: string = "NONE";

        // Pass 1: Exact normalized title match AND matching leading number
        candidate = existingVideos.find((v) => {
          if (matchedVideoIds.has(v.id)) return false;
          const bNorm = normalizeTitle(v.title);
          const bNum = extractLeadingNumber(v.title);
          const numMatch = leadingNum === null || bNum === null || leadingNum === bNum;
          return bNorm.length >= 3 && bNorm === normLec && numMatch;
        });
        if (candidate) matchType = "EXACT_NORM_TITLE";

        // Pass 2: Exact normalized title match loose (ignoring leading number)
        if (!candidate) {
          candidate = existingVideos.find((v) => {
            if (matchedVideoIds.has(v.id)) return false;
            const bNorm = normalizeTitle(v.title);
            return bNorm.length >= 4 && bNorm === normLec;
          });
          if (candidate) matchType = "EXACT_NORM_TITLE_LOOSE";
        }

        // Pass 3: Windows DOS 8.3 short filename alias match (e.g. 004GAT~1.MP4 -> 004 Gathering Info)
        if (!candidate) {
          const aliasCandidates = existingVideos.filter((v) => {
            if (matchedVideoIds.has(v.id)) return false;
            return match83Alias(lecture.name || lecture.clean_title, v.title);
          });
          if (aliasCandidates.length === 1) {
            candidate = aliasCandidates[0];
            matchType = "8.3_ALIAS";
          } else if (aliasCandidates.length > 1) {
            if (localDur !== null) {
              aliasCandidates.sort((a, b) => {
                const diffA = Math.abs((a.length || 0) - localDur);
                const diffB = Math.abs((b.length || 0) - localDur);
                return diffA - diffB;
              });
            }
            candidate = aliasCandidates[0];
            matchType = "8.3_ALIAS_MULTI";
          }
        }

        // Pass 4: Substring match WITH duration validation (durDiff <= 5s) and leading number matching
        if (!candidate) {
          candidate = existingVideos.find((v) => {
            if (matchedVideoIds.has(v.id)) return false;
            const bNorm = normalizeTitle(v.title);
            const bNum = extractLeadingNumber(v.title);
            const numMatch = leadingNum === null || bNum === null || leadingNum === bNum;
            if (!numMatch) return false;
            const subMatch = bNorm.length >= 6 && (bNorm.includes(normLec) || normLec.includes(bNorm));
            if (!subMatch) return false;
            if (localDur !== null && v.length) {
              return Math.abs(localDur - v.length) <= 5;
            }
            return false;
          });
          if (candidate) matchType = "SUBSTRING_WITH_DURATION";
        }

        if (candidate) {
          matchedVideoIds.add(candidate.id);
          const bunnyDur = candidate.length || 0;
          const durDiff = localDur !== null ? Math.abs(localDur - bunnyDur) : 999;

          let classification: "VERIFIED" | "PROBABLE" | "CONFLICT" | "UNMATCHED" = "VERIFIED";
          let reason = `Matched via ${matchType}. Duration delta: ${durDiff}s (Local: ${localDur ?? "?"}s, Bunny: ${bunnyDur}s)`;

          if (durDiff > 10) {
            classification = "CONFLICT";
            reason = `Significant duration mismatch: Local=${localDur ?? "?"}s vs Bunny=${bunnyDur}s (diff=${durDiff}s)`;
          } else if (durDiff > 3) {
            classification = "PROBABLE";
            reason = `Slight duration deviation: Local=${localDur ?? "?"}s vs Bunny=${bunnyDur}s (diff=${durDiff}s)`;
          }

          lecture.matchClassification = classification;
          lecture.matchReason = reason;
          lecture.matchedBunnyVideoId = candidate.id;
          lecture.matchedBunnyTitle = candidate.title;
          lecture.matchedBunnyDuration = bunnyDur;

          if (!lecture.duration_seconds && bunnyDur) {
            lecture.duration_seconds = bunnyDur;
          }

          if (classification === "VERIFIED") {
            lecture.status = "matched";
          } else {
            lecture.status = "pending";
          }

          matches.push({
            lecturePath: lecture.relative_path,
            lectureTitle: lecture.clean_title,
            matchedVideoId: candidate.id,
            matchedTitle: candidate.title,
            confidence: classification === "VERIFIED" ? 0.98 : 0.6,
            classification,
            localDuration: localDur,
            bunnyDuration: bunnyDur,
            durDiff,
            matchType,
            reason,
          });
        } else {
          lecture.status = "pending";
          lecture.matchClassification = "UNMATCHED";
          lecture.matchReason = "No matching title or 8.3 alias found in Bunny library";
        }
      }
    }

    return { matches, updatedPkg };
  } catch (err) {
    console.warn("Failed to check duplicate candidates in Bunny Library:", err);
    return { matches: [], updatedPkg: coursePkg };
  }
}

/**
 * Submits the course structure to the backend after uploads/matches are ready.
 * Includes idempotencyKey to support safe retries without duplicating sections/lectures.
 */
export async function submitImportedCourseToBackend(
  coursePkg: ScannedCoursePackage,
  session: DesktopSession,
  status: "DRAFT" | "PUBLISHED" = "DRAFT",
  idempotencyKey?: string
) {
  const serverUrl = getServerUrl();
  const endpoint = `${serverUrl}/api/desktop/courses/import`;

  const key =
    idempotencyKey ||
    `import_${coursePkg.course_title.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;

  const activeSections = coursePkg.sections
    .filter((sec) => !sec.excluded)
    .map((sec, sIdx) => ({
      title: sec.clean_title,
      sortOrder: sec.section_index || sIdx + 1,
      lectures: sec.lectures
        .filter((lec) => !lec.excluded && lec.status !== "skipped")
        .map((lec, lIdx) => ({
          title: lec.clean_title,
          sortOrder: lec.lecture_index || lIdx + 1,
          bunnyVideoId: lec.status === "matched" ? (lec.matchedBunnyVideoId || null) : null,
          durationSeconds: lec.duration_seconds || null,
          resources: (lec.resources || []).map((res) => ({
            name: res.name,
            type: res.resource_type,
            fileSize: res.file_size_bytes,
            providerRef: `local://standby/${encodeURIComponent(res.name)}`,
          })),
        })),
      resources: (sec.section_resources || []).map((res) => ({
        name: res.name,
        type: res.resource_type,
        fileSize: res.file_size_bytes,
        providerRef: `local://standby/${encodeURIComponent(res.name)}`,
      })),
    }))
    .filter((sec) => sec.lectures.length > 0 || sec.resources.length > 0);

  const payload = {
    idempotencyKey: key,
    title: coursePkg.course_title,
    status,
    sections: activeSections,
  };

  const res = await desktopFetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: payload,
  });

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        `HTTP 404: The Course Import endpoint (/api/desktop/courses/import) is not reachable on server (${getServerUrl()}). Please verify server URL and authentication status.`
      );
    }
    const errText = res.data?.error || `Server responded with status ${res.status}`;
    throw new Error(errText);
  }

  return res.data;
}

/**
 * Exports verified course structure and duplicate match manifest to local JSON file.
 */
export async function exportCourseManifestFile(coursePkg: ScannedCoursePackage): Promise<string> {
  const { exportSubtitles } = await import("./tauri");
  const defaultName = `${(coursePkg.course_title || "course")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .toLowerCase()}_manifest.json`;
  const content = JSON.stringify(coursePkg, null, 2);
  return await exportSubtitles(defaultName, content, "json");
}

