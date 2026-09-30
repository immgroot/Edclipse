import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import { requireFeature } from "@/lib/features/service";
import {
  getUserWishlist,
  addToWishlist,
  removeFromWishlist,
  toggleWishlist,
  isCourseInWishlist,
} from "@/lib/wishlist";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const gate = await requireFeature("feature.wishlist");
  if (!gate.allowed) return gate.response;

  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const checkCourseId = searchParams.get("courseId");

    if (checkCourseId) {
      const inWishlist = await isCourseInWishlist(user.id, checkCourseId);
      return NextResponse.json({ inWishlist });
    }

    const wishlist = await getUserWishlist(user.id, {
      userId: user.id,
      userRole: user.role,
      pricingRegion: user.pricingRegion,
    });

    return NextResponse.json({ wishlist, count: wishlist.length });
  } catch (err: any) {
    console.error("Wishlist GET error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch wishlist" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const gate = await requireFeature("feature.wishlist");
  if (!gate.allowed) return gate.response;

  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { courseId, action = "toggle" } = body;

    if (!courseId || typeof courseId !== "string") {
      return NextResponse.json({ error: "courseId is required" }, { status: 400 });
    }

    if (action === "add") {
      const res = await addToWishlist(user.id, courseId);
      return NextResponse.json(res);
    } else if (action === "remove") {
      const res = await removeFromWishlist(user.id, courseId);
      return NextResponse.json(res);
    } else {
      const res = await toggleWishlist(user.id, courseId);
      return NextResponse.json(res);
    }
  } catch (err: any) {
    console.error("Wishlist POST error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update wishlist" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const gate = await requireFeature("feature.wishlist");
  if (!gate.allowed) return gate.response;

  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let courseId = searchParams.get("courseId");

    if (!courseId) {
      const body = await req.json().catch(() => ({}));
      courseId = body.courseId;
    }

    if (!courseId) {
      return NextResponse.json({ error: "courseId is required" }, { status: 400 });
    }

    const res = await removeFromWishlist(user.id, courseId);
    return NextResponse.json(res);
  } catch (err: any) {
    console.error("Wishlist DELETE error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to remove from wishlist" },
      { status: 500 }
    );
  }
}
