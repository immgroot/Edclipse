import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { desktopFetch, abortAllDesktopRequests } from "../services/desktopHttp";

describe("Desktop HTTP Client (desktopHttp)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    abortAllDesktopRequests();
  });

  it("auto-serializes JSON body and sets Content-Type header", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: new Headers({ "content-type": "application/json" }),
      text: async () => JSON.stringify({ success: true, data: "hello" }),
    });
    globalThis.fetch = mockFetch;

    const payload = { query: "cybersecurity", limit: 10 };
    const response = await desktopFetch("https://api.edclipse.com/search", {
      method: "POST",
      body: payload,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toBe("https://api.edclipse.com/search");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.headers["Content-Type"]).toBe("application/json");
    expect(calledInit.body).toBe(JSON.stringify(payload));
    expect(response.ok).toBe(true);
    expect(response.status).toBe(200);
    expect(response.data).toEqual({ success: true, data: "hello" });
  });

  it("deletes Content-Type for FormData body to allow browser boundary calculation", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      statusText: "Created",
      headers: new Headers({ "content-type": "application/json" }),
      text: async () => JSON.stringify({ uploaded: true }),
    });
    globalThis.fetch = mockFetch;

    const formData = new FormData();
    formData.append("file", "dummy-content");

    const response = await desktopFetch("https://api.edclipse.com/upload", {
      method: "POST",
      headers: { "Content-Type": "multipart/form-data", Authorization: "Bearer token" },
      body: formData,
    });

    const [, calledInit] = mockFetch.mock.calls[0];
    expect(calledInit.headers["Content-Type"]).toBeUndefined();
    expect(calledInit.headers["content-type"]).toBeUndefined();
    expect(calledInit.headers["Authorization"]).toBe("Bearer token");
    expect(calledInit.body).toBe(formData);
    expect(response.data).toEqual({ uploaded: true });
  });

  it("handles non-JSON raw text response gracefully without throwing", async () => {
    const rawHtml = "<html><body>Gateway Timeout</body></html>";
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 504,
      statusText: "Gateway Timeout",
      headers: new Headers({ "content-type": "text/html" }),
      text: async () => rawHtml,
    });
    globalThis.fetch = mockFetch;

    const response = await desktopFetch("https://api.edclipse.com/broken");

    expect(response.ok).toBe(false);
    expect(response.status).toBe(504);
    expect(response.data).toBe(rawHtml);
    expect(response.text).toBe(rawHtml);
  });

  it("aborts active in-flight requests when abortAllDesktopRequests is called", async () => {
    const mockFetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () => {
          const abortErr = new Error("This operation was aborted");
          abortErr.name = "AbortError";
          reject(abortErr);
        });
      });
    });
    globalThis.fetch = mockFetch;

    const reqPromise = desktopFetch("https://api.edclipse.com/long-poll");
    
    // Trigger global abort
    abortAllDesktopRequests();

    await expect(reqPromise).rejects.toThrow();
  });

  it("throws immediately if passed an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      desktopFetch("https://api.edclipse.com/fast-fail", { signal: controller.signal })
    ).rejects.toThrow("REQUEST_ABORTED");
  });
});
