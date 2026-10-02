import { NextResponse } from "next/server";
import { requireActiveUser, getPaginatedUserCourseEntitlements } from "@/lib/auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim() || undefined;
    const category = searchParams.get("category")?.trim() || undefined;
    const tag = searchParams.get("tag")?.trim() || undefined;
    const status = searchParams.get("status")?.trim() || undefined;
    const sort = searchParams.get("sort")?.trim() || undefined;
    const enrolledOnly = searchParams.get("enrolledOnly") === "true";
    const limitParam = searchParams.get("limit");
    const pageParam = searchParams.get("page");

    const limit = limitParam ? Math.min(Math.max(1, parseInt(limitParam, 10)), 100) : 12;
    const page = pageParam ? Math.max(1, parseInt(pageParam, 10)) : 1;

    const result = await getPaginatedUserCourseEntitlements(user.id, {
      search: q,
      category,
      tag,
      status,
      sort,
      limit,
      page,
      enrolledOnly,
    });

    return NextResponse.json(
      {
        courses: result.courses,
        count: result.courses.length,
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
        hasMore: result.hasMore,
      },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Courses list fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch courses" }, { status: 500 });
  }
}
