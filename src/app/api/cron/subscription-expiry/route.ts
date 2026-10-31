import { NextResponse } from "next/server";
import {
  runSubscriptionExpiryJob,
  getSubscriptionExpiryRunnerOverride,
  timingSafeEqualStr,
  sanitizeErrorMessage,
  ExpiryRunnerResult,
} from "@/lib/subscription-expiry-runner";

export const dynamic = "force-dynamic";

/**
 * Validates that the incoming request is authorized to trigger the subscription expiry cron.
 * Strictly enforces service-to-service authentication via CRON_SECRET (minimum 16 characters).
 * Rejects all interactive student and staff browser sessions to ensure service isolation.
 * Accepts:
 * 1. Bearer token in Authorization header matching process.env.CRON_SECRET (min 16 chars).
 * 2. x-cron-secret header matching process.env.CRON_SECRET (min 16 chars).
 */
function isAuthorizedCronCaller(req: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;

  // Enforce high-entropy secret requirement (minimum 16 chars)
  if (!cronSecret || cronSecret.length < 16) {
    return false;
  }

  // 1. Constant-time Secret header verification (Bearer token)
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim();
    if (timingSafeEqualStr(token, cronSecret)) {
      return true;
    }
  }

  // 2. Constant-time Secret header verification (x-cron-secret header)
  const headerSecret = req.headers.get("x-cron-secret");
  if (headerSecret && timingSafeEqualStr(headerSecret.trim(), cronSecret)) {
    return true;
  }

  return false;
}

export async function GET(req: Request) {
  const authorized = isAuthorizedCronCaller(req);
  if (!authorized) {
    return NextResponse.json(
      {
        error: "Unauthorized: Missing or invalid cron authorization secret",
        decision: "DEC-026",
      },
      { status: 401 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const dryRunParam = searchParams.get("dryRun");
    const dryRunHeader = req.headers.get("x-dry-run");
    const dryRun = dryRunParam === "true" || dryRunHeader === "true";

    const testRunner = getSubscriptionExpiryRunnerOverride();
    const result: ExpiryRunnerResult = testRunner
      ? await testRunner()
      : await runSubscriptionExpiryJob({ dryRun });

    // Concurrency Lock Contention Handling
    if (result.code === "RUNNER_LOCKED") {
      return NextResponse.json(
        {
          success: false,
          code: "RUNNER_LOCKED",
          error: result.message,
          timestamp: result.timestamp,
          decision: "DEC-026",
        },
        { status: 409 }
      );
    }

    // Distinguish clean completion (HTTP 200) from partial delivery failures / circuit breaker trips (HTTP 207 Multi-Status)
    const statusCode = result.success ? 200 : 207;

    // Operational Privacy: Return aggregate telemetry only; zero internal user IDs or raw provider error payloads
    return NextResponse.json(
      {
        success: result.success,
        ...(result.code ? { code: result.code } : {}),
        ...(result.message ? { message: result.message } : {}),
        timestamp: result.timestamp,
        decision: "DEC-026",
        deliveryGuarantee: result.deliveryGuarantee || "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
        summary: result.summary,
        errorCount: result.errors.length,
        hasErrors: result.errors.length > 0,
        ...(result.dryRun ? { dryRun: true } : {}),
      },
      { status: statusCode }
    );
  } catch (err: any) {
    // Log execution failure with strict PII email sanitization
    console.error(
      "[Cron:SubscriptionExpiry] Fatal execution error:",
      sanitizeErrorMessage(String(err?.message ?? err))
    );
    return NextResponse.json(
      {
        error: "Internal server error dispatching subscription expiry notifications",
        decision: "DEC-026",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  return GET(req);
}
