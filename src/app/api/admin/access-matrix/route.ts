import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/access-matrix
 * Returns all courses, membership tiers, and the join CourseAccessRule matrix.
 */
export async function GET() {
  const auth = await requireStaffPermission("membership.access_matrix.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const [courses, tiers, rules] = await Promise.all([
      prisma.course.findMany({
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          priceMinor: true,
          currency: true,
          pricePKRMinor: true,
          priceINRMinor: true,
          sortOrder: true,
        },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.membershipTier.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
          accessMode: true,
          courseAllowance: true,
          isUnlimited: true,
          priceMinor: true,
          currency: true,
          pricePKRMinor: true,
          priceINRMinor: true,
          displayOrder: true,
        },
        orderBy: { displayOrder: "asc" },
      }),
      prisma.courseAccessRule.findMany({
        select: {
          id: true,
          courseId: true,
          tierId: true,
          isIncluded: true,
          isAllowanceEligible: true,
          allowanceCost: true,
          isPurchasable: true,
          isTrialEligible: true,
          priceOverrideMinor: true,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      courses,
      tiers,
      rules,
    });
  } catch (err: any) {
    console.error("GET /api/admin/access-matrix error:", err);
    return NextResponse.json({ error: "Failed to load access matrix" }, { status: 500 });
  }
}

/**
 * POST /api/admin/access-matrix
 * Bulk updates CourseAccessRule entries atomically.
 */
export async function POST(req: Request) {
  const auth = await requireStaffPermission("membership.access_matrix.manage");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const updates = Array.isArray(body.updates) ? body.updates : [];

    if (updates.length === 0) {
      return NextResponse.json({ error: "No updates provided" }, { status: 400 });
    }

    // Process updates in transaction
    await prisma.$transaction(async (tx) => {
      for (const item of updates) {
        const {
          courseId,
          tierId,
          isIncluded = false,
          isAllowanceEligible = false,
          allowanceCost = 1,
          isPurchasable = true,
          isTrialEligible = true,
        } = item;

        if (!courseId) continue;

        // Upsert rule
        if (tierId) {
          await tx.courseAccessRule.upsert({
            where: {
              courseId_tierId: {
                courseId,
                tierId,
              },
            },
            update: {
              isIncluded: Boolean(isIncluded),
              isAllowanceEligible: Boolean(isAllowanceEligible),
              allowanceCost: Math.max(1, Number(allowanceCost) || 1),
              isPurchasable: Boolean(isPurchasable),
              isTrialEligible: Boolean(isTrialEligible),
            },
            create: {
              courseId,
              tierId,
              isIncluded: Boolean(isIncluded),
              isAllowanceEligible: Boolean(isAllowanceEligible),
              allowanceCost: Math.max(1, Number(allowanceCost) || 1),
              isPurchasable: Boolean(isPurchasable),
              isTrialEligible: Boolean(isTrialEligible),
            },
          });
        } else {
          // Free Tier rule (tierId is null)
          const existing = await tx.courseAccessRule.findFirst({
            where: { courseId, tierId: null },
          });

          if (existing) {
            await tx.courseAccessRule.update({
              where: { id: existing.id },
              data: {
                isIncluded: Boolean(isIncluded),
                isAllowanceEligible: Boolean(isAllowanceEligible),
                allowanceCost: Math.max(1, Number(allowanceCost) || 1),
                isPurchasable: Boolean(isPurchasable),
                isTrialEligible: Boolean(isTrialEligible),
              },
            });
          } else {
            await tx.courseAccessRule.create({
              data: {
                courseId,
                tierId: null,
                isIncluded: Boolean(isIncluded),
                isAllowanceEligible: Boolean(isAllowanceEligible),
                allowanceCost: Math.max(1, Number(allowanceCost) || 1),
                isPurchasable: Boolean(isPurchasable),
                isTrialEligible: Boolean(isTrialEligible),
              },
            });
          }
        }
      }

      await createAuditLog({
        action: "ADMIN_ACCESS_MATRIX_UPDATED",
        adminId: auth.user.id,
        metadata: {
          updatedRulesCount: updates.length,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Successfully updated ${updates.length} course access rules.`,
      updatedCount: updates.length,
    });
  } catch (err: any) {
    console.error("POST /api/admin/access-matrix error:", err);
    return NextResponse.json({ error: "Failed to save access matrix changes" }, { status: 500 });
  }
}
