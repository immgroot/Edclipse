import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, createAuditLog } from "@/lib/auth-server";
import { generateOrderNumber } from "@/lib/order-utils";
import { formatMoney } from "@/lib/payments/regional";
import { getOrCreateActiveWalletEra } from "@/lib/wallet";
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

  let pendingTopup: any = await prisma.payment.findFirst({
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

  if (!pendingTopup) {
    const pendingOrder = await prisma.order.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        status: { in: ["PENDING", "PROCESSING"] },
        expiresAt: { gt: new Date() },
      },
      include: {
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (pendingOrder) {
      const latestAttempt = pendingOrder.paymentAttempts[0];
      const status = latestAttempt?.status === "UNDER_REVIEW" ? "UNDER_REVIEW" : pendingOrder.status;
      pendingTopup = {
        id: pendingOrder.id,
        orderNumber: pendingOrder.orderNumber,
        amountMinor: pendingOrder.amountMinor,
        currency: pendingOrder.currency,
        status,
        notes: null,
        createdAt: pendingOrder.createdAt,
      };
    }
  }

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

    // Execute top-up request creation inside an atomic database transaction with exclusive row-level locking
    const payment = await prisma.$transaction(async (tx) => {
      // 1. Acquire exclusive PostgreSQL row-level lock on the target User row
      // Cooperates with region-change transaction to serialize financial operations and prevent cross-currency races
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

      // 2. Read fresh authoritative regional currency under lock
      const freshUser = await tx.user.findUnique({
        where: { id: user.id },
        select: { pricingRegion: true, walletCurrency: true },
      });

      const effectiveCurrency =
        freshUser?.walletCurrency ||
        (freshUser?.pricingRegion === "PK" ? "PKR" : freshUser?.pricingRegion === "IN" ? "INR" : "USD");
      const effectiveRegion = freshUser?.pricingRegion || "GLOBAL";

      // Re-verify bounds under lock
      let minMinor = 500;
      let maxMinor = 100000;
      let minFormatted = "$5.00";
      let maxFormatted = "$1,000.00";

      if (effectiveCurrency === "PKR") {
        minMinor = 50000;
        maxMinor = 20000000;
        minFormatted = "Rs 500";
        maxFormatted = "Rs 200,000";
      } else if (effectiveCurrency === "INR") {
        minMinor = 20000;
        maxMinor = 10000000;
        minFormatted = "₹200";
        maxFormatted = "₹100,000";
      }

      if (isNaN(amountMinor) || amountMinor < minMinor) {
        throw new Error(`Minimum wallet top-up amount is ${minFormatted}.`);
      }

      if (amountMinor > maxMinor) {
        throw new Error(`Maximum single wallet top-up amount is ${maxFormatted}.`);
      }

      // 3. Invariant Check under lock: Exactly ONE active pending top-up request per student across tables
      let existingPending: any = await tx.payment.findFirst({
        where: {
          userId: user.id,
          purpose: "WALLET_TOP_UP",
          status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
        },
        orderBy: { createdAt: "desc" },
      });

      if (!existingPending) {
        const existingOrder = await tx.order.findFirst({
          where: {
            userId: user.id,
            purpose: "WALLET_TOP_UP",
            status: { in: ["PENDING", "PROCESSING"] },
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: "desc" },
        });

        if (existingOrder) {
          existingPending = {
            id: existingOrder.id,
            orderNumber: existingOrder.orderNumber,
            amountMinor: existingOrder.amountMinor,
            currency: existingOrder.currency,
            status: existingOrder.status,
            createdAt: existingOrder.createdAt,
          };
        }
      }

      if (existingPending) {
        const err: any = new Error("You already have an active pending wallet top-up request.");
        err.code = "PENDING_TOPUP_EXISTS";
        err.existingPending = existingPending;
        throw err;
      }

      // Generate human-readable public Order ID
      const orderNumber = generateOrderNumber("EDC-TOP");

      // Resolve active era for the user to attach truthful financial era tracking
      const activeEra = await getOrCreateActiveWalletEra(user.id, tx);

      // 4. Create Payment record (AWAITING_PAYMENT, does NOT credit wallet)
      return await tx.payment.create({
        data: {
          userId: user.id,
          orderNumber,
          amountMinor,
          currency: effectiveCurrency,
          pricingRegion: effectiveRegion,
          walletEraId: activeEra?.id || null,
          purpose: "WALLET_TOP_UP",
          status: "AWAITING_PAYMENT",
          paymentMethod: "EXTERNAL",
          notes: `Manual Wallet Top-Up request for ${formatMoney({ amountMinor, currency: effectiveCurrency, showFree: false })} (${orderNumber})`,
        },
      });
    });

    const orderNumber = payment.orderNumber;
    const userCurrency = payment.currency;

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
        amountFormatted: formatMoney({ amountMinor, currency: userCurrency, showFree: false }),
        currency: userCurrency,
        status: "AWAITING_PAYMENT",
        createdAt: payment.createdAt,
      },
      discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
      paymentInstructions: siteSetting?.paymentInstructions || "Complete your external transfer and open an Edclipse Discord payment ticket.",
      paymentTicketInstructions: siteSetting?.paymentTicketInstructions || "Provide your Order ID and attach payment receipt in the Discord ticket.",
    });
  } catch (err: any) {
    if (err.code === "PENDING_TOPUP_EXISTS") {
      const existing = err.existingPending;
      return NextResponse.json(
        {
          error: "You already have an active pending wallet top-up request.",
          code: "PENDING_TOPUP_EXISTS",
          order: existing
            ? {
                id: existing.id,
                orderNumber: existing.orderNumber,
                amountMinor: existing.amountMinor,
                amountFormatted: formatMoney({ amountMinor: existing.amountMinor, currency: existing.currency, showFree: false }),
                currency: existing.currency,
                status: existing.status,
                createdAt: existing.createdAt,
              }
            : undefined,
        },
        { status: 409 }
      );
    }
    if (err.message && (err.message.includes("Minimum wallet") || err.message.includes("Maximum single"))) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Wallet top-up request error:", err);
    return NextResponse.json(
      { error: "Failed to create wallet top-up request." },
      { status: 500 }
    );
  }
}
