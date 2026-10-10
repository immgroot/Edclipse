import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { resolveItemPriceForRegion, getFxPricingConfig } from "@/lib/payments/regional";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();
    let pricingRegion: string | null = null;
    if (session?.userId) {
      const u = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { pricingRegion: true },
      });
      pricingRegion = u?.pricingRegion || null;
    }

    await getFxPricingConfig();

    const tiers = await prisma.membershipTier.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: "asc" },
    });

    const parsedTiers = tiers.map((tier) => {
      let benefits: string[] = [];
      try {
        benefits = JSON.parse(tier.benefits || "[]");
      } catch {
        benefits = [];
      }

      const priceResolution = resolveItemPriceForRegion({
        pricingRegion,
        basePriceMinor: tier.priceMinor,
        baseCurrency: tier.currency,
        pricePKRMinor: tier.pricePKRMinor,
        priceINRMinor: tier.priceINRMinor,
      });

      return {
        ...tier,
        benefits,
        priceMinor: priceResolution.effectivePriceMinor,
        currency: priceResolution.effectiveCurrency,
        formattedPrice: priceResolution.formattedPrice,
        isRegionalOverride: priceResolution.isRegionalOverride,
        pricingRegion: priceResolution.region,
      };
    });

    return NextResponse.json({
      success: true,
      tiers: parsedTiers,
    });
  } catch (err) {
    console.error("Fetch membership tiers error:", err);
    return NextResponse.json({ error: "Failed to load membership tiers" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.tiers.create");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json();
    const {
      name,
      slug,
      description,
      priceMinor,
      currency,
      pricePKRMinor,
      priceINRMinor,
      durationDays,
      courseAllowance,
      isUnlimited,
      benefits,
      displayOrder,
      isActive,
      isFeatured,
      badgeText,
    } = body;

    if (!name || !slug) {
      return NextResponse.json(
        { error: "Plan name and unique slug are required." },
        { status: 400 }
      );
    }

    const normalizedSlug = slug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, "");

    const existingSlug = await prisma.membershipTier.findUnique({
      where: { slug: normalizedSlug },
    });
    if (existingSlug) {
      return NextResponse.json(
        { error: "A membership tier with this slug already exists." },
        { status: 400 }
      );
    }

    const stringifiedBenefits = Array.isArray(benefits)
      ? JSON.stringify(benefits)
      : typeof benefits === "string"
      ? benefits
      : "[]";

    const tier = await prisma.membershipTier.create({
      data: {
        name: name.trim(),
        slug: normalizedSlug,
        description: description?.trim() || null,
        priceMinor: typeof priceMinor === "number" ? Math.max(0, priceMinor) : 0,
        currency: currency || "USD",
        pricePKRMinor: pricePKRMinor !== null && pricePKRMinor !== undefined && Number(pricePKRMinor) > 0 ? Math.round(Number(pricePKRMinor)) : null,
        priceINRMinor: priceINRMinor !== null && priceINRMinor !== undefined && Number(priceINRMinor) > 0 ? Math.round(Number(priceINRMinor)) : null,
        durationDays: typeof durationDays === "number" ? Math.max(1, durationDays) : 30,
        courseAllowance: typeof courseAllowance === "number" ? Math.max(0, courseAllowance) : 3,
        isUnlimited: Boolean(isUnlimited),
        accessMode: body.accessMode || "SELECTED_COURSE_RULES",
        benefits: stringifiedBenefits,
        displayOrder: typeof displayOrder === "number" ? displayOrder : 0,
        isActive: isActive !== false,
        isFeatured: Boolean(isFeatured),
        badgeText: badgeText?.trim() || null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Membership tier created successfully!",
      tier,
    });
  } catch (err) {
    console.error("Create membership tier error:", err);
    return NextResponse.json({ error: "Failed to create membership tier" }, { status: 500 });
  }
}
