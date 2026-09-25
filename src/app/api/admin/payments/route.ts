import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";

export async function GET() {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const payments = await prisma.payment.findMany({
    include: {
      user: {
        select: { id: true, name: true, email: true },
      },
      course: {
        select: { id: true, title: true, slug: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ payments });
}

export async function POST(req: Request) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      userId,
      courseId,
      amountMinor,
      currency = "USD",
      paymentMethod = "MANUAL",
      externalReference,
      notes,
      grantAccess = true,
      durationDays = 90,
    } = body;

    if (!userId || typeof amountMinor !== "number") {
      return NextResponse.json(
        { error: "userId and amountMinor are required." },
        { status: 400 }
      );
    }

    const now = new Date();

    const payment = await prisma.payment.create({
      data: {
        userId,
        courseId: courseId || null,
        amountMinor: Math.floor(amountMinor),
        currency: currency.toUpperCase(),
        status: "MANUALLY_VERIFIED",
        paymentMethod,
        externalReference: externalReference || null,
        notes: notes || null,
        verifiedAt: now,
        verifiedByAdminId: admin.id,
      },
    });

    let enrollment = null;
    if (grantAccess && courseId) {
      const course = await prisma.course.findUnique({ where: { id: courseId } });
      const days = Number(durationDays) || course?.accessDurationDays || 90;
      const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

      enrollment = await prisma.enrollment.upsert({
        where: {
          userId_courseId: {
            userId,
            courseId,
          },
        },
        create: {
          userId,
          courseId,
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: false,
          status: "ACTIVE",
          consumesFreeSlot: false,
          paymentId: payment.id,
          grantedByAdminId: admin.id,
          notes: `Paid access verified by ${admin.name || "Admin"}`,
        },
        update: {
          enrollmentType: "PAID",
          grantedAt: now,
          expiresAt,
          isUnlimited: false,
          status: "ACTIVE",
          consumesFreeSlot: false,
          paymentId: payment.id,
          grantedByAdminId: admin.id,
          notes: `Paid access verified by ${admin.name || "Admin"}`,
        },
      });
    }

    await createAuditLog({
      action: "MANUAL_PAYMENT_VERIFIED",
      userId,
      adminId: admin.id,
      courseId,
      metadata: { paymentId: payment.id, amountMinor, currency, grantAccess },
    });

    return NextResponse.json({ success: true, payment, enrollment });
  } catch (err) {
    console.error("Payment record error:", err);
    return NextResponse.json({ error: "Failed to record payment." }, { status: 500 });
  }
}
