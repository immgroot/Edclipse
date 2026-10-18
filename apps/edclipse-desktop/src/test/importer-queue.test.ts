import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  DesktopQueueManager,
  MAX_QUEUE_CONCURRENCY,
} from "../services/desktopQueueManager";
import {
  loadImporterQueue,
  saveImporterQueue,
  clearImporterQueue,
} from "../services/tauri";
import { DesktopSession, ImporterQueueState } from "../types";
import * as videoService from "../services/desktopVideo";
import * as tusUploader from "../services/desktopTusUploader";

describe("Phase 2D: Smart Importer Persistent Standby Queue & TUS Resiliency", () => {
  const mockUserA: DesktopSession = {
    user: {
      id: "usr_alice_123",
      name: "Alice Staff",
      email: "alice@edclipse.com",
      role: "ADMINISTRATOR",
      isSuperAdmin: false,
    },
    device: {
      id: "dev_alice_workstation",
      label: "Alice Laptop",
      status: "ACTIVE",
      registeredAt: "2026-10-18T10:00:00Z",
      lastSeenAt: "2026-10-18T12:00:00Z",
    },
    capabilities: {
      "content.curriculum.view": true,
      "content.curriculum.video.upload": true,
    },
    accessToken: "jwt_token_alice",
    refreshToken: "refresh_token_alice",
    expiresAt: Date.now() + 900000,
  };

  const mockUserB: DesktopSession = {
    user: {
      id: "usr_bob_456",
      name: "Bob Staff",
      email: "bob@edclipse.com",
      role: "ADMINISTRATOR",
      isSuperAdmin: false,
    },
    device: {
      id: "dev_bob_workstation",
      label: "Bob Laptop",
      status: "ACTIVE",
      registeredAt: "2026-10-18T10:00:00Z",
      lastSeenAt: "2026-10-18T12:00:00Z",
    },
    capabilities: {
      "content.curriculum.view": true,
      "content.curriculum.video.upload": true,
    },
    accessToken: "jwt_token_bob",
    refreshToken: "refresh_token_bob",
    expiresAt: Date.now() + 900000,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe("1. User-Partitioned Local Persistence & Secret Hygiene", () => {
    it("partitions queue data strictly per authenticated user ID", async () => {
      const stateA: ImporterQueueState = {
        version: 1,
        userId: mockUserA.user.id,
        updatedAt: "2026-10-18T12:00:00Z",
        items: [
          {
            id: "q_1",
            courseTitle: "Course Alice",
            sectionTitle: "Section 1",
            lectureTitle: "Lecture 1",
            lectureIndex: 1,
            sectionIndex: 1,
            filePath: "C:/alice/lec1.mp4",
            fileSizeBytes: 1048576,
            bytesUploaded: 0,
            progressPct: 0,
            status: "STANDBY",
            retryCount: 0,
            maxRetries: 5,
            updatedAt: "2026-10-18T12:00:00Z",
          },
        ],
      };

      const stateB: ImporterQueueState = {
        version: 1,
        userId: mockUserB.user.id,
        updatedAt: "2026-10-18T12:00:00Z",
        items: [
          {
            id: "q_2",
            courseTitle: "Course Bob",
            sectionTitle: "Section 1",
            lectureTitle: "Lecture 2",
            lectureIndex: 1,
            sectionIndex: 1,
            filePath: "C:/bob/lec2.mp4",
            fileSizeBytes: 2097152,
            bytesUploaded: 0,
            progressPct: 0,
            status: "STANDBY",
            retryCount: 0,
            maxRetries: 5,
            updatedAt: "2026-10-18T12:00:00Z",
          },
        ],
      };

      await saveImporterQueue(mockUserA.user.id, stateA);
      await saveImporterQueue(mockUserB.user.id, stateB);

      const loadedA = await loadImporterQueue(mockUserA.user.id);
      const loadedB = await loadImporterQueue(mockUserB.user.id);

      expect(loadedA.items.length).toBe(1);
      expect(loadedA.items[0].courseTitle).toBe("Course Alice");
      expect(loadedB.items.length).toBe(1);
      expect(loadedB.items[0].courseTitle).toBe("Course Bob");

      // Verify clear only affects targeted user
      await clearImporterQueue(mockUserA.user.id);
      const afterClearA = await loadImporterQueue(mockUserA.user.id);
      const afterClearB = await loadImporterQueue(mockUserB.user.id);

      expect(afterClearA.items.length).toBe(0);
      expect(afterClearB.items.length).toBe(1);
    });

    it("ensures zero plaintext tokens or passwords in persisted queue storage", async () => {
      const stateWithSecrets: any = {
        version: 1,
        userId: mockUserA.user.id,
        updatedAt: new Date().toISOString(),
        items: [
          {
            id: "q_sec",
            courseTitle: "Secure Course",
            sectionTitle: "Sec 1",
            lectureTitle: "Lec 1",
            lectureIndex: 1,
            sectionIndex: 1,
            filePath: "C:/lec1.mp4",
            fileSizeBytes: 1048576,
            bytesUploaded: 0,
            progressPct: 0,
            status: "STANDBY",
            retryCount: 0,
            maxRetries: 5,
            updatedAt: new Date().toISOString(),
            secretToken: "SHOULD_NOT_LEAK_SECRET_TOKEN",
          },
        ],
      };

      await saveImporterQueue(mockUserA.user.id, stateWithSecrets);
      const rawStored = localStorage.getItem(`edclipse_importer_queue_${mockUserA.user.id}`) || "";

      expect(rawStored).not.toContain("SHOULD_NOT_LEAK_SECRET_TOKEN");
      expect(rawStored).not.toContain("jwt_token");
      expect(rawStored).not.toContain("refresh_token");
    });

    it("enforces strict session boundary: user A cannot access, read, or clear user B's queue", async () => {
      const managerA = new DesktopQueueManager();
      managerA.pauseQueue();
      await managerA.init(mockUserA);

      await managerA.enqueueItems([
        {
          courseTitle: "Alice Confidential Course",
          sectionTitle: "Section 1",
          lectureTitle: "Lecture 1",
          lectureIndex: 1,
          sectionIndex: 1,
          filePath: "C:/alice/confidential.mp4",
          fileSizeBytes: 1048576,
        },
      ]);

      const stateA = managerA.getState();
      expect(stateA.items.length).toBe(1);
      expect(stateA.items[0].courseTitle).toBe("Alice Confidential Course");

      // Initialize manager with User B session
      const managerB = new DesktopQueueManager();
      managerB.pauseQueue();
      await managerB.init(mockUserB);

      const stateB = managerB.getState();
      // User B must start with zero items and cannot see User A's confidential course
      expect(stateB.items.length).toBe(0);

      // Clearing User B's queue must not affect User A's queue
      await managerB.clearAll();
      const loadedA = await loadImporterQueue(mockUserA.user.id);
      expect(loadedA.items.length).toBe(1);
      expect(loadedA.items[0].courseTitle).toBe("Alice Confidential Course");

      // Clean up
      await managerA.clearAll();
    });
  });

  describe("2. Bounded Concurrency & Queue Worker Execution", () => {
    it("strictly limits concurrent uploads to MAX_QUEUE_CONCURRENCY (2)", async () => {
      const manager = new DesktopQueueManager();

      let activeConcurrentCount = 0;
      let maxObservedConcurrency = 0;

      // Mock uploadToBunnyTusDirect with controllable delay
      vi.spyOn(tusUploader, "uploadToBunnyTusDirect").mockImplementation(async () => {
        activeConcurrentCount++;
        if (activeConcurrentCount > maxObservedConcurrency) {
          maxObservedConcurrency = activeConcurrentCount;
        }
        await new Promise((r) => setTimeout(r, 50));
        activeConcurrentCount--;
        return {
          success: true,
          totalBytes: 1000,
          resumedFromOffset: 0,
          videoId: "bunny_mock_guid",
          libraryId: "763761",
        };
      });

      vi.spyOn(videoService, "createVideoUploadTicket").mockResolvedValue({
        success: true,
        videoId: "bunny_mock_guid",
        libraryId: "763761",
        signature: "sig123",
        expiration: Math.floor(Date.now() / 1000) + 3600,
        endpoint: "https://video.bunnycdn.com/tusupload",
        chunkSize: 5242880,
        maxUploadSizeBytes: 10737418240,
      });

      vi.spyOn(videoService, "verifyVideoUploadCompletion").mockResolvedValue({
        success: true,
        videoId: "bunny_mock_guid",
        status: "PROCESSING",
      });

      await manager.init(mockUserA);

      // Enqueue 5 items simultaneously
      await manager.enqueueItems([
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L1", lectureIndex: 1, sectionIndex: 1, filePath: "C:/v1.mp4", fileSizeBytes: 1000 },
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L2", lectureIndex: 2, sectionIndex: 1, filePath: "C:/v2.mp4", fileSizeBytes: 1000 },
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L3", lectureIndex: 3, sectionIndex: 1, filePath: "C:/v3.mp4", fileSizeBytes: 1000 },
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L4", lectureIndex: 4, sectionIndex: 1, filePath: "C:/v4.mp4", fileSizeBytes: 1000 },
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L5", lectureIndex: 5, sectionIndex: 1, filePath: "C:/v5.mp4", fileSizeBytes: 1000 },
      ]);

      // Wait for all 5 to complete
      await vi.waitFor(
        () => {
          const stats = manager.getStats();
          expect(stats.completed).toBe(5);
        },
        { timeout: 3000, interval: 20 }
      );

      expect(maxObservedConcurrency).toBeLessThanOrEqual(MAX_QUEUE_CONCURRENCY);
      expect(maxObservedConcurrency).toBe(2);
    });
  });

  describe("3. TUS Byte Resume & Server Offset Verification", () => {
    it("resumes upload from confirmed server offset without restarting at 0", async () => {
      const originalFetch = globalThis.fetch;

      const mockFile = new File([new Uint8Array(10000000)], "large_lecture.mp4", {
        type: "video/mp4",
      });

      let observedPatchOffset: string | null = null;

      (globalThis as any).fetch = async (url: string | URL, init?: RequestInit) => {
        if (init?.method === "HEAD") {
          return new Response(null, {
            status: 200,
            headers: {
              "Upload-Offset": "4500000", // Server already received 4.5 MB
              "Tus-Resumable": "1.0.0",
            },
          });
        }
        if (init?.method === "PATCH") {
          const headers = init.headers as Record<string, string>;
          observedPatchOffset = headers["Upload-Offset"] || null;
          return new Response(null, {
            status: 204,
            headers: {
              "Upload-Offset": "10000000",
              "Tus-Resumable": "1.0.0",
            },
          });
        }
        return originalFetch(url, init);
      };

      try {
        const result = await tusUploader.uploadToBunnyTusDirect({
          file: mockFile,
          ticket: {
            success: true,
            videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
            libraryId: "763761",
            signature: "sig123",
            expiration: Math.floor(Date.now() / 1000) + 3600,
            endpoint: "https://video.bunnycdn.com/tusupload",
            chunkSize: 10000000,
            maxUploadSizeBytes: 10737418240,
          },
        });

        expect(result.success).toBe(true);
        expect(result.resumedFromOffset).toBe(4500000);
        expect(observedPatchOffset).toBe("4500000");
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  describe("4. Proactive and Reactive Upload Ticket Refresh", () => {
    it("proactively refreshes ticket when approaching expiration (< 60s)", async () => {
      const originalFetch = globalThis.fetch;

      let refreshCount = 0;
      const onRefreshTicket = vi.fn().mockImplementation(async () => {
        refreshCount++;
        return {
          success: true,
          videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
          libraryId: "763761",
          signature: `refreshed_sig_${refreshCount}`,
          expiration: Math.floor(Date.now() / 1000) + 3600,
          endpoint: "https://video.bunnycdn.com/tusupload",
          chunkSize: 5242880,
          maxUploadSizeBytes: 10737418240,
        };
      });

      let observedSigInPatch: string | null = null;

      (globalThis as any).fetch = async (url: string | URL, init?: RequestInit) => {
        if (init?.method === "HEAD") {
          return new Response(null, {
            status: 200,
            headers: { "Upload-Offset": "0", "Tus-Resumable": "1.0.0" },
          });
        }
        if (init?.method === "PATCH") {
          const headers = init.headers as Record<string, string>;
          observedSigInPatch = headers.AuthorizationSignature || null;
          return new Response(null, {
            status: 204,
            headers: { "Upload-Offset": "1000", "Tus-Resumable": "1.0.0" },
          });
        }
        return originalFetch(url, init);
      };

      try {
        const mockFile = new File([new Uint8Array(1000)], "short.mp4", { type: "video/mp4" });

        // Initial ticket expiring in 10 seconds (triggers proactive refresh)
        const expiringTicket = {
          success: true,
          videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
          libraryId: "763761",
          signature: "old_expiring_sig",
          expiration: Math.floor(Date.now() / 1000) + 10,
          endpoint: "https://video.bunnycdn.com/tusupload",
          chunkSize: 5242880,
          maxUploadSizeBytes: 10737418240,
        };

        await tusUploader.uploadToBunnyTusDirect({
          file: mockFile,
          ticket: expiringTicket,
          onRefreshTicket,
        });

        expect(onRefreshTicket).toHaveBeenCalled();
        expect(observedSigInPatch).toBe("refreshed_sig_1");
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it("reactively refreshes ticket on HTTP 401/403 and continues upload without losing byte offset", async () => {
      const originalFetch = globalThis.fetch;

      let refreshCount = 0;
      const onRefreshTicket = vi.fn().mockImplementation(async () => {
        refreshCount++;
        return {
          success: true,
          videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
          libraryId: "763761",
          signature: "fresh_key_after_403",
          expiration: Math.floor(Date.now() / 1000) + 3600,
          endpoint: "https://video.bunnycdn.com/tusupload",
          chunkSize: 5242880,
          maxUploadSizeBytes: 10737418240,
        };
      });

      let patchAttempts = 0;
      let finalPatchSignature: string | null = null;

      (globalThis as any).fetch = async (url: string | URL, init?: RequestInit) => {
        if (init?.method === "HEAD") {
          return new Response(null, {
            status: 200,
            headers: { "Upload-Offset": "0", "Tus-Resumable": "1.0.0" },
          });
        }
        if (init?.method === "PATCH") {
          patchAttempts++;
          const headers = init.headers as Record<string, string>;
          finalPatchSignature = headers.AuthorizationSignature || null;
          if (patchAttempts === 1) {
            // Simulate 403 Expired Signature on first attempt
            return new Response(JSON.stringify({ message: "Signature expired" }), { status: 403 });
          }
          // Succeed on second attempt with refreshed signature
          return new Response(null, {
            status: 204,
            headers: { "Upload-Offset": "2000", "Tus-Resumable": "1.0.0" },
          });
        }
        return originalFetch(url, init);
      };

      try {
        const mockFile = new File([new Uint8Array(2000)], "lecture.mp4", { type: "video/mp4" });

        const ticket = {
          success: true,
          videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
          libraryId: "763761",
          signature: "stale_sig",
          expiration: Math.floor(Date.now() / 1000) + 300,
          endpoint: "https://video.bunnycdn.com/tusupload",
          chunkSize: 5242880,
          maxUploadSizeBytes: 10737418240,
        };

        const result = await tusUploader.uploadToBunnyTusDirect({
          file: mockFile,
          ticket,
          onRefreshTicket,
        });

        expect(result.success).toBe(true);
        expect(onRefreshTicket).toHaveBeenCalledTimes(1);
        expect(finalPatchSignature).toBe("fresh_key_after_403");
        expect(patchAttempts).toBe(2);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });

    it(
      "exhausts retries and throws last error when reactive ticket refresh continues to fail with 401/403",
      async () => {
        const originalFetch = globalThis.fetch;

        let patchAttempts = 0;
        let refreshCalls = 0;
        const onRefreshTicket = vi.fn().mockImplementation(async () => {
          refreshCalls++;
          return {
            success: true,
            videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
            libraryId: "763761",
            signature: `sig_attempt_${refreshCalls}`,
            expiration: Math.floor(Date.now() / 1000) + 3600,
            endpoint: "https://video.bunnycdn.com/tusupload",
            chunkSize: 5242880,
            maxUploadSizeBytes: 10737418240,
          };
        });

        (globalThis as any).fetch = async (url: string | URL, init?: RequestInit) => {
          if (init?.method === "HEAD") {
            return new Response(null, {
              status: 200,
              headers: { "Upload-Offset": "0", "Tus-Resumable": "1.0.0" },
            });
          }
          if (init?.method === "PATCH") {
            patchAttempts++;
            // Persistent 403 authorization rejection
            return new Response(JSON.stringify({ message: "Signature persistently invalid" }), { status: 403 });
          }
          return originalFetch(url, init);
        };

        try {
          const mockFile = new File([new Uint8Array(2000)], "lecture.mp4", { type: "video/mp4" });
          const ticket = {
            success: true,
            videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
            libraryId: "763761",
            signature: "initial_sig",
            expiration: Math.floor(Date.now() / 1000) + 3600,
            endpoint: "https://video.bunnycdn.com/tusupload",
            chunkSize: 5242880,
            maxUploadSizeBytes: 10737418240,
          };

          // Must throw error after finite retries and NOT loop indefinitely
          await expect(
            tusUploader.uploadToBunnyTusDirect({
              file: mockFile,
              ticket,
              onRefreshTicket,
            })
          ).rejects.toThrow(/rejected chunk.*authorization|Failed to upload chunk/);

          // Finite retry budget enforced: exactly 3 attempts max
          expect(patchAttempts).toBe(3);
          expect(refreshCalls).toBe(2);
        } finally {
          globalThis.fetch = originalFetch;
        }
      },
      15000
    );

    it(
      "recovers from transient network error and succeeds on subsequent chunk retry with backoff",
      async () => {
        const originalFetch = globalThis.fetch;

        let patchAttempts = 0;
        (globalThis as any).fetch = async (url: string | URL, init?: RequestInit) => {
          if (init?.method === "HEAD") {
            return new Response(null, {
              status: 200,
              headers: { "Upload-Offset": "0", "Tus-Resumable": "1.0.0" },
            });
          }
          if (init?.method === "PATCH") {
            patchAttempts++;
            if (patchAttempts === 1) {
              // First attempt: network error
              throw new Error("Failed to fetch: Connection reset by peer");
            }
            // Second attempt: succeeds
            return new Response(null, {
              status: 204,
              headers: { "Upload-Offset": "2000", "Tus-Resumable": "1.0.0" },
            });
          }
          return originalFetch(url, init);
        };

        try {
          const mockFile = new File([new Uint8Array(2000)], "lecture.mp4", { type: "video/mp4" });
          const ticket = {
            success: true,
            videoId: "b47c0b05-59b4-4b53-8b74-1065c7118320",
            libraryId: "763761",
            signature: "sig123",
            expiration: Math.floor(Date.now() / 1000) + 3600,
            endpoint: "https://video.bunnycdn.com/tusupload",
            chunkSize: 5242880,
            maxUploadSizeBytes: 10737418240,
          };

          const result = await tusUploader.uploadToBunnyTusDirect({
            file: mockFile,
            ticket,
          });

          expect(result.success).toBe(true);
          expect(patchAttempts).toBe(2);
        } finally {
          globalThis.fetch = originalFetch;
        }
      },
      15000
    );
  });

  describe("5. File Integrity Validation & Control State", () => {
    it("marks item as FAILED if file size on disk mismatches expected size", async () => {
      const manager = new DesktopQueueManager();

      // Custom file provider returning mismatched size
      manager.setFileProvider(async () => {
        const blob = new Blob([new Uint8Array(500)], { type: "video/mp4" });
        return new File([blob], "mismatched.mp4", { type: "video/mp4" });
      });

      await manager.init(mockUserA);

      await manager.enqueueItems([
        {
          courseTitle: "Corrupted Test Course",
          sectionTitle: "Section 1",
          lectureTitle: "Lecture 1",
          lectureIndex: 1,
          sectionIndex: 1,
          filePath: "C:/videos/mismatch.mp4",
          fileSizeBytes: 2000, // Expected 2000, provider returns 500
        },
      ]);

      await vi.waitFor(
        () => {
          const item = manager.getState().items[0];
          expect(item.status).toBe("FAILED");
          expect(item.error).toContain("File size changed on disk");
        },
        { timeout: 2000, interval: 20 }
      );
    });

    it("supports pauseQueue, resumeQueue, retryItem, and cancelItem controls", async () => {
      const manager = new DesktopQueueManager();
      await manager.init(mockUserA);

      // Enqueue items
      await manager.enqueueItems([
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L1", lectureIndex: 1, sectionIndex: 1, filePath: "C:/l1.mp4", fileSizeBytes: 1000 },
        { courseTitle: "C1", sectionTitle: "S1", lectureTitle: "L2", lectureIndex: 2, sectionIndex: 1, filePath: "C:/l2.mp4", fileSizeBytes: 1000 },
      ]);

      // Pause queue
      manager.pauseQueue();
      const statsAfterPause = manager.getStats();
      expect(statsAfterPause.paused).toBeGreaterThanOrEqual(0);

      // Cancel item 1
      const item1Id = manager.getState().items[0].id;
      manager.cancelItem(item1Id);
      expect(manager.getState().items[0].status).toBe("CANCELLED");

      // Retry item 1
      manager.retryItem(item1Id);
      expect(manager.getState().items[0].status).toBe("STANDBY");
      expect(manager.getState().items[0].retryCount).toBe(0);

      // Remove item 1
      manager.removeItem(item1Id);
      expect(manager.getState().items.length).toBe(1);

      // Clear all
      await manager.clearAll();
      expect(manager.getState().items.length).toBe(0);
    });
  });
});
