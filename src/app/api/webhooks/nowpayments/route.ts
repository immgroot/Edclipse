import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  isNowPaymentsConfigured,
  verifyNowPaymentsIpnSignature,
} from "@/lib/payments/nowpayments";

export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/nowpayments
 * Idempotent webhook handler for NOWPayments IPN.
 */
export async function POST(req: Request) {
  if (!isNowPaymentsConfigured()) {
    return NextResponse.json(
      { error: "NOWPayments is not configured on this server." },
      { status: 503 }
    );
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-nowpayments-sig");

    const isValid = verifyNowPaymentsIpnSignature(rawBody, signature);
    if (!isValid) {
      console.warn("[NOWPayments IPN] Invalid HMAC-SHA512 signature rejected.");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const { order_id, payment_status, actually_paid, pay_amount, payment_id } = payload;

    if (!order_id) {
      return NextResponse.json({ error: "Missing order_id" }, { status: 400 });
    }

    // Find corresponding payment record
    const payment = await prisma.payment.findFirst({
      where: {
        OR: [{ orderNumber: order_id }, { id: order_id }],
      },
    });

    if (!payment) {
      console.warn(`[NOWPayments IPN] Payment record not found for order: ${order_id}`);
      return NextResponse.json({ received: true, note: "Order not found" }, { status: 200 });
    }

    // Idempotent check: if already verified or cancelled, do not double-process
    if (payment.status === "VERIFIED" || payment.status === "PAID") {
      return NextResponse.json({ received: true, alreadyProcessed: true }, { status: 200 });
    }

    // Check status: finished or confirmed means successful payment
    if (payment_status === "finished" || payment_status === "confirmed") {
      await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: "VERIFIED",
            externalReference: String(payment_id || ""),
            verifiedAt: new Date(),
            notes: `${payment.notes ? payment.notes + " | " : ""}NOWPayments IPN: ${payment_status}`,
          },
        });

        // If this is a wallet top-up, credit wallet balance
        if (payment.purpose === "WALLET_TOP_UP" && payment.userId) {
          await tx.user.update({
            where: { id: payment.userId },
            data: {
              walletBalanceMinor: {
                increment: payment.amountMinor,
              },
            },
          });

          await tx.walletTransaction.create({
            data: {
              userId: payment.userId,
              paymentId: payment.id,
              amountMinor: payment.amountMinor,
              currency: payment.currency,
              type: "TOPUP",
              status: "COMPLETED",
              source: "NOWPAYMENTS",
              description: `Automated crypto top-up (${payment.orderNumber || payment.id})`,
            },
          });

          await tx.notification.create({
            data: {
              userId: payment.userId,
              title: "Wallet Credited",
              message: `Your wallet has been credited with $${(payment.amountMinor / 100).toFixed(2)} via crypto top-up.`,
              type: "PAYMENT",
              link: "/wallet",
            },
          });
        }
      });

      return NextResponse.json({ success: true, processed: true }, { status: 200 });
    }

    if (payment_status === "failed" || payment_status === "expired") {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: "FAILED",
          rejectionReason: `NOWPayments IPN reported: ${payment_status}`,
        },
      });
      return NextResponse.json({ received: true, status: payment_status }, { status: 200 });
    }

    return NextResponse.json({ received: true, status: payment_status }, { status: 200 });
  } catch (err: any) {
    console.error("[NOWPayments Webhook Error]:", err);
    return NextResponse.json({ error: "Webhook processing error" }, { status: 500 });
  }
}
