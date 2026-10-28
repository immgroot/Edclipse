import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth-server";
import { detectPricingRegionFromHeaders } from "@/lib/geoip";
import {
  currencyToPricingRegion,
  getFxPricingConfig,
  isValidCheckoutCurrency,
  normalizeCheckoutCurrency,
  normalizePricingRegion,
  PricingRegion,
  regionToDefaultCurrency,
  resolveAllCurrencyPricesForItem,
  resolveItemPriceForRegion,
  SupportedCurrency,
} from "@/lib/payments/regional";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { getTierAllowanceConfig } from "@/lib/membership-allowances";

export const dynamic = "force-dynamic";

function extractCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) {
      return decodeURIComponent(v.join("=").trim());
    }
  }
  return null;
}

export async function GET(): Promise<NextResponse>;
export async function GET(req: Request): Promise<NextResponse>;
export async function GET(req?: Request): Promise<NextResponse> {
  try {
    const urlObj = req?.url ? new URL(req.url) : new URL("http://localhost/api/membership/tiers");
    const currencyParam = urlObj.searchParams.get("currency")?.trim().toUpperCase() || undefined;
    const cookieCurrency = extractCookieValue(req?.headers?.get("cookie"), "edclipse_currency");

    const session = await getSession().catch(() => null);
    const headerGeo = detectPricingRegionFromHeaders(req || new Headers());
    let userPricingRegion: PricingRegion | null = null;
    if (session?.userId) {
      const u = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { pricingRegion: true },
      });
      if (u?.pricingRegion) {
        userPricingRegion = normalizePricingRegion(u.pricingRegion);
      }
    }

    // Authoritative region hierarchy: Account pricingRegion always takes precedence over GeoIP headers.
    const detectedRegion: PricingRegion = userPricingRegion || headerGeo.pricingRegion;
    const defaultCurrency: SupportedCurrency = regionToDefaultCurrency(detectedRegion);

    // In Payments 5.3.2, membership tier catalog pricing is strictly bound to account pricing region.
    // Client query parameters and cookies cannot change the user's catalog pricing region.
    const selectedCurrency: SupportedCurrency = defaultCurrency;
    const targetPricingRegion = detectedRegion;
    const fxConfig = await getFxPricingConfig();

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
        pricingRegion: targetPricingRegion,
        basePriceMinor: tier.priceMinor,
        baseCurrency: tier.currency,
        pricePKRMinor: tier.pricePKRMinor,
        priceINRMinor: tier.priceINRMinor,
        fxConfig,
      });

      const currencyOptions = resolveAllCurrencyPricesForItem({
        basePriceMinor: tier.priceMinor,
        baseCurrency: tier.currency,
        pricePKRMinor: tier.pricePKRMinor,
        priceINRMinor: tier.priceINRMinor,
        fxConfig,
      });

      const allowanceConfig = getTierAllowanceConfig(tier);

      return {
        ...tier,
        benefits,
        basePriceMinor: tier.priceMinor,
        priceUSDMinor: tier.priceMinor,
        pricePKRMinor: tier.pricePKRMinor ?? null,
        priceINRMinor: tier.priceINRMinor ?? null,
        baseCurrency: tier.currency || "USD",
        priceMinor: priceResolution.effectivePriceMinor,
        currency: priceResolution.effectiveCurrency,
        effectivePriceMinor: priceResolution.effectivePriceMinor,
        effectiveCurrency: priceResolution.effectiveCurrency,
        formattedPrice: priceResolution.formattedPrice,
        isRegionalOverride: priceResolution.isRegionalOverride,
        pricingRegion: priceResolution.region,
        currencyOptions,
        initialAllowance: allowanceConfig.initialAllowance,
        renewalAllowance: allowanceConfig.renewalAllowance,
        courseAllowance: allowanceConfig.initialAllowance,
      };
    });

    return NextResponse.json({
      success: true,
      detectedRegion,
      pricingRegion: detectedRegion,
      defaultCurrency,
      selectedCurrency,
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
      renewalAllowance,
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
        renewalAllowance: typeof renewalAllowance === "number" ? Math.max(0, renewalAllowance) : 1,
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
