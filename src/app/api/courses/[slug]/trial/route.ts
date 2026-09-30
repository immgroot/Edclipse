import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser } from "@/lib/auth-server";
import { requireFeature } from "@/lib/features/service";
import { activateTrial } from "@/lib/trial-engine";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const gate = await requireFeature("feature.free_trial");
  if (!gate.allowed) return gate.response;

  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json(
        { error: "Please log in to activate your free trial." },
        { status: 401 }
      );
    }

    const { slug } = await params;
    if (!slug) {
      return NextResponse.json({ error: "Course slug is required." }, { status: 400 });
    }

    const course = await prisma.course.findUnique({
      where: { slug },
      select: { id: true, title: true, slug: true, status: true },
    });

    if (!course || course.status === "ARCHIVED") {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }

    // Extract client metadata for abuse risk scoring
    const forwardedFor = req.headers.get("x-forwarded-for");
    const ipAddress = forwardedFor ? forwardedFor.split(",")[0].trim() : req.headers.get("x-real-ip");
    const userAgent = req.headers.get("user-agent");

    // Execute authoritative trial activation
    const result = await activateTrial(user.id, course.id, {
      ipAddress,
      userAgent,
    });

    if (result.status === "REVIEW_REQUIRED") {
      return NextResponse.json({
        success: false,
        status: "REVIEW_REQUIRED",
        reviewRequired: true,
        message: result.message,
      });
    }

    if (!result.success) {
      return NextResponse.json(
        {
          error: result.message,
          code: result.status,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      status: "ACTIVE",
      message: result.message,
      trialExpiresAt: result.expiresAt ? result.expiresAt.toISOString() : undefined,
    });
  } catch (err: any) {
    console.error("POST /api/courses/[slug]/trial error:", err);
    return NextResponse.json(
      { error: "Failed to activate free trial. Please try again." },
      { status: 500 }
    );
  }
}
