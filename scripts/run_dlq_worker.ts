/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — PAYMENT DLQ WORKER PRODUCTION RUNNER
 * ============================================================================
 *
 * Standalone operational entry point for the Payment Dead-Letter Queue worker.
 * Can be run as a systemd timer (one-shot pass), crontab job, or daemon container.
 *
 * Operational Safety Invariants:
 * 1. Disabled by default: Exits immediately with code 0 unless DLQ_WORKER_ENABLED="true".
 * 2. Bounded batch size: Capped between 1 and 50 jobs per pass.
 * 3. Graceful shutdown: Captures SIGINT and SIGTERM to complete in-flight transactions.
 * 4. Zero unhandled rejections: All errors logged with sanitized diagnostics.
 */

import { DLQWorker } from "../src/lib/payments/dlq-worker";
import { resolveBatchSize } from "./dlq_worker_args";
import os from "os";

// 1. Configuration & CLI Argument Validation
let batchSize: number;
try {
  batchSize = resolveBatchSize(process.argv.slice(2), process.env);
} catch (err: any) {
  console.error(`[DLQ Worker] Error: ${err.message}`);
  process.exit(1);
}

// 2. Activation Control: Disabled by default
if (process.env.DLQ_WORKER_ENABLED !== "true") {
  console.log(
    `[DLQ Worker] Disabled by default. DLQ_WORKER_ENABLED is not set to "true". Execution skipped.`
  );
  process.exit(0);
}

// 3. Secret Verification
const proofSecret =
  process.env.PAYMENT_PROOF_HMAC_SECRET ||
  process.env.PAYMENT_INTERNAL_PROOF_SECRET;

if (!proofSecret) {
  console.error(
    `[DLQ Worker] Error: PAYMENT_PROOF_HMAC_SECRET or PAYMENT_INTERNAL_PROOF_SECRET must be configured in environment. Refusing to claim or process DLQ jobs.`
  );
  process.exit(1);
}

// 4. Worker Configuration
function parsePositiveInt(val: string | undefined, defaultVal: number): number {
  if (!val) return defaultVal;
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : defaultVal;
}

const workerId =
  process.env.DLQ_WORKER_ID ||
  `dlq-worker-${os.hostname()}-${process.pid}`;

const leaseDurationMs = Math.max(
  60_000,
  parsePositiveInt(process.env.DLQ_WORKER_LEASE_MS, 300_000)
);

const isStrict =
  process.argv.includes("--strict") ||
  process.env.DLQ_WORKER_STRICT_EXIT === "true";

const isDaemon =
  process.argv.includes("--daemon") ||
  process.env.DLQ_WORKER_DAEMON === "true";

const pollIntervalMs = Math.max(
  2_000,
  parsePositiveInt(process.env.DLQ_WORKER_POLL_INTERVAL_MS, 10_000)
);

const worker = new DLQWorker({
  workerId,
  batchSize,
  leaseDurationMs,
});

let isShuttingDown = false;

async function executePass() {
  const startTime = Date.now();
  console.log(
    `[DLQ Worker] [${new Date().toISOString()}] Worker "${workerId}" starting job processing pass (batch size: ${batchSize})...`
  );

  try {
    const result = await worker.runOnce();
    const durationMs = Date.now() - startTime;
    console.log(
      `[DLQ Worker] Pass complete in ${durationMs}ms: claimed=${result.claimedJobsCount}, resolved=${result.succeededCount}, retrying=${result.failedCount}, quarantined=${result.quarantinedCount}.`
    );
    return result;
  } catch (err: any) {
    console.error(`[DLQ Worker] Fatal error during processing pass:`, err.message || err);
    return null;
  }
}

async function main() {
  console.log(`[DLQ Worker] Initialized: workerId="${workerId}", batchSize=${batchSize}, isDaemon=${isDaemon}`);

  if (!isDaemon) {
    // One-shot execution
    const res = await executePass();
    if (!res) {
      process.exit(1);
    }
    if (isStrict && (res.failedCount > 0 || res.quarantinedCount > 0)) {
      console.error(
        `[DLQ Worker] [STRICT_FAILURE] Pass completed with unresolved jobs: retrying=${res.failedCount}, quarantined=${res.quarantinedCount}. Exiting with code 2.`
      );
      process.exit(2);
    }
    process.exit(0);
  }

  // Daemon execution with graceful shutdown
  let wakeSleep: (() => void) | null = null;
  let sleepTimer: NodeJS.Timeout | null = null;

  const handleShutdown = (signal: string) => {
    console.log(`[DLQ Worker] Received ${signal}. Initiating graceful shutdown...`);
    isShuttingDown = true;
    if (wakeSleep) {
      if (sleepTimer) clearTimeout(sleepTimer);
      wakeSleep();
    }
  };

  process.on("SIGINT", () => handleShutdown("SIGINT"));
  process.on("SIGTERM", () => handleShutdown("SIGTERM"));

  while (!isShuttingDown) {
    await executePass();
    if (!isShuttingDown) {
      await new Promise<void>((resolve) => {
        wakeSleep = resolve;
        sleepTimer = setTimeout(() => {
          wakeSleep = null;
          sleepTimer = null;
          resolve();
        }, pollIntervalMs);
      });
      wakeSleep = null;
    }
  }

  console.log(`[DLQ Worker] Worker stopped cleanly.`);
  process.exit(0);
}

main().catch((err) => {
  console.error(`[DLQ Worker] Unhandled exception in main:`, err);
  process.exit(1);
});

export { resolveBatchSize };
