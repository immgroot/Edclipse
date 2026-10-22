import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { requireStaffCapability40, requireStaffAnyCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffAnyCapability40([
      "commerce.tiers.edit_metadata",
      "commerce.tiers.edit_pricing",
    ]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.membershipTier.findUnique({
      where: { id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Membership tier not found" }, { status: 404 });
    }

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

    const hasPricingCap = await hasStaffCapability40(auth.user.id, "commerce.tiers.edit_pricing");
    const hasMetaCap = await hasStaffCapability40(auth.user.id, "commerce.tiers.edit_metadata");

    const pricingChanged =
      (priceMinor !== undefined && priceMinor !== existing.priceMinor) ||
      (pricePKRMinor !== undefined && pricePKRMinor !== existing.pricePKRMinor) ||
      (priceINRMinor !== undefined && priceINRMinor !== existing.priceINRMinor) ||
      (currency !== undefined && currency !== existing.currency);

    if (pricingChanged && !hasPricingCap) {
      return NextResponse.json(
        { error: "Forbidden: Modifying subscription pricing requires commerce.tiers.edit_pricing capability" },
        { status: 403 }
      );
    }

    const metaChanged =
      (name !== undefined && name.trim() !== existing.name) ||
      (slug !== undefined && slug.trim().toLowerCase() !== existing.slug) ||
      (description !== undefined && (description?.trim() || null) !== existing.description) ||
      (durationDays !== undefined && durationDays !== existing.durationDays) ||
      (courseAllowance !== undefined && courseAllowance !== existing.courseAllowance) ||
      (renewalAllowance !== undefined && renewalAllowance !== existing.renewalAllowance) ||      (isUnlimited !== undefined && Boolean(isUnlimited) !== existing.isUnlimited) ||
      (body.accessMode !== undefined && body.accessMode !== existing.accessMode) ||
      (displayOrder !== undefined && displayOrder !== existing.displayOrder) ||
      (isActive !== undefined && Boolean(isActive) !== existing.isActive) ||
      (isFeatured !== undefined && Boolean(isFeatured) !== existing.isFeatured) ||
      (badgeText !== undefined && (badgeText?.trim() || null) !== existing.badgeText);

    if (metaChanged && !hasMetaCap) {
      return NextResponse.json(
        { error: "Forbidden: Modifying subscription metadata requires commerce.tiers.edit_metadata capability" },
        { status: 403 }
      );
    }

    const data: any = {};
    if (name !== undefined) data.name = name.trim();
    if (slug !== undefined) {
      const normalizedSlug = slug.toLowerCase().trim().replace(/[^a-z0-9_-]/g, "");
      if (normalizedSlug !== existing.slug) {
        const slugConflict = await prisma.membershipTier.findUnique({
          where: { slug: normalizedSlug },
        });
        if (slugConflict) {
          return NextResponse.json(
            { error: "Another membership tier with this slug already exists." },
            { status: 400 }
          );
        }
        data.slug = normalizedSlug;
      }
    }
    if (description !== undefined) data.description = description?.trim() || null;
    if (priceMinor !== undefined) data.priceMinor = Math.max(0, parseInt(priceMinor, 10) || 0);
    if (pricePKRMinor !== undefined) {
      data.pricePKRMinor = pricePKRMinor === null ? null : Math.max(0, parseInt(pricePKRMinor, 10) || 0) || null;
    }
    if (priceINRMinor !== undefined) {
      data.priceINRMinor = priceINRMinor === null ? null : Math.max(0, parseInt(priceINRMinor, 10) || 0) || null;
    }
    if (currency !== undefined) data.currency = currency || "USD";
    if (durationDays !== undefined) data.durationDays = Math.max(1, parseInt(durationDays, 10) || 30);
    if (courseAllowance !== undefined) data.courseAllowance = Math.max(0, parseInt(courseAllowance, 10) || 0);
    if (renewalAllowance !== undefined) data.renewalAllowance = Math.max(0, parseInt(renewalAllowance, 10) || 0);
    if (isUnlimited !== undefined) data.isUnlimited = Boolean(isUnlimited);
    if (body.accessMode !== undefined) data.accessMode = body.accessMode;
    if (benefits !== undefined) {
      data.benefits = Array.isArray(benefits)
        ? JSON.stringify(benefits)
        : typeof benefits === "string"
        ? benefits
        : "[]";
    }
    if (displayOrder !== undefined) data.displayOrder = parseInt(displayOrder, 10) || 0;
    if (isActive !== undefined) data.isActive = Boolean(isActive);
    if (isFeatured !== undefined) data.isFeatured = Boolean(isFeatured);
    if (badgeText !== undefined) data.badgeText = badgeText?.trim() || null;

    const updated = await prisma.membershipTier.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      success: true,
      message: "Membership tier updated successfully!",
      tier: updated,
    });
  } catch (err) {
    console.error("Update membership tier error:", err);
    return NextResponse.json({ error: "Failed to update membership tier" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.tiers.deprecate");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;

    // Check if there are active subscriptions on this tier
    const subsCount = await prisma.subscriptionPeriod.count({
      where: { tierId: id },
    });

    if (subsCount > 0) {
      // Soft-delete / Archive to preserve historical subscriptions
      await prisma.membershipTier.update({
        where: { id },
        data: { isActive: false },
      });
      return NextResponse.json({
        success: true,
        message: "Membership tier has historical purchases and was archived (set inactive).",
      });
    }

    await prisma.membershipTier.delete({
      where: { id },
    });

    return NextResponse.json({
      success: true,
      message: "Membership tier deleted successfully!",
    });
  } catch (err) {
    console.error("Delete membership tier error:", err);
    return NextResponse.json({ error: "Failed to delete membership tier" }, { status: 500 });
  }
}
