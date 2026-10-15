/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — NATIVE HTTP CLIENT & REQUEST DISPATCHER
 * ============================================================================
 *
 * Provides a resilient, CORS-bypassing HTTP client for the Tauri desktop
 * environment.
 *
 * In Tauri: Dispatches requests through native Rust OS sockets (reqwest),
 *   completely bypassing Chromium WebView2 origin/CORS restrictions while
 *   preserving TLS 1.3 encryption and operating system proxy settings.
 * In Web/Dev/Test: Safely falls back to standard window.fetch.
 *
 * Features:
 * - Active AbortController tracking for instant in-flight cancellation on
 *   environment switch or logout.
 * - JSON auto-serialization / auto-parsing.
 * - Millisecond latency tracking.
 */

import { isTauriEnvironment } from "./tauri";

export interface HttpResponse<T = any> {
  ok: boolean;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  data: T;
  text: string;
}

export interface HttpRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: any;
  timeoutMs?: number;
  signal?: AbortSignal;
}

// Track active AbortControllers for global cancellation
const activeAbortControllers = new Set<AbortController>();

/**
 * Aborts all active in-flight HTTP requests dispatched via desktopFetch.
 * Called on environment switch, staff logout, or device revocation.
 */
export function abortAllDesktopRequests(): void {
  for (const controller of activeAbortControllers) {
    try {
      controller.abort();
    } catch {}
  }
  activeAbortControllers.clear();
}

/**
 * Dispatches an HTTP request using Native Tauri Rust sockets (if available) or window.fetch.
 */
export async function desktopFetch<T = any>(
  url: string,
  options: HttpRequestOptions = {}
): Promise<HttpResponse<T>> {
  const method = (options.method || "GET").toUpperCase();
  const headers: Record<string, string> = { ...(options.headers || {}) };

  let bodyStr: string | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (typeof options.body === "string") {
      bodyStr = options.body;
    } else {
      bodyStr = JSON.stringify(options.body);
      if (!headers["Content-Type"] && !headers["content-type"]) {
        headers["Content-Type"] = "application/json";
      }
    }
  }

  // 1. Native Tauri Rust HTTP Execution (bypasses browser CORS)
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const resp = await invoke<{
        status: number;
        headers: Record<string, string>;
        body: string;
      }>("native_http_request", {
        request: {
          url,
          method,
          headers,
          body: bodyStr,
          timeout_ms: options.timeoutMs || 30000,
        },
      });

      let parsedData: any = resp.body;
      try {
        parsedData = JSON.parse(resp.body);
      } catch {}

      return {
        ok: resp.status >= 200 && resp.status < 300,
        status: resp.status,
        statusText: resp.status === 200 ? "OK" : `HTTP ${resp.status}`,
        headers: resp.headers || {},
        data: parsedData as T,
        text: resp.body,
      };
    } catch (invokeErr: any) {
      const errMsg = invokeErr?.message || String(invokeErr);
      throw new Error(`Native HTTP error: ${errMsg}`);
    }
  }

  // 2. Standard Web/Test Fallback Execution
  const internalController = new AbortController();
  activeAbortControllers.add(internalController);

  let combinedSignal: AbortSignal = internalController.signal;
  if (options.signal) {
    if (options.signal.aborted) {
      activeAbortControllers.delete(internalController);
      throw new Error("REQUEST_ABORTED");
    }
    options.signal.addEventListener("abort", () => internalController.abort(), { once: true });
  }

  const timeoutMs = options.timeoutMs || 30000;
  const timeoutId = setTimeout(() => internalController.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: bodyStr,
      signal: combinedSignal,
    });
    clearTimeout(timeoutId);

    const text = await res.text();
    let data: any = text;
    try {
      data = JSON.parse(text);
    } catch {}

    const responseHeaders: Record<string, string> = {};
    if (res.headers && typeof res.headers.forEach === "function") {
      res.headers.forEach((v, k) => {
        responseHeaders[k.toLowerCase()] = v;
      });
    }

    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      headers: responseHeaders,
      data: data as T,
      text,
    };
  } finally {
    clearTimeout(timeoutId);
    activeAbortControllers.delete(internalController);
  }
}
