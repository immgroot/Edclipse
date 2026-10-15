import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { getOrCreateDefaultWorkspace } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/workspace
 * Retrieves or initializes workspace metadata, course context, and aggregate stats.
 * Security: content.curriculum.view
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        { success: false, error: "TOO_MANY_REQUESTS" },
        { status: 429 }
      );
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get("courseId");

    const workspace = await getOrCreateDefaultWorkspace(courseId);

    return NextResponse.json({
      success: true,
      workspace,
    });
  } catch (error: any) {
    console.error("[Workspace API Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "INTERNAL_SERVER_ERROR" },
      { status: 500 }
    );
  }
}
