import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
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
 * Accepts:
 * 1. Bearer token in Authorization header matching process.env.CRON_SECRET (min 16 chars).
 * 2. x-cron-secret header matching process.env.CRON_SECRET (min 16 chars).
 * 3. Authenticated staff user session with 'admin:system' or 'platform:manage' capability.
 */
async function isAuthorizedCronCaller(req: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET;

  // 1. Constant-time Secret header verification (Bearer token or x-cron-secret)
  if (cronSecret && cronSecret.length >= 16) {
    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      if (timingSafeEqualStr(token, cronSecret)) {
        return true;
      }
    }

    const headerSecret = req.headers.get("x-cron-secret");
    if (headerSecret && timingSafeEqualStr(headerSecret.trim(), cronSecret)) {
      return true;
    }
  }

  // 2. Staff user session verification (admin:system or platform:manage)
  try {
    const session = await getSession();
    if (session?.userId) {
      const hasSystemCap = await hasStaffCapability40(session.userId, "admin:system");
      if (hasSystemCap) return true;
      const hasPlatformCap = await hasStaffCapability40(session.userId, "platform:manage");
      if (hasPlatformCap) return true;
    }
  } catch {
    // Session check failed, fall through to false
  }

  return false;
}

export async function GET(req: Request) {
  const authorized = await isAuthorizedCronCaller(req);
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

    // Distinguish clean completion (HTTP 200) from partial delivery failures (HTTP 207 Multi-Status)
    const statusCode = result.success ? 200 : 207;

    // Operational Privacy: Return aggregate telemetry only; zero internal user IDs or raw provider error payloads
    return NextResponse.json(
      {
        success: result.success,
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
