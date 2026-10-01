import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getCourseReviews, submitCourseReview } from "@/lib/reviews";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    if (!slug) {
      return NextResponse.json({ error: "Slug required" }, { status: 400 });
    }

    const course = await prisma.course.findFirst({
      where: {
        OR: [{ slug }, { id: slug }],
      },
      select: {
        id: true,
        title: true,
        slug: true,
      },
    });

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const [reviews, session] = await Promise.all([
      getCourseReviews(course.id),
      getSession(),
    ]);

    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0
        ? Number(
            (
              reviews.reduce((acc, r) => acc + r.rating, 0) / totalReviews
            ).toFixed(1)
          )
        : 0.0;

    const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of reviews) {
      if (ratingDistribution[r.rating] !== undefined) {
        ratingDistribution[r.rating]++;
      }
    }

    let canReview = false;
    let userReview: any = null;

    if (session?.userId) {
      userReview = reviews.find((r) => r.userId === session.userId) || null;
      if (!userReview) {
        // Check if student has active enrollment
        const enrollment = await prisma.enrollment.findFirst({
          where: {
            userId: session.userId,
            courseId: course.id,
            status: "ACTIVE",
          },
        });
        canReview = Boolean(enrollment);
      } else {
        canReview = true;
      }
    }

    return NextResponse.json({
      success: true,
      courseId: course.id,
      totalReviews,
      averageRating,
      ratingDistribution,
      reviews,
      canReview,
      userReview,
    });
  } catch (err: any) {
    console.error("GET /api/courses/[slug]/reviews error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load reviews" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json(
        { error: "Authentication required to review this course" },
        { status: 401 }
      );
    }

    const { slug } = await params;
    const course = await prisma.course.findFirst({
      where: {
        OR: [{ slug }, { id: slug }],
      },
      select: { id: true },
    });

    if (!course) {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const { rating, title, content } = body;

    const result = await submitCourseReview({
      courseId: course.id,
      userId: session.userId,
      rating: Number(rating) || 5,
      title: typeof title === "string" ? title : null,
      content: typeof content === "string" ? content : "",
    });

    if (!result.success) {
      return NextResponse.json({ error: result.message }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      review: result.review,
    });
  } catch (err: any) {
    console.error("POST /api/courses/[slug]/reviews error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to submit review" },
      { status: 500 }
    );
  }
}
