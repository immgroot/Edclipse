import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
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
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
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
      adminId: admin.id,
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
