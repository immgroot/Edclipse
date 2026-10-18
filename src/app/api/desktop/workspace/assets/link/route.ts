import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff, parseJsonBody } from "@/lib/desktop-auth";
import { linkAssetToLecture, unlinkAssetFromLecture } from "@/lib/workspace-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/desktop/workspace/assets/link
 * Links or unlinks an asset to/from a lecture.
 * Body: { action: "LINK" | "UNLINK", assetId, lectureId, role, isDownloadable, studentVisibility }
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:workspace:assets:link:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { action, assetId, lectureId, role, isDownloadable, studentVisibility } = body;

    const requiredCap = action === "UNLINK"
      ? "content.curriculum.video.replace"
      : "content.curriculum.video.link";

    const auth = await requireDesktopStaff(req, requiredCap);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json({ success: false, error: auth.error || "UNAUTHORIZED" }, { status: auth.status || 401 });
    }

    if (!assetId || !lectureId) {
      return NextResponse.json({ success: false, error: "assetId and lectureId are required." }, { status: 400 });
    }

    if (action === "LINK") {
      const link = await linkAssetToLecture({
        assetId,
        lectureId,
        role: role || "PRIMARY_VIDEO",
        isDownloadable: Boolean(isDownloadable),
        studentVisibility: studentVisibility !== false,
        actorId: auth.user.id,
        actorEmail: auth.user.email || undefined,
      });
      return NextResponse.json({ success: true, link });
    }

    if (action === "UNLINK") {
      const result = await unlinkAssetFromLecture(assetId, lectureId, auth.user.id, auth.user.email || undefined);
      return NextResponse.json(result);
    }

    return NextResponse.json({ success: false, error: "Invalid action. Expected LINK or UNLINK." }, { status: 400 });
  } catch (error: any) {
    console.error("[Workspace Asset Link Error]:", error);
    return NextResponse.json({ success: false, error: error.message || "INTERNAL_SERVER_ERROR" }, { status: 400 });
  }
}
