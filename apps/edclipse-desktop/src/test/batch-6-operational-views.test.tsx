import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ActivityView } from "../views/ActivityView";
import { ModelManagerView } from "../views/ModelManagerView";
import { LocalHistoryView } from "../views/LocalHistoryView";
import { SubtitleQueueView } from "../views/SubtitleQueueView";
import { RoadmapView } from "../views/RoadmapView";
import { SettingsView } from "../views/SettingsView";
import {
  DesktopSession,
  HistoryEntry,
  WhisperModelItem,
  AppSettings,
} from "../types";

vi.mock("../services/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/tauri")>();
  return {
    ...actual,
    exportSubtitles: vi.fn().mockResolvedValue("C:\\Users\\test\\export.vtt"),
    openPathInExplorer: vi.fn(),
    saveSettings: vi.fn().mockResolvedValue(true),
    addHistoryEntry: vi.fn(),
  };
});

vi.mock("../services/desktopEnvironment", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/desktopEnvironment")>();
  return {
    ...actual,
    checkServerConnectivity: vi.fn().mockResolvedValue({ state: "ONLINE", latencyMs: 25 }),
    getCurrentEnvironment: vi.fn().mockReturnValue("development"),
    setCurrentEnvironment: vi.fn(),
  };
});

describe("Phase 2.8 Batch 6: Modernized Operational Views (Stage 2 Extension)", () => {
  const mockSession: DesktopSession = {
    accessToken: "mock-token-123",
    refreshToken: "mock-refresh-456",
    expiresAt: Date.now() + 3600000,
    user: {
      id: "usr_admin_1",
      name: "Omar Founder",
      email: "founder@edclipse.org",
      role: "FOUNDER",
      isSuperAdmin: true,
    },
    capabilities: {
      "platform.users.view": true,
      "support.tickets.view": true,
      "commerce.payments.view": true,
      "staff.roster.view": true,
    },
    device: {
      id: "dev_ws_01",
      label: "Workstation-Primary",
      status: "ACTIVE",
      registeredAt: "2026-10-22T10:00:00Z",
      lastSeenAt: "2026-10-22T12:00:00Z",
    },
  };

  const mockHistory: HistoryEntry[] = [
    {
      id: "job_001",
      timestamp: "2026-10-22T11:00:00Z",
      filename: "01_NextJS_Streaming.mp4",
      file_size_mb: 145.2,
      duration_seconds: 720,
      model_used: "small",
      device_used: "CUDA (RTX 5080)",
      language_detected: "en",
      segment_count: 88,
      elapsed_seconds: 18.4,
    },
    {
      id: "job_002",
      timestamp: "2026-10-22T11:30:00Z",
      filename: "02_Postgres_Pessimistic_Locking.mp4",
      file_size_mb: 210.5,
      duration_seconds: 940,
      model_used: "medium",
      device_used: "CPU (int8)",
      language_detected: "en",
      segment_count: 124,
      elapsed_seconds: 45.2,
    },
  ];

  const mockModels: WhisperModelItem[] = [
    {
      name: "tiny",
      size_mb: 75,
      actual_size_mb: 74.6,
      vram_req_mb: 500,
      speed: "10x",
      is_installed: true,
      description: "Ultra-fast testing model",
    },
    {
      name: "small",
      size_mb: 466,
      actual_size_mb: 463.7,
      vram_req_mb: 2000,
      speed: "4x",
      is_installed: true,
      description: "Default production model for general lectures",
    },
    {
      name: "large-v3",
      size_mb: 3100,
      actual_size_mb: 0,
      vram_req_mb: 8000,
      speed: "1x",
      is_installed: false,
      description: "Maximum accuracy multi-lingual model",
    },
  ];

  const mockSettings: AppSettings = {
    default_model: "small",
    default_device: "auto",
    default_compute_type: "default",
    cpu_thread_limit: 8,
    default_export_format: "vtt",
    theme: "dark",
    enable_gpu: true,
    auto_scroll_cues: true,
    environment: "development",
  };

  describe("ActivityView Component (Stream & Ledger Modes)", () => {
    it("renders page header and operational stream by default", () => {
      render(
        <ActivityView
          session={mockSession}
          history={mockHistory}
          onNavigateStudio={vi.fn()}
        />
      );

      expect(screen.getByText("Operational Activity Stream")).toBeInTheDocument();
      expect(screen.getByText("Real-Time Feed")).toBeInTheDocument();
      expect(screen.getByText("Staff Desktop Authorization Established")).toBeInTheDocument();
      expect(screen.getByText("Transcription: 01_NextJS_Streaming.mp4")).toBeInTheDocument();
    });

    it("filters activities when category filter pills are clicked", () => {
      render(
        <ActivityView
          session={mockSession}
          history={mockHistory}
          onNavigateStudio={vi.fn()}
        />
      );

      const subtitlePill = screen.getByText(/Subtitles \(/i);
      fireEvent.click(subtitlePill);

      expect(screen.getByText("Transcription: 01_NextJS_Streaming.mp4")).toBeInTheDocument();
      expect(screen.queryByText("Staff Desktop Authorization Established")).not.toBeInTheDocument();
    });

    it("switches to audit ledger table view mode when table button clicked", () => {
      render(
        <ActivityView
          session={mockSession}
          history={mockHistory}
          onNavigateStudio={vi.fn()}
        />
      );

      const tableBtn = screen.getByTitle("Audit Ledger Table View");
      fireEvent.click(tableBtn);

      expect(screen.getByText("Category")).toBeInTheDocument();
      expect(screen.getByText("Operation Description")).toBeInTheDocument();
      expect(screen.getByText("Target Resource")).toBeInTheDocument();
    });

    it("clears and restores activity buffer", () => {
      render(
        <ActivityView
          session={mockSession}
          history={mockHistory}
          onNavigateStudio={vi.fn()}
        />
      );

      const clearBtn = screen.getByText("Clear Buffer");
      fireEvent.click(clearBtn);

      expect(screen.getByText("No Recorded Events")).toBeInTheDocument();

      const restoreBtn = screen.getByText("Restore Buffer");
      fireEvent.click(restoreBtn);

      expect(screen.getByText("Staff Desktop Authorization Established")).toBeInTheDocument();
    });
  });

  describe("ModelManagerView Component", () => {
    it("renders quantized model cards, installed status, and memory gauges", () => {
      render(
        <ModelManagerView
          models={mockModels}
          onRefreshModels={vi.fn()}
          isRefreshing={false}
        />
      );

      expect(screen.getByText("Neural Model Manager")).toBeInTheDocument();
      expect(screen.getByText("tiny")).toBeInTheDocument();
      expect(screen.getByText("small")).toBeInTheDocument();
      expect(screen.getByText("large-v3")).toBeInTheDocument();
      expect(screen.getByText("2")).toBeInTheDocument(); // 2 installed
    });

    it("filters models between ALL, INSTALLED, and AVAILABLE", () => {
      render(
        <ModelManagerView
          models={mockModels}
          onRefreshModels={vi.fn()}
          isRefreshing={false}
        />
      );

      const availablePill = screen.getByText(/Available \(/i);
      fireEvent.click(availablePill);

      expect(screen.getByText("large-v3")).toBeInTheDocument();
      expect(screen.queryByText("tiny")).not.toBeInTheDocument();
      expect(screen.queryByText("small")).not.toBeInTheDocument();
    });

    it("displays inspection feedback when Inspect button is clicked on an installed model", () => {
      render(
        <ModelManagerView
          models={mockModels}
          onRefreshModels={vi.fn()}
          isRefreshing={false}
        />
      );

      const inspectBtns = screen.getAllByText("Inspect");
      fireEvent.click(inspectBtns[0]);

      expect(screen.getByText(/weights verified intact/i)).toBeInTheDocument();
    });
  });

  describe("LocalHistoryView Component", () => {
    it("renders transcription history ledger with KPI cards and records", () => {
      render(
        <LocalHistoryView
          history={mockHistory}
          onClearHistory={vi.fn()}
          onNavigateStudio={vi.fn()}
        />
      );

      expect(screen.getByText("Local Transcription History")).toBeInTheDocument();
      expect(screen.getByText("01_NextJS_Streaming.mp4")).toBeInTheDocument();
      expect(screen.getByText("02_Postgres_Pessimistic_Locking.mp4")).toBeInTheDocument();
    });

    it("filters history by device (CUDA vs CPU)", () => {
      render(
        <LocalHistoryView
          history={mockHistory}
          onClearHistory={vi.fn()}
          onNavigateStudio={vi.fn()}
        />
      );

      const cudaBtn = screen.getByText("CUDA GPU");
      fireEvent.click(cudaBtn);

      expect(screen.getByText("01_NextJS_Streaming.mp4")).toBeInTheDocument();
      expect(screen.queryByText("02_Postgres_Pessimistic_Locking.mp4")).not.toBeInTheDocument();
    });

    it("opens clear history confirmation modal", () => {
      render(
        <LocalHistoryView
          history={mockHistory}
          onClearHistory={vi.fn()}
          onNavigateStudio={vi.fn()}
        />
      );

      const clearBtn = screen.getByText("Clear History");
      fireEvent.click(clearBtn);

      expect(screen.getByText("Clear Local History?")).toBeInTheDocument();
      expect(screen.getByText("Yes, Clear All")).toBeInTheDocument();
    });
  });

  describe("SubtitleQueueView Component", () => {
    it("renders bulk subtitle queue header and KPI statistics", () => {
      render(
        <SubtitleQueueView
          session={mockSession}
          onNavigateStudio={vi.fn()}
          onNavigateCourses={vi.fn()}
        />
      );

      expect(screen.getByText("Bulk AI Subtitle Queue")).toBeInTheDocument();
      expect(screen.getByText("Total Jobs")).toBeInTheDocument();
      expect(screen.getByText("In Progress")).toBeInTheDocument();
      expect(screen.getByText("Completed")).toBeInTheDocument();
    });
  });

  describe("RoadmapView Component", () => {
    it("renders delivery phases D1 through D6 with status badges", () => {
      render(<RoadmapView />);

      expect(screen.getByText("Product Delivery Roadmap")).toBeInTheDocument();
      expect(screen.getByText("Desktop Foundation + Local AI Studio")).toBeInTheDocument();
      expect(screen.getByText("Staff Authentication + Secure API Foundation")).toBeInTheDocument();
      expect(screen.getByText("Platform Administration Console")).toBeInTheDocument();
      expect(screen.getByText("Distributed Multi-Staff AI Worker Network")).toBeInTheDocument();
      expect(screen.getByText("Production Release & Code Signing Hardening")).toBeInTheDocument();
    });
  });

  describe("SettingsView Component", () => {
    it("renders tabs and general appearance options", () => {
      render(
        <SettingsView
          settings={mockSettings}
          onUpdateSettings={vi.fn()}
          session={mockSession}
          onSessionUpdate={vi.fn()}
        />
      );

      expect(screen.getByText("Application Settings")).toBeInTheDocument();
      expect(screen.getByText("General & Appearance")).toBeInTheDocument();
      expect(screen.getByText("Account & Connection")).toBeInTheDocument();
      expect(screen.getByText("Storage & Cloud Integrations")).toBeInTheDocument();
    });

    it("switches to Account & Connection tab on click", () => {
      render(
        <SettingsView
          settings={mockSettings}
          onUpdateSettings={vi.fn()}
          session={mockSession}
          onSessionUpdate={vi.fn()}
        />
      );

      const connectionTab = screen.getByText("Account & Connection");
      fireEvent.click(connectionTab);

      expect(screen.getByText("Server Connection & Status")).toBeInTheDocument();
      expect(screen.getByText("Local Cache & Storage Management")).toBeInTheDocument();
    });
  });
});
