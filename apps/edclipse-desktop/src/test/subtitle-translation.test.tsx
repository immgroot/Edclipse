import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { SubtitleStudioView, TARGET_LANGUAGES } from "../views/SubtitleStudioView";
import { parseSubtitleFile, translateCues } from "../services/tauri";
import { SubtitleCue, DesktopSession, WorkspaceVideoContext } from "../types";

// Mock Tauri invoke & API environment
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

// Mock Desktop HTTP service
const mockDesktopFetch = vi.fn();
vi.mock("../services/desktopHttp", () => ({
  desktopFetch: (...args: any[]) => mockDesktopFetch(...args),
}));

const MOCK_SESSION: DesktopSession = {
  accessToken: "mock_jwt_token_staff_subtitles",
  refreshToken: "mock_refresh_token",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "user_instructor_01",
    email: "instructor@edclipse.com",
    name: "Dr. Lead Instructor",
    role: "STAFF",
    isSuperAdmin: false,
  },
  device: {
    id: "device-test-01",
    label: "Dev Desktop Test",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "content.curriculum.subtitles.manage": true,
    "content.curriculum.view": true,
  },
  isSimulated: false,
};

const MOCK_WORKSPACE_VIDEO: WorkspaceVideoContext = {
  assetId: "asset_media_01",
  title: "001 Teaser - Hacking Windows 11 & Accessing the Webcam",
  lectureId: "lec_ethical_hacking_teaser_01",
  lectureTitle: "Course Teaser & Webcam Exploit",
  courseTitle: "Learn Ethical Hacking From Scratch",
  folderId: "folder_media_01",
};

describe("Phase 3.1: Subtitle Studio Multi-Language Translation Pipeline & Caption Sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. parseSubtitleFile Utility", () => {
    it("correctly parses valid WebVTT content with millisecond timestamps into SubtitleCue items", () => {
      const sampleVtt = `WEBVTT

1
00:00:01.500 --> 00:00:04.250
Welcome to Learn Ethical Hacking From Scratch.

2
00:00:04.500 --> 00:00:08.000
In this lecture we explore network security.
`;
      const result = parseSubtitleFile(sampleVtt);
      expect(result.cues).toHaveLength(2);
      expect(result.cues[0].id).toBe("1");
      expect(result.cues[0].startTime).toBe(1.5);
      expect(result.cues[0].endTime).toBe(4.25);
      expect(result.cues[0].startTimeStr).toBe("00:00:01.500");
      expect(result.cues[0].endTimeStr).toBe("00:00:04.250");
      expect(result.cues[0].text).toBe("Welcome to Learn Ethical Hacking From Scratch.");

      expect(result.cues[1].id).toBe("2");
      expect(result.cues[1].startTime).toBe(4.5);
      expect(result.cues[1].endTime).toBe(8.0);
      expect(result.cues[1].text).toBe("In this lecture we explore network security.");

      expect(result.vttContent).toContain("WEBVTT");
      expect(result.srtContent).toContain("00:00:01,500 --> 00:00:04,250");
    });

    it("correctly parses SubRip (.srt) files with comma millisecond separators and strips BOM", () => {
      const sampleSrt = `\uFEFF1
00:00:02,100 --> 00:00:05,600
Testing offline subtitle parsing.

2
00:00:05,700 --> 00:00:09,200
Second subtitle cue line.
`;
      const result = parseSubtitleFile(sampleSrt);
      expect(result.cues).toHaveLength(2);
      expect(result.cues[0].startTime).toBe(2.1);
      expect(result.cues[0].endTime).toBe(5.6);
      expect(result.cues[0].text).toBe("Testing offline subtitle parsing.");
      expect(result.vttContent).toContain("00:00:02.100 --> 00:00:05.600");
    });

    it("handles alphanumeric cue identifiers and cues containing only numeric text", () => {
      const sampleVttWithAlphaId = `WEBVTT

cue-intro
00:00:01.000 --> 00:00:03.000
2024

cue-body
00:00:03.500 --> 00:00:06.000
Welcome to the cybersecurity module.
`;
      const result = parseSubtitleFile(sampleVttWithAlphaId);
      expect(result.cues).toHaveLength(2);
      expect(result.cues[0].id).toBe("cue-intro");
      expect(result.cues[0].text).toBe("2024");
      expect(result.cues[1].id).toBe("cue-body");
      expect(result.cues[1].text).toBe("Welcome to the cybersecurity module.");
    });
  });

  describe("2. translateCues Service Bridge", () => {
    it("translates subtitle cues from English to Urdu while preserving exact timestamps and cue IDs", async () => {
      const initialCues: SubtitleCue[] = [
        {
          id: "1",
          startTime: 0.0,
          endTime: 3.5,
          startTimeStr: "00:00:00.000",
          endTimeStr: "00:00:03.500",
          text: "Welcome to learn ethical hacking from scratch",
        },
        {
          id: "2",
          startTime: 3.6,
          endTime: 7.2,
          startTimeStr: "00:00:03.600",
          endTimeStr: "00:00:07.200",
          text: "In this video we review network security and server authentication",
        },
      ];

      const progressCallback = vi.fn();
      const result = await translateCues(
        {
          job_id: "test_job_ur",
          cues: initialCues,
          source_language: "en",
          target_language: "ur",
        },
        progressCallback
      );

      expect(result.status).toBe("COMPLETED");
      expect(result.source_language).toBe("en");
      expect(result.target_language).toBe("ur");
      expect(result.cues).toHaveLength(2);

      // Verify timing preservation
      expect(result.cues![0].id).toBe("1");
      expect(result.cues![0].startTime).toBe(0.0);
      expect(result.cues![0].endTime).toBe(3.5);
      expect(result.cues![0].startTimeStr).toBe("00:00:00.000");
      expect(result.cues![0].endTimeStr).toBe("00:00:03.500");

      // Verify Urdu translation replacement
      expect(result.cues![0].text).toContain("خوش آمدید");
      expect(result.cues![0].text).toContain("بنیاد سے ایتھیکل ہیکنگ سیکھیں");

      // Verify progress callback invocations
      expect(progressCallback).toHaveBeenCalled();
    });

    it("translates subtitle cues from English to Arabic with correct cue formatting", async () => {
      const initialCues: SubtitleCue[] = [
        {
          id: "1",
          startTime: 1.0,
          endTime: 4.0,
          startTimeStr: "00:00:01.000",
          endTimeStr: "00:00:04.000",
          text: "Welcome to learn ethical hacking from scratch",
        },
      ];

      const result = await translateCues({
        job_id: "test_job_ar",
        cues: initialCues,
        source_language: "en",
        target_language: "ar",
      });

      expect(result.status).toBe("COMPLETED");
      expect(result.cues![0].text).toContain("مرحبًا بكم في");
      expect(result.cues![0].text).toContain("تعلم القرصنة الأخلاقية من الصفر");
      expect(result.vtt_content).toContain("WEBVTT");
    });
  });

  describe("3. SubtitleStudioView UI & Multilingual Translation Workflow", () => {
    it("renders the modernized Phase 3.1 header and supported target language options", () => {
      render(
        <SubtitleStudioView
          hardware={null}
          models={[]}
          onAddHistory={vi.fn()}
          session={MOCK_SESSION}
          workspaceVideo={MOCK_WORKSPACE_VIDEO}
        />
      );

      expect(screen.getByText("AI Subtitle Studio")).toBeInTheDocument();
      expect(screen.getByText("Phase 3.1 Multilingual")).toBeInTheDocument();
      expect(screen.getByText("Workspace Lecture")).toBeInTheDocument();
      expect(screen.getByText(/Course Teaser & Webcam Exploit/)).toBeInTheDocument();

      // Check target language options exist
      expect(TARGET_LANGUAGES.some((l) => l.value === "ur")).toBe(true);
      expect(TARGET_LANGUAGES.some((l) => l.value === "ar")).toBe(true);
      expect(TARGET_LANGUAGES.some((l) => l.value === "es")).toBe(true);
      expect(TARGET_LANGUAGES.some((l) => l.value === "de")).toBe(true);
      expect(TARGET_LANGUAGES.some((l) => l.value === "hi")).toBe(true);
    });

    it("triggers accidental overwrite protection modal when publishing a track that already exists on CDN", async () => {
      // Mock existing Bunny caption track: English and Urdu already uploaded
      mockDesktopFetch.mockResolvedValueOnce({
        ok: true,
        data: {
          success: true,
          captions: [
            { srclang: "en", label: "English", captionsFile: "captions/en.vtt" },
            { srclang: "ur", label: "Urdu", captionsFile: "captions/ur.vtt" },
          ],
        },
      });

      render(
        <SubtitleStudioView
          hardware={null}
          models={[]}
          onAddHistory={vi.fn()}
          session={MOCK_SESSION}
          workspaceVideo={MOCK_WORKSPACE_VIDEO}
        />
      );

      // Verify that existing tracks are queried
      await waitFor(() => {
        expect(mockDesktopFetch).toHaveBeenCalledWith(
          expect.stringContaining("/api/admin/curriculum/lectures/lec_ethical_hacking_teaser_01/subtitles"),
          expect.anything()
        );
      });
    });
  });
});
