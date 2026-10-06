import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.payments.detail.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  const payment = await prisma.payment.findUnique({
    where: { id },
    include: {
      user: {
        select: { id: true, name: true, email: true, walletBalanceMinor: true },
      },
      course: {
        select: { id: true, title: true, slug: true, priceMinor: true },
      },
      walletTransactions: {
        orderBy: { createdAt: "desc" },
      },
      enrollments: {
        include: {
          course: {
            select: { id: true, title: true, slug: true },
          },
        },
      },
      subscriptionPeriods: true,
    },
  });

  if (!payment) {
    return NextResponse.json({ error: "Payment not found" }, { status: 404 });
  }

  return NextResponse.json({ payment });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.payments.verify");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.payment.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    if (existing.status === "VOIDED") {
      return NextResponse.json(
        { error: "Voided payments are immutable and cannot be edited." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const {
      amountMinor,
      paymentMethod,
      externalReference,
      notes,
      verifiedAt,
    } = body;

    const dataToUpdate: any = {};

    if (typeof amountMinor === "number" && !isNaN(amountMinor) && amountMinor >= 0) {
      dataToUpdate.amountMinor = Math.floor(amountMinor);
    }

    if (paymentMethod && typeof paymentMethod === "string") {
      dataToUpdate.paymentMethod = paymentMethod.trim();
    }

    if (externalReference !== undefined) {
      dataToUpdate.externalReference = externalReference ? String(externalReference).trim() : null;
    }

    if (notes !== undefined) {
      dataToUpdate.notes = notes ? String(notes).trim() : null;
    }

    if (verifiedAt) {
      dataToUpdate.verifiedAt = new Date(verifiedAt);
    }

    const updatedPayment = await prisma.payment.update({
      where: { id },
      data: dataToUpdate,
      include: {
        user: {
          select: { id: true, name: true, email: true },
        },
        course: {
          select: { id: true, title: true, slug: true },
        },
      },
    });

    await createAuditLog({
      action: "ADMIN_PAYMENT_UPDATED",
      userId: existing.userId,
      adminId: auth.user.id,
      courseId: existing.courseId,
      metadata: {
        paymentId: id,
        previous: {
          amountMinor: existing.amountMinor,
          paymentMethod: existing.paymentMethod,
          externalReference: existing.externalReference,
          notes: existing.notes,
        },
        updated: dataToUpdate,
      },
    });

    return NextResponse.json({
      success: true,
      payment: updatedPayment,
    });
  } catch (err) {
    console.error("Payment update error:", err);
    return NextResponse.json({ error: "Failed to update payment." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("commerce.payments.archive_purge");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        walletTransactions: true,
        enrollments: true,
        subscriptionPeriods: true,
      },
    });

    if (!payment) {
      return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
    }

    if (!payment.isBinned) {
      return NextResponse.json(
        { error: "Only payments currently in the Bin can be deleted. Please move this payment to the Bin first." },
        { status: 400 }
      );
    }

    // Financial ledger protection invariant:
    const hasLinkedTransactions = payment.walletTransactions && payment.walletTransactions.length > 0;
    const hasLinkedEnrollments = payment.enrollments && payment.enrollments.length > 0;
    const hasLinkedSubscriptions = payment.subscriptionPeriods && payment.subscriptionPeriods.length > 0;
    const isCompleted = payment.status === "COMPLETED" || payment.status === "MANUALLY_VERIFIED";

    if (hasLinkedTransactions || hasLinkedEnrollments || hasLinkedSubscriptions || isCompleted) {
      return NextResponse.json(
        {
          error: "Financial ledger protection: Payments linked to completed transactions, wallet credits, active enrollments, or subscriptions cannot be permanently deleted. They must remain preserved in the Bin for audit integrity.",
        },
        { status: 403 }
      );
    }

    // If it's an unfulfilled / draft / canceled test payment without linked financial ledger rows:
    await prisma.payment.delete({
      where: { id },
    });

    await createAuditLog({
      action: "ADMIN_PAYMENT_PERMANENTLY_DELETED",
      userId: payment.userId,
      adminId: auth.user.id,
      metadata: {
        paymentId: payment.id,
        orderNumber: payment.orderNumber,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Payment ${payment.orderNumber || payment.id} has been permanently deleted.`,
    });
  } catch (err: any) {
    console.error("Payment deletion error:", err);
    return NextResponse.json({ error: err.message || "Failed to delete payment." }, { status: 500 });
  }
}
