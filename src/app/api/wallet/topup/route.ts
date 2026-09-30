import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { generateOrderNumber } from "@/lib/order-utils";
import { formatMoney } from "@/lib/payments/regional";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/wallet/topup
 * Fetches the current active pending wallet top-up request for the authenticated user, if any.
 */
export async function GET() {
  const gate = await requireFeature("feature.wallet_topup");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  const pendingTopup = await prisma.payment.findFirst({
    where: {
      userId: user.id,
      purpose: "WALLET_TOP_UP",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      orderNumber: true,
      amountMinor: true,
      currency: true,
      status: true,
      notes: true,
      createdAt: true,
    },
  });

  const siteSetting = await prisma.siteSetting.findUnique({
    where: { id: "default" },
  });

  return NextResponse.json({
    hasPendingTopup: Boolean(pendingTopup),
    pendingTopup: pendingTopup
      ? {
          ...pendingTopup,
          amountFormatted: formatMoney({ amountMinor: pendingTopup.amountMinor, currency: pendingTopup.currency, showFree: false }),
        }
      : null,
    discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
    paymentInstructions: siteSetting?.paymentInstructions || "Complete your payment transfer and submit your receipt in an Edclipse Discord payment ticket.",
    paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide your Order ID and attach payment confirmation.",
  });
}

/**
 * POST /api/wallet/topup
 * Generates an external Payment Request for manual wallet top-up.
 * Strictly enforces single active pending top-up invariant and server-side amount validation.
 * IMPORTANT: This does NOT credit the wallet balance immediately! Funds are only credited
 * after administrative verification.
 */
export async function POST(req: Request) {
  const gate = await requireFeature("feature.wallet_topup");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    let amountMinor: number;

    if (typeof body.amountMinor === "number") {
      amountMinor = Math.floor(body.amountMinor);
    } else if (typeof body.amountDollars === "number") {
      amountMinor = Math.round(body.amountDollars * 100);
    } else {
      return NextResponse.json(
        { error: "Invalid top-up amount specified." },
        { status: 400 }
      );
    }

    // Resolve user's authoritative regional currency
    const userCurrency =
      (user as any).walletCurrency ||
      ((user as any).pricingRegion === "PK" ? "PKR" : (user as any).pricingRegion === "IN" ? "INR" : "USD");

    let minMinor = 500;
    let maxMinor = 100000;
    let minFormatted = "$5.00";
    let maxFormatted = "$1,000.00";

    if (userCurrency === "PKR") {
      minMinor = 50000; // Rs 500
      maxMinor = 20000000; // Rs 200,000
      minFormatted = "Rs 500";
      maxFormatted = "Rs 200,000";
    } else if (userCurrency === "INR") {
      minMinor = 20000; // ₹200
      maxMinor = 10000000; // ₹100,000
      minFormatted = "₹200";
      maxFormatted = "₹100,000";
    }

    if (isNaN(amountMinor) || amountMinor < minMinor) {
      return NextResponse.json(
        { error: `Minimum wallet top-up amount is ${minFormatted}.` },
        { status: 400 }
      );
    }

    if (amountMinor > maxMinor) {
      return NextResponse.json(
        { error: `Maximum single wallet top-up amount is ${maxFormatted}.` },
        { status: 400 }
      );
    }

    // Invariant Check: Exactly ONE active pending top-up request per student
    const existingPending = await prisma.payment.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingPending) {
      return NextResponse.json(
        {
          error: "You already have an active pending wallet top-up request.",
          code: "PENDING_TOPUP_EXISTS",
          order: {
            id: existingPending.id,
            orderNumber: existingPending.orderNumber,
            amountMinor: existingPending.amountMinor,
            amountFormatted: formatMoney({ amountMinor: existingPending.amountMinor, currency: existingPending.currency, showFree: false }),
            currency: existingPending.currency,
            status: existingPending.status,
            createdAt: existingPending.createdAt,
          },
        },
        { status: 409 }
      );
    }


    // Generate human-readable public Order ID
    const orderNumber = generateOrderNumber("EDC-TOP");

    // Create Payment record (AWAITING_PAYMENT, does NOT credit wallet)
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        orderNumber,
        amountMinor,
        currency: userCurrency,
        pricingRegion: (user as any).pricingRegion || "GLOBAL",
        purpose: "WALLET_TOP_UP",
        status: "AWAITING_PAYMENT",
        paymentMethod: "EXTERNAL",
        notes: `Manual Wallet Top-Up request for ${formatMoney({ amountMinor, currency: userCurrency, showFree: false })} (${orderNumber})`,
      },
    });

    // Student notification
    await prisma.notification.create({
      data: {
        userId: user.id,
        title: "Wallet Top-Up Request Created",
        message: `Order ${orderNumber} for ${formatMoney({ amountMinor, currency: userCurrency, showFree: false })} created. Complete external payment and open a Discord ticket for verification.`,
        type: "PAYMENT",
        link: "/wallet",
      },
    });

    // Audit log
    await createAuditLog({
      action: "WALLET_TOPUP_REQUEST_CREATED",
      userId: user.id,
      metadata: JSON.stringify({
        paymentId: payment.id,
        orderNumber,
        amountMinor,
      }),
    });

    // Support configuration
    const siteSetting = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    return NextResponse.json({
      success: true,
      order: {
        id: payment.id,
        orderNumber,
        amountMinor,
        amountFormatted: `$${(amountMinor / 100).toFixed(2)}`,
        currency: "USD",
        status: "AWAITING_PAYMENT",
        createdAt: payment.createdAt,
      },
      discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
      paymentInstructions: siteSetting?.paymentInstructions || "Complete your external transfer and open an Edclipse Discord payment ticket.",
      paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide your Order ID and attach payment receipt in the Discord ticket.",
    });
  } catch (err) {
    console.error("Wallet top-up request error:", err);
    return NextResponse.json(
      { error: "Failed to create wallet top-up request." },
      { status: 500 }
    );
  }
}
