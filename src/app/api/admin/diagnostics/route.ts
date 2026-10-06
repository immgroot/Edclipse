import { NextResponse } from "next/server";
import { requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";
import { prisma } from "@/lib/db";
import { resolveCourseAccess } from "@/lib/course-access-resolver";
import { resolveItemPriceForRegion, normalizePricingRegion } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireStaffAnyCapability40([
    "system.health.diagnostics.run",
    "system.health.view",
    "content.courses.view",
    "support.ticket.view",
    "users.directory.view",
  ]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { type } = body;

    if (type === "explain-access") {
      const { userId, courseId } = body;
      if (!userId || !courseId) {
        return NextResponse.json(
          { error: "userId and courseId are required for explain-access" },
          { status: 400 }
        );
      }

      // Check existence
      const [targetUser, targetCourse] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true, email: true, role: true, pricingRegion: true, walletCurrency: true },
        }),
        prisma.course.findUnique({
          where: { id: courseId },
          select: { id: true, title: true, slug: true, status: true, priceMinor: true },
        }),
      ]);

      if (!targetUser) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      if (!targetCourse) {
        return NextResponse.json({ error: "Course not found" }, { status: 404 });
      }

      // Authoritative evaluation
      const access = await resolveCourseAccess(userId, courseId, targetUser.role);

      return NextResponse.json({
        type: "explain-access",
        user: targetUser,
        course: targetCourse,
        access,
        canonical: access.canonical,
        accessSource: access.accessSource,
        accessExpiresAt: access.accessExpiresAt,
        blockingReasons: access.hasAccess ? [] : [access.reason],
      });
    }

    if (type === "explain-price") {
      const { userId, courseId, tierId, pricingRegion: overrideRegion } = body;

      let effectiveRegion = overrideRegion;
      let userContext: any = null;

      if (userId) {
        const u = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true, pricingRegion: true, walletCurrency: true },
        });
        if (u) {
          userContext = u;
          if (!effectiveRegion) {
            effectiveRegion = u.pricingRegion;
          }
        }
      }

      const region = normalizePricingRegion(effectiveRegion || "GLOBAL");

      let itemData: {
        title: string;
        basePriceMinor: number;
        baseCurrency: string;
        pricePKRMinor?: number | null;
        priceINRMinor?: number | null;
      } | null = null;

      if (courseId) {
        const c = await prisma.course.findUnique({
          where: { id: courseId },
          select: { title: true, priceMinor: true, currency: true, pricePKRMinor: true, priceINRMinor: true },
        });
        if (!c) {
          return NextResponse.json({ error: "Course not found" }, { status: 404 });
        }
        itemData = {
          title: c.title,
          basePriceMinor: c.priceMinor,
          baseCurrency: c.currency || "USD",
          pricePKRMinor: c.pricePKRMinor,
          priceINRMinor: c.priceINRMinor,
        };
      } else if (tierId) {
        const t = await prisma.membershipTier.findUnique({
          where: { id: tierId },
          select: { name: true, priceMinor: true, currency: true, pricePKRMinor: true, priceINRMinor: true },
        });
        if (!t) {
          return NextResponse.json({ error: "Membership tier not found" }, { status: 404 });
        }
        itemData = {
          title: t.name,
          basePriceMinor: t.priceMinor,
          baseCurrency: t.currency || "USD",
          pricePKRMinor: t.pricePKRMinor,
          priceINRMinor: t.priceINRMinor,
        };
      } else {
        return NextResponse.json(
          { error: "Either courseId or tierId must be provided for explain-price" },
          { status: 400 }
        );
      }

      const priceResult = resolveItemPriceForRegion({
        pricingRegion: region,
        basePriceMinor: itemData.basePriceMinor,
        baseCurrency: itemData.baseCurrency,
        pricePKRMinor: itemData.pricePKRMinor,
        priceINRMinor: itemData.priceINRMinor,
      });

      return NextResponse.json({
        type: "explain-price",
        itemTitle: itemData.title,
        requestedRegion: effectiveRegion,
        effectiveRegion: region,
        user: userContext,
        pricing: priceResult,
      });
    }

    return NextResponse.json({ error: `Unknown diagnostic type "${type}"` }, { status: 400 });
  } catch (err: any) {
    console.error("Admin diagnostic error:", err);
    return NextResponse.json({ error: err.message || "Diagnostic failed" }, { status: 500 });
  }
}
