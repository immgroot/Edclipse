import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/capabilities
 * Public version negotiation and capability discovery endpoint for Edclipse Desktop Control Center.
 * Enables the desktop client to dynamically inspect supported actions before invoking them,
 * preventing opaque contract errors across backend versions.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:capabilities:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    return NextResponse.json({
      success: true,
      service: "Edclipse LMS Desktop Gateway",
      version: "1.2.1",
      apiVersion: "4.0.0",
      environment: process.env.NODE_ENV || "production",
      supportedCurriculumActions: [
        "RENAME_COURSE",
        "SET_COURSE_STATUS",
        "SET_SECTION_STATUS",
        "SET_LECTURE_STATUS",
        "BULK_SET_LECTURE_STATUS",
        "BULK_PUBLISH_COURSE",
        "BULK_UNPUBLISH_COURSE",
        "CHECK_COURSE_READINESS",
        "CREATE_SECTION",
        "RENAME_SECTION",
        "DELETE_SECTION",
        "REORDER_SECTIONS",
        "CREATE_LECTURE",
        "RENAME_LECTURE",
        "DELETE_LECTURE",
        "MOVE_LECTURE",
        "REORDER_LECTURES",
        "LINK_VIDEO",
        "UNLINK_VIDEO",
        "MOVE_RESOURCE",
      ],
      features: {
        bulkCurriculum: true,
        readinessCheck: true,
        pkceLoopbackAuth: true,
        deviceTrustRevocation: true,
        dynamicPortNegotiation: true,
        offlineTranscription: true,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to inspect capabilities" },
      { status: 500 }
    );
  }
}
