import { describe, it, expect, vi, beforeEach } from "vitest";
import { match83Alias, checkLibraryDuplicates } from "../services/desktopImporter";
import { DesktopSession, ScannedCoursePackage } from "../types";
import * as videoService from "../services/desktopVideo";

describe("Smart Course Importer (desktopImporter)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("match83Alias", () => {
    it("correctly matches valid DOS 8.3 alias with full disk filename", () => {
      expect(
        match83Alias("004 Gathering Info - Whois Lookup.mp4", "004GAT~1.MP4")
      ).toBe(true);

      expect(
        match83Alias("012 Nmap Network Scanning Techniques.mp4", "012NMAP~1.mp4")
      ).toBe(true);

      expect(
        match83Alias("001 Introduction.mp4", "001intro~1")
      ).toBe(true);
    });

    it("rejects alias when lecture numbers do not match", () => {
      expect(
        match83Alias("005 Gathering Info - Whois Lookup.mp4", "004GAT~1.MP4")
      ).toBe(false);
    });

    it("rejects alias when first word stem does not match", () => {
      expect(
        match83Alias("004 Port Scanning Techniques.mp4", "004GAT~1.MP4")
      ).toBe(false);
    });

    it("returns false for non-8.3 format bunny titles", () => {
      expect(
        match83Alias("004 Gathering Info.mp4", "004 Gathering Info.mp4")
      ).toBe(false);

      expect(
        match83Alias("Lecture 1.mp4", "RandomTitle.mp4")
      ).toBe(false);
    });
  });

  describe("checkLibraryDuplicates", () => {
    const mockPackage: ScannedCoursePackage = {
      root_path: "C:\\Courses\\Ethical-Hacking",
      course_title: "Ethical Hacking Masterclass",
      total_sections: 1,
      total_lectures: 4,
      total_resources: 0,
      total_size_bytes: 1024000,
      total_duration_seconds: 1200,
      warnings: [],
      sections: [
        {
          name: "01-introduction",
          clean_title: "Introduction to Hacking",
          section_index: 1,
          relative_path: "01-introduction",
          absolute_path: "C:\\Courses\\Ethical-Hacking\\01-introduction",
          section_resources: [],
          lectures: [
            {
              name: "001 Course Overview.mp4",
              clean_title: "Course Overview",
              lecture_index: 1,
              relative_path: "01-introduction\\001 Course Overview.mp4",
              absolute_path: "C:\\Courses\\Ethical-Hacking\\01-introduction\\001 Course Overview.mp4",
              file_size_bytes: 500000,
              duration_seconds: 300,
              extension: ".mp4",
              resources: [],
            },
            {
              name: "002 Setting Up Kali Linux.mp4",
              clean_title: "Setting Up Kali Linux",
              lecture_index: 2,
              relative_path: "01-introduction\\002 Setting Up Kali Linux.mp4",
              absolute_path: "C:\\Courses\\Ethical-Hacking\\01-introduction\\002 Setting Up Kali Linux.mp4",
              file_size_bytes: 500000,
              duration_seconds: 600,
              extension: ".mp4",
              resources: [],
            },
            {
              name: "003 Lab Environment Setup.mp4",
              clean_title: "Lab Environment Setup",
              lecture_index: 3,
              relative_path: "01-introduction\\003 Lab Environment Setup.mp4",
              absolute_path: "C:\\Courses\\Ethical-Hacking\\01-introduction\\003 Lab Environment Setup.mp4",
              file_size_bytes: 500000,
              duration_seconds: 400,
              extension: ".mp4",
              resources: [],
            },
            {
              name: "004 Unmatched Brand New Lecture.mp4",
              clean_title: "Unmatched Brand New Lecture",
              lecture_index: 4,
              relative_path: "01-introduction\\004 Unmatched Brand New Lecture.mp4",
              absolute_path: "C:\\Courses\\Ethical-Hacking\\01-introduction\\004 Unmatched Brand New Lecture.mp4",
              file_size_bytes: 500000,
              duration_seconds: 250,
              extension: ".mp4",
              resources: [],
            },
          ],
        },
      ],
    };

    it("generates deterministic VERIFIED matches in simulated session mode", async () => {
      const simulatedSession: DesktopSession = {
        accessToken: "sim-token",
        refreshToken: "sim-refresh",
        user: { id: "sim-1", email: "sim@edclipse.com", name: "Sim User", role: "ADMIN", isSuperAdmin: true },
        device: { id: "d1", label: "Dev 1", status: "ACTIVE", registeredAt: "2026-10-17T00:00:00Z", lastSeenAt: "2026-10-17T00:00:00Z" },
        capabilities: { "*": true },
        expiresAt: Date.now() + 3600000,
        isSimulated: true,
      };

      const result = await checkLibraryDuplicates(mockPackage, simulatedSession);

      expect(result.matches.length).toBe(4);
      result.matches.forEach((m) => {
        expect(m.classification).toBe("VERIFIED");
        expect(m.matchedVideoId).toContain("9b936528-76fa-49d6-b8cb-");
      });
      expect(result.updatedPkg.sections[0].lectures[0].status).toBe("matched");
    });

    it("accurately classifies VERIFIED, PROBABLE, CONFLICT, and UNMATCHED from live library items", async () => {
      const liveSession: DesktopSession = {
        accessToken: "live-token",
        refreshToken: "live-refresh",
        user: { id: "staff-1", email: "staff@edclipse.com", name: "Staff Engineer", role: "ADMIN", isSuperAdmin: true },
        device: { id: "d2", label: "Dev 2", status: "ACTIVE", registeredAt: "2026-10-17T00:00:00Z", lastSeenAt: "2026-10-17T00:00:00Z" },
        capabilities: { "content.curriculum.view": true },
        expiresAt: Date.now() + 3600000,
        isSimulated: false,
      };

      // Mock fetchVideoLibrary response
      vi.spyOn(videoService, "fetchVideoLibrary").mockResolvedValue({
        success: true,
        items: [
          // 001 Course Overview - exact duration diff 1s <= 3s -> VERIFIED
          {
            id: "vid-001",
            title: "001 Course Overview",
            length: 301,
            views: 10,
            dateUploaded: "2026-10-17T00:00:00Z",
            status: "READY",
            rawStatusCode: 3,
            thumbnailUrl: "",
            availableResolutions: [],
            width: 1920,
            height: 1080,
            storageSize: 1000,
            hasMP4Fallback: true,
            assignedLectures: [],
            isAssigned: false,
            assignedCount: 0,
          },
          // 002 Setting Up Kali Linux - duration diff 6s (> 3s and <= 10s) -> PROBABLE
          {
            id: "vid-002",
            title: "002 Setting Up Kali Linux",
            length: 606,
            views: 5,
            dateUploaded: "2026-10-17T00:00:00Z",
            status: "READY",
            rawStatusCode: 3,
            thumbnailUrl: "",
            availableResolutions: [],
            width: 1920,
            height: 1080,
            storageSize: 1000,
            hasMP4Fallback: true,
            assignedLectures: [],
            isAssigned: false,
            assignedCount: 0,
          },
          // 003 Lab Environment Setup - duration diff 20s (> 10s) -> CONFLICT
          {
            id: "vid-003",
            title: "003 Lab Environment Setup",
            length: 420,
            views: 2,
            dateUploaded: "2026-10-17T00:00:00Z",
            status: "READY",
            rawStatusCode: 3,
            thumbnailUrl: "",
            availableResolutions: [],
            width: 1920,
            height: 1080,
            storageSize: 1000,
            hasMP4Fallback: true,
            assignedLectures: [],
            isAssigned: false,
            assignedCount: 0,
          },
        ],
        totalItems: 3,
        currentPage: 1,
        itemsPerPage: 100,
      });

      const { matches, updatedPkg } = await checkLibraryDuplicates(mockPackage, liveSession);

      expect(matches.length).toBe(3);

      const m1 = matches.find((m) => m.matchedVideoId === "vid-001");
      expect(m1?.classification).toBe("VERIFIED");
      expect(m1?.durDiff).toBe(1);

      const m2 = matches.find((m) => m.matchedVideoId === "vid-002");
      expect(m2?.classification).toBe("PROBABLE");
      expect(m2?.durDiff).toBe(6);

      const m3 = matches.find((m) => m.matchedVideoId === "vid-003");
      expect(m3?.classification).toBe("CONFLICT");
      expect(m3?.durDiff).toBe(20);

      // Verify lecture status in updatedPkg
      const lectures = updatedPkg.sections[0].lectures;
      expect(lectures[0].status).toBe("matched");
      expect(lectures[0].matchClassification).toBe("VERIFIED");

      expect(lectures[1].status).toBe("pending");
      expect(lectures[1].matchClassification).toBe("PROBABLE");

      expect(lectures[2].status).toBe("pending");
      expect(lectures[2].matchClassification).toBe("CONFLICT");

      // 4th lecture was unmatched
      expect(lectures[3].status).toBe("pending");
      expect(lectures[3].matchClassification).toBe("UNMATCHED");
      expect(lectures[3].matchedBunnyVideoId).toBeUndefined();
    });
  });
});
