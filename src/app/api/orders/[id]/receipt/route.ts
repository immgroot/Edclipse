import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { isPlatformStaffRole } from "@/lib/types";
import {
  saveReceiptBuffer,
  readReceiptBuffer,
  deleteReceiptFile,
  getReceiptResponseHeaders,
} from "@/lib/payments/receipt-storage";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/orders/[id]/receipt
 *
 * Uploads a bank transfer proof of payment (JPEG, PNG, WEBP, PDF <= 5MB).
 * Enforces ownership check, magic bytes validation, and atomic attempt state transition.
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      const status = error === "ACCOUNT_PENDING" ? 403 : 401;
      return NextResponse.json({ error: error || "Unauthorized" }, { status });
    }

    // Rate Limiting: Max 10 receipt upload attempts per 5 minutes per user
    const rateLimitRes = await rateLimit(`receipt-upload:${user.id}`, { windowMs: 5 * 60 * 1000, max: 10 });
    if (!rateLimitRes.success) {
      return NextResponse.json(
        { error: "Too many receipt upload attempts. Please wait a few minutes before trying again.", code: "RATE_LIMITED" },
        { status: 429 }
      );
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNumber: id }],
      },
      include: {
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found.", code: "ORDER_NOT_FOUND" }, { status: 404 });
    }

    // Ownership check
    if (order.userId !== user.id) {
      return NextResponse.json(
        { error: "Forbidden: You do not own this order.", code: "ORDER_ACCESS_DENIED" },
        { status: 403 }
      );
    }

    if (["PAID", "FULFILLED", "CANCELLED", "EXPIRED", "REFUNDED"].includes(order.status)) {
      return NextResponse.json(
        { error: `Cannot upload receipt for order in "${order.status}" status.`, code: "INVALID_ORDER_STATUS" },
        { status: 400 }
      );
    }

    // Find the bank transfer attempt
    const bankAttempt = order.paymentAttempts.find(
      (a) => a.provider === "MANUAL_BANK_TRANSFER" && ["AWAITING_PAYMENT", "UNDER_REVIEW"].includes(a.status)
    );

    if (!bankAttempt) {
      return NextResponse.json(
        { error: "No active bank transfer payment attempt found for this order.", code: "ATTEMPT_NOT_FOUND" },
        { status: 400 }
      );
    }

    // Enforce FX quote expiry for cross-currency settlements when uploading an initial receipt
    if (
      bankAttempt.status === "AWAITING_PAYMENT" &&
      bankAttempt.quoteExpiresAt &&
      new Date() > bankAttempt.quoteExpiresAt &&
      bankAttempt.settlementCurrency &&
      bankAttempt.settlementCurrency.toUpperCase() !== order.currency.toUpperCase()
    ) {
      return NextResponse.json(
        {
          error:
            "The currency conversion quote for this payment attempt has expired. Please refresh your payment attempt to lock a current exchange rate before uploading your receipt.",
          code: "FX_QUOTE_EXPIRED",
        },
        { status: 409 }
      );
    }

    const formData = await req.formData();
    const file = (formData.get("file") || formData.get("receipt")) as File | null;
    const studentNotes = (formData.get("notes") as string) || null;

    if (!file) {
      return NextResponse.json({ error: "No receipt file attached.", code: "MISSING_FILE" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Save receipt to secure private volume with magic byte validation
    const saved = await saveReceiptBuffer({
      buffer,
      originalFilename: file.name,
      orderNumber: order.orderNumber,
    });

    // Safely delete previous receipt file if re-uploading on the same attempt
    if (bankAttempt.receiptKey && bankAttempt.receiptKey !== saved.receiptKey) {
      await deleteReceiptFile(bankAttempt.receiptKey);
    }

    const receiptUrl = `/api/orders/${order.id}/receipt`;

    // Update state inside transaction to protect against concurrent fulfillment race
    await prisma.$transaction(async (tx) => {
      // Re-verify order has not been fulfilled while processing upload
      const freshOrder = await tx.order.findUnique({
        where: { id: order.id },
        select: { status: true },
      });

      if (!freshOrder || ["PAID", "FULFILLED", "CANCELLED", "EXPIRED"].includes(freshOrder.status)) {
        throw new Error(`ORDER_STATE_CHANGED: Order transitioned to ${freshOrder?.status || "UNKNOWN"} status.`);
      }

      // Update PaymentAttempt atomically
      await tx.paymentAttempt.update({
        where: { id: bankAttempt.id },
        data: {
          status: "UNDER_REVIEW",
          receiptUrl,
          receiptKey: saved.receiptKey,
          providerMetadata: JSON.stringify({
            originalFilename: saved.originalFilename,
            mimeType: saved.mimeType,
            sizeBytes: saved.sizeBytes,
            fileHashSha256: saved.fileHashSha256,
            studentNotes: studentNotes ? studentNotes.trim() : null,
            uploadedAt: new Date().toISOString(),
          }),
        },
      });

      // Advance order to PROCESSING
      await tx.order.update({
        where: { id: order.id },
        data: { status: "PROCESSING" },
      });

      // Mirror to legacy bridge row if present
      const legacyBridge = await tx.payment.findFirst({
        where: { orderId: order.id },
      });
      if (legacyBridge) {
        await tx.payment.update({
          where: { id: legacyBridge.id },
          data: {
            status: "UNDER_REVIEW",
            notes: `Receipt uploaded: ${saved.originalFilename} (${(saved.sizeBytes / 1024).toFixed(1)} KB)`,
          },
        });
      }
    });

    // Student notification
    await prisma.notification.create({
      data: {
        userId: user.id,
        title: "Receipt Submitted for Verification",
        message: `Your payment receipt for Order ${order.orderNumber} has been received and is under staff review.`,
        type: "PAYMENT",
        link: `/account`,
      },
    });

    // Audit log
    await createAuditLog({
      action: "BANK_RECEIPT_UPLOADED",
      userId: user.id,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        attemptId: bankAttempt.id,
        fileHashSha256: saved.fileHashSha256,
        sizeBytes: saved.sizeBytes,
        mimeType: saved.mimeType,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Receipt uploaded successfully. Order is now under review.",
      receiptUrl,
      receiptKey: saved.receiptKey,
      status: "UNDER_REVIEW",
    });
  } catch (err: any) {
    console.error("[Receipt Upload] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to process receipt upload.", code: "UPLOAD_FAILED" },
      { status: 400 }
    );
  }
}

/**
 * GET /api/orders/[id]/receipt
 *
 * Securely serves an uploaded bank transfer receipt.
 * Enforces authorization: only the owning student OR staff with `commerce.payments.view` may view.
 */
export async function GET(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      const status = error === "ACCOUNT_PENDING" ? 403 : 401;
      return NextResponse.json({ error: error || "Unauthorized" }, { status });
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderNumber: id }],
      },
      include: {
        paymentAttempts: {
          where: { receiptKey: { not: null } },
          orderBy: { attemptNumber: "desc" },
          take: 1,
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found.", code: "ORDER_NOT_FOUND" }, { status: 404 });
    }

    // Permission Verification
    const isOwner = order.userId === user.id;
    let isAuthorizedStaff = false;

    if (!isOwner && isPlatformStaffRole(user.role)) {
      isAuthorizedStaff = await hasStaffCapability40(user.id, "commerce.payments.view");
    }

    if (!isOwner && !isAuthorizedStaff) {
      return NextResponse.json(
        { error: "Forbidden: You do not have permission to view this receipt.", code: "ACCESS_DENIED" },
        { status: 403 }
      );
    }

    const attempt = order.paymentAttempts[0];
    if (!attempt || !attempt.receiptKey) {
      return NextResponse.json(
        { error: "No receipt file found for this order.", code: "RECEIPT_NOT_FOUND" },
        { status: 404 }
      );
    }

    // Read buffer securely from private storage
    const fileData = await readReceiptBuffer(attempt.receiptKey);

    // Audit log if accessed by staff
    if (isAuthorizedStaff && !isOwner) {
      await createAuditLog({
        action: "STAFF_RECEIPT_VIEWED",
        adminId: user.id,
        userId: order.userId,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          receiptKey: attempt.receiptKey,
        },
      });
    }

    const ext = attempt.receiptKey.substring(attempt.receiptKey.lastIndexOf("."));
    const headers = getReceiptResponseHeaders({
      mimeType: fileData.mimeType,
      sizeBytes: fileData.sizeBytes,
      orderNumber: order.orderNumber,
      ext,
    });

    return new Response(fileData.buffer as any, {
      status: 200,
      headers,
    });
  } catch (err: any) {
    console.error("[Receipt Retrieval] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to retrieve receipt.", code: "RETRIEVAL_FAILED" },
      { status: 500 }
    );
  }
}
