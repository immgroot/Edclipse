"use client";

import { useEffect, useCallback } from "react";

export type PlatformSyncEventType =
  | "MEMBERSHIP_MUTATED"
  | "COURSE_PURCHASED"
  | "ALLOWANCE_REDEEMED"
  | "TRIAL_ACTIVATED"
  | "ENROLLMENT_MUTATED"
  | "WALLET_MUTATED"
  | "HOMEPAGE_CONFIG_PUBLISHED"
  | "HOMEPAGE_PUBLISHED"
  | "COURSE_ENROLLED"
  | "GLOBAL_REFRESH";

export interface PlatformSyncEventDetail {
  type: PlatformSyncEventType;
  courseId?: string;
  courseSlug?: string;
  slug?: string;
  tierId?: string;
  timestamp: number;
  source?: string;
  [key: string]: any;
}

const SYNC_EVENT_NAME = "edclipse:state-sync";
const BROADCAST_CHANNEL_NAME = "edclipse_platform_sync_channel";

/**
 * Emits a platform-wide state synchronization event across the current window
 * and broadcasts to all other open tabs via BroadcastChannel.
 */
export function emitPlatformStateSync(
  type: PlatformSyncEventType,
  detail: Partial<PlatformSyncEventDetail> = {}
) {
  if (typeof window === "undefined") return;

  const eventPayload: PlatformSyncEventDetail = {
    type,
    timestamp: Date.now(),
    ...detail,
  };

  try {
    // 1. Dispatch custom DOM event in the current window
    window.dispatchEvent(
      new CustomEvent(SYNC_EVENT_NAME, { detail: eventPayload })
    );

    // 2. Broadcast across tabs via BroadcastChannel if available
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.postMessage(eventPayload);
      channel.close();
    } else {
      // Fallback via localStorage for older browsers
      localStorage.setItem(
        "__edclipse_state_sync_trigger__",
        JSON.stringify(eventPayload)
      );
    }
  } catch (err) {
    console.warn("[StateSync] Failed to emit synchronization event:", err);
  }
}

export interface UsePlatformStateSyncOptions {
  eventFilter?: PlatformSyncEventType[];
  revalidateOnFocus?: boolean;
  revalidateOnVisibility?: boolean;
  expirationTimestamps?: Array<Date | string | null | undefined>;
}

/**
 * React hook to listen for platform state synchronization events.
 * Automatically handles window events, BroadcastChannel messages, cross-tab storage events,
 * window focus revalidation, visibility-change revalidation, and exact expiration timers.
 */
export function usePlatformStateSync(
  onSync: (detail: PlatformSyncEventDetail) => void,
  optionsOrFilter?: PlatformSyncEventType[] | UsePlatformStateSyncOptions
) {
  const options: UsePlatformStateSyncOptions = Array.isArray(optionsOrFilter)
    ? { eventFilter: optionsOrFilter }
    : optionsOrFilter || {};

  const {
    eventFilter,
    revalidateOnFocus = true,
    revalidateOnVisibility = true,
    expirationTimestamps = [],
  } = options;

  const handler = useCallback(
    (detail: PlatformSyncEventDetail) => {
      if (!eventFilter || eventFilter.includes(detail.type)) {
        onSync(detail);
      }
    },
    [onSync, eventFilter]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Current window custom DOM event listener
    const handleDomEvent = (e: Event) => {
      const customEvent = e as CustomEvent<PlatformSyncEventDetail>;
      if (customEvent.detail) {
        handler(customEvent.detail);
      }
    };
    window.addEventListener(SYNC_EVENT_NAME, handleDomEvent);

    // 2. BroadcastChannel cross-tab listener
    let channel: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        channel.onmessage = (event) => {
          if (event.data) {
            handler(event.data);
          }
        };
      } catch {
        channel = null;
      }
    }

    // 3. Storage event fallback for cross-tab sync
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "__edclipse_state_sync_trigger__" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          handler(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("storage", handleStorage);

    // 4. Authoritative Focus & Visibility Change Revalidation
    let lastRevalidationTime = Date.now();
    const handleRevalidationTrigger = (source: string) => {
      const now = Date.now();
      // Rate-limit revalidations on rapid tab switching (minimum 10 seconds between passive checks)
      if (now - lastRevalidationTime >= 10000) {
        lastRevalidationTime = now;
        handler({
          type: "GLOBAL_REFRESH",
          timestamp: now,
          source,
        });
      }
    };

    const handleFocus = () => {
      if (revalidateOnFocus) {
        handleRevalidationTrigger("WINDOW_FOCUS");
      }
    };

    const handleVisibilityChange = () => {
      if (revalidateOnVisibility && document.visibilityState === "visible") {
        handleRevalidationTrigger("TAB_VISIBLE");
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // 5. Time-Dependent Expiration Timers (Natural Expiry Without User Action)
    const timers: NodeJS.Timeout[] = [];
    expirationTimestamps.forEach((rawTs) => {
      if (!rawTs) return;
      const expiryMs = new Date(rawTs).getTime();
      const now = Date.now();
      const msUntilExpiry = expiryMs - now;

      // If expiring within the next 24 hours
      if (msUntilExpiry > 0 && msUntilExpiry < 86400000) {
        const timer = setTimeout(() => {
          handler({
            type: "MEMBERSHIP_MUTATED",
            timestamp: Date.now(),
            source: "NATURAL_EXPIRATION_TIMER",
          });
        }, msUntilExpiry + 500); // 500ms safety buffer past boundary
        timers.push(timer);
      }
    });

    return () => {
      window.removeEventListener(SYNC_EVENT_NAME, handleDomEvent);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      timers.forEach((t) => clearTimeout(t));
      if (channel) {
        channel.close();
      }
    };
  }, [handler, revalidateOnFocus, revalidateOnVisibility, expirationTimestamps]);
}
