import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { validateCourseReadiness } from "@/lib/admin/readiness-validator";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.courses.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Course ID is required" }, { status: 400 });
    }

    const report = await validateCourseReadiness(id);
    return NextResponse.json(report);
  } catch (err: any) {
    console.error("Readiness check error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to validate course readiness" },
      { status: 500 }
    );
  }
}
