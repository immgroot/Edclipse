import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { simulateCourseAccess } from "@/lib/admin/readiness-validator";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireAdmin();
  if (error || !user) {
    return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Course ID is required" }, { status: 400 });
    }

    const body = await req.json().catch(() => ({}));
    const result = await simulateCourseAccess({
      courseId: id,
      pricingRegion: body.pricingRegion,
      userRole: body.userRole,
      isEnrolled: body.isEnrolled,
      hasActiveMembership: body.hasActiveMembership,
      tierId: body.tierId,
      allowanceRemaining: body.allowanceRemaining,
      trialStatus: body.trialStatus,
      trialUsed: body.trialUsed,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("Simulation error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to simulate course access" },
      { status: 500 }
    );
  }
}
