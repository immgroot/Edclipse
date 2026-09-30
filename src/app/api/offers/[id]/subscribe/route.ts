import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import { purchaseOfferWithWallet } from "@/lib/membership-purchase";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

/**
 * POST /api/offers/[id]/subscribe
 * Secure server-authoritative subscription activation.
 * Strictly verifies price, eligibility, anti-stacking, and requires sufficient
 * wallet balance if price > 0. Never activates paid memberships for free!
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireFeature("feature.subscriptions");
  if (!gate.allowed) return gate.response;

  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized access." }, { status });
  }

  const { id: offerId } = await params;

  try {
    const result = await purchaseOfferWithWallet(user.id, offerId);

    if (!result.success) {
      const status = result.code === "OFFER_NOT_FOUND" ? 404 : 400;
      return NextResponse.json(
        {
          error: result.error,
          code: result.code,
          requiredMinor: result.requiredMinor,
          currentBalanceMinor: result.currentBalanceMinor,
        },
        { status }
      );
    }

    return NextResponse.json({
      success: true,
      receiptNumber: result.receiptNumber,
      paymentId: result.paymentId,
      subscriptionPeriodId: result.subscriptionPeriodId,
      subscription: result.subscription,
    });
  } catch (err) {
    console.error("Subscription error:", err);
    return NextResponse.json(
      { error: "Internal error processing subscription." },
      { status: 500 }
    );
  }
}
