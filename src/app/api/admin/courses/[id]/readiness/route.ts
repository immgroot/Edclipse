import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth-server";
import { validateCourseReadiness } from "@/lib/admin/readiness-validator";

export const dynamic = "force-dynamic";

export async function GET(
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
