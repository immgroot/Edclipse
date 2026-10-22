import { NextResponse } from "next/server";
import { dispatchAllSubscriptionExpiryNotifications } from "@/lib/membership-renewal";
import { getSession } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

async function isAuthorizedCronCaller(req: Request): Promise<boolean> {
  const cronSecret = process.env.CRON_SECRET;

  // 1. Secret header verification (Bearer token or x-cron-secret)
  if (cronSecret && cronSecret.length >= 16) {
    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      if (token === cronSecret) {
        return true;
      }
    }

    const headerSecret = req.headers.get("x-cron-secret");
    if (headerSecret && headerSecret.trim() === cronSecret) {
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
    const result = await dispatchAllSubscriptionExpiryNotifications();
    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      decision: "DEC-026",
      ...result,
    });
  } catch (err: any) {
    console.error("[Cron:SubscriptionExpiry] Execution error:", err);
    return NextResponse.json(
      { error: "Internal server error dispatching subscription expiry notifications" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  return GET(req);
}
