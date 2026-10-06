import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.payments.void");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const { reason } = body;

    if (!reason || typeof reason !== "string" || reason.trim().length === 0) {
      return NextResponse.json(
        { error: "A clear reason is required to void a payment." },
        { status: 400 }
      );
    }

    const cleanReason = reason.trim();

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        user: true,
        walletTransactions: true,
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    if (payment.status === "VOIDED") {
      return NextResponse.json(
        { error: "This payment has already been voided." },
        { status: 400 }
      );
    }

    const now = new Date();

    // Use transaction to ensure payment void and side-effect reversals are atomic
    const result = await prisma.$transaction(async (tx) => {
      // 1. Mark Payment as VOIDED
      const voidedPayment = await tx.payment.update({
        where: { id },
        data: {
          status: "VOIDED",
          voidReason: cleanReason,
          voidedAt: now,
          voidedByAdminId: auth.user.id,
        },
      });

      // 2. Safe Reversal for WALLET_CREDIT
      if (payment.purpose === "WALLET_CREDIT" && payment.userId && payment.user) {
        // Find how much was credited or debit what is available
        const currentBalance = payment.user.walletBalanceMinor;
        const debitAmount = Math.min(currentBalance, payment.amountMinor);

        // Record reversal transaction in wallet ledger
        await tx.walletTransaction.create({
          data: {
            userId: payment.userId,
            amountMinor: -payment.amountMinor, // negative for reversal
            currency: payment.currency,
            type: "ADJUSTMENT",
            status: "COMPLETED",
            source: "PAYMENT_VOID",
            referenceId: payment.id,
            paymentId: payment.id,
            description: `Void Reversal: Payment #${payment.id.slice(-6)} voided (${cleanReason})`,
            createdByAdminId: auth.user.id,
          },
        });

        // Update User wallet balance
        const newBalance = Math.max(0, currentBalance - payment.amountMinor);
        await tx.user.update({
          where: { id: payment.userId },
          data: { walletBalanceMinor: newBalance },
        });
      }

      // 3. Safe Reversal for COURSE_PURCHASE
      if (payment.purpose === "COURSE_PURCHASE") {
        // Revoke enrollment linked by paymentId
        await tx.enrollment.updateMany({
          where: {
            OR: [
              { paymentId: payment.id },
              ...(payment.userId && payment.courseId
                ? [{ userId: payment.userId, courseId: payment.courseId, enrollmentType: "PAID" }]
                : []),
            ],
            status: "ACTIVE",
          },
          data: {
            status: "REVOKED",
            notes: `Access revoked due to voided payment #${payment.id.slice(-6)}: ${cleanReason}`,
          },
        });
      }

      // 4. Safe Reversal for SUBSCRIPTION_PURCHASE
      if (payment.purpose === "SUBSCRIPTION_PURCHASE" && payment.userId) {
        // Cancel subscription period linked by paymentId
        await tx.subscriptionPeriod.updateMany({
          where: {
            paymentId: payment.id,
            status: "ACTIVE",
          },
          data: {
            status: "CANCELLED",
            expiresAt: now,
            notes: `Subscription cancelled due to voided payment #${payment.id.slice(-6)}: ${cleanReason}`,
          },
        });

        // Expire student's membership
        await tx.user.update({
          where: { id: payment.userId },
          data: {
            membershipExpiresAt: now,
          },
        });
      }

      return voidedPayment;
    });

    await createAuditLog({
      action: "ADMIN_PAYMENT_VOIDED",
      userId: payment.userId,
      adminId: auth.user.id,
      courseId: payment.courseId,
      metadata: {
        paymentId: payment.id,
        amountMinor: payment.amountMinor,
        purpose: payment.purpose,
        reason: cleanReason,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Payment successfully voided and dependent grants reversed.",
      payment: result,
    });
  } catch (err) {
    console.error("Void payment error:", err);
    return NextResponse.json({ error: "Failed to void payment." }, { status: 500 });
  }
}
