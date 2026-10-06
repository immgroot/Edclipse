import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  try {
    const body = await req.json().catch(() => ({}));
    const { action, adminNotes } = body;

    const requiredCap = action === "FULFILL"
      ? "commerce.loyalty.redemptions.fulfill"
      : "commerce.loyalty.redemptions.reject";

    const auth = await requireStaffCapability40(requiredCap);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const redemption = await prisma.rewardRedemption.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!redemption) {
      return NextResponse.json({ error: "Redemption record not found." }, { status: 404 });
    }

    const now = new Date();

    if (action === "FULFILL") {
      const updated = await prisma.rewardRedemption.update({
        where: { id },
        data: {
          status: "FULFILLED",
          fulfilledAt: now,
          fulfilledByAdminId: auth.user.id,
          adminNotes: adminNotes ? String(adminNotes).trim() : redemption.adminNotes,
        },
      });

      await createAuditLog({
        action: "ADMIN_FULFILL_REDEMPTION",
        userId: auth.user.id,
        metadata: {
          redemptionId: updated.id,
          studentId: redemption.userId,
          rewardName: redemption.rewardNameSnapshot,
        },
      });

      return NextResponse.json({
        success: true,
        message: `Redemption for ${redemption.rewardNameSnapshot} marked as fulfilled.`,
        redemption: updated,
      });
    }

    if (action === "CANCEL_AND_REFUND") {
      if (redemption.status === "CANCELLED") {
        return NextResponse.json(
          { error: "This redemption has already been cancelled." },
          { status: 400 }
        );
      }

      const noteText = adminNotes
        ? String(adminNotes).trim()
        : "Cancelled and points refunded by administrator";

      const result = await prisma.$transaction(async (tx) => {
        const updated = await tx.rewardRedemption.update({
          where: { id },
          data: {
            status: "CANCELLED",
            adminNotes: noteText,
          },
        });

        // Refund points spent
        await tx.user.update({
          where: { id: redemption.userId },
          data: {
            loyaltyPoints: { increment: redemption.pointsSpent },
          },
        });

        // Ledger reversal transaction
        await tx.loyaltyTransaction.create({
          data: {
            userId: redemption.userId,
            pointsDelta: redemption.pointsSpent,
            type: "REDEMPTION_REFUND",
            source: "ADMIN_REFUND",
            reference: redemption.id,
            description: `Points refunded for cancelled redemption: ${redemption.rewardNameSnapshot}`,
          },
        });

        return updated;
      });

      await createAuditLog({
        action: "ADMIN_CANCEL_AND_REFUND_REDEMPTION",
        userId: auth.user.id,
        metadata: {
          redemptionId: result.id,
          studentId: redemption.userId,
          rewardName: redemption.rewardNameSnapshot,
          pointsRefunded: redemption.pointsSpent,
          adminNotes: noteText,
        },
      });

      return NextResponse.json({
        success: true,
        message: `Redemption cancelled and ${redemption.pointsSpent} points refunded to ${redemption.user.name || redemption.user.email}.`,
        redemption: result,
      });
    }

    return NextResponse.json({ error: "Invalid action. Use FULFILL or CANCEL_AND_REFUND." }, { status: 400 });
  } catch (err) {
    console.error("Admin redemption action error:", err);
    return NextResponse.json({ error: "Failed to process redemption action." }, { status: 500 });
  }
}
