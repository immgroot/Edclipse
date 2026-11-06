/**
 * ============================================================================
 * EDCLIPSE PHASE 4.2 — DLQ WORKER ARGUMENT RESOLUTION ENGINE
 * ============================================================================
 *
 * Implements strict argument parsing and validation for the Payment DLQ Worker
 * adhering to Founder Directive 39:
 *
 * 1. CLI batch size takes precedence over environment variable.
 * 2. Environment variable `DLQ_WORKER_BATCH_SIZE` is the fallback.
 * 3. Default batch size remains 10 when neither is supplied.
 * 4. Documented range of 1–50 is strictly enforced.
 * 5. Reject malformed, missing, zero, negative, or invalid explicit arguments
 *    rather than silently using defaults.
 */

export function resolveBatchSize(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env
): number {
  let explicitValue: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--batch-size") {
      if (i + 1 >= argv.length) {
        throw new Error("Missing value for --batch-size argument.");
      }
      const nextArg = argv[i + 1];
      if (nextArg.startsWith("--")) {
        throw new Error("Missing value for --batch-size argument.");
      }
      explicitValue = nextArg;
      i++;
    } else if (arg.startsWith("--batch-size=")) {
      const val = arg.slice("--batch-size=".length);
      if (val.trim() === "") {
        throw new Error("Missing value for --batch-size argument.");
      }
      explicitValue = val;
    }
  }

  // 1. Explicit CLI argument takes precedence
  if (explicitValue !== null) {
    const trimmed = explicitValue.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new Error(
        `Invalid --batch-size "${explicitValue}". Must be an integer between 1 and 50.`
      );
    }
    const n = parseInt(trimmed, 10);
    if (!Number.isFinite(n) || n < 1 || n > 50) {
      throw new Error(
        `--batch-size out of range (${n}). Must be an integer between 1 and 50.`
      );
    }
    return n;
  }

  // 2. Fallback to environment variable DLQ_WORKER_BATCH_SIZE
  const envVal = env.DLQ_WORKER_BATCH_SIZE;
  if (envVal !== undefined && envVal.trim() !== "") {
    const trimmed = envVal.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new Error(
        `Invalid DLQ_WORKER_BATCH_SIZE "${envVal}". Must be an integer between 1 and 50.`
      );
    }
    const n = parseInt(trimmed, 10);
    if (!Number.isFinite(n) || n < 1 || n > 50) {
      throw new Error(
        `DLQ_WORKER_BATCH_SIZE out of range (${n}). Must be an integer between 1 and 50.`
      );
    }
    return n;
  }

  // 3. Default batch size is 10
  return 10;
}
