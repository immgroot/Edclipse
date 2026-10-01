import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import { purchaseTierWithWallet } from "@/lib/membership-purchase";
import { requireFeature } from "@/lib/features/service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const gate = await requireFeature("feature.subscriptions");
  if (!gate.allowed) return gate.response;

  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      const status = error === "ACCOUNT_PENDING" ? 403 : 401;
      return NextResponse.json({ error: error || "Unauthorized" }, { status });
    }

    const body = await req.json();
    const { tierId } = body;

    if (!tierId) {
      return NextResponse.json({ error: "Membership tier ID is required." }, { status: 400 });
    }

    const result = await purchaseTierWithWallet(user.id, tierId, {
      expectedPriceMinor: typeof body.expectedPriceMinor === "number" ? body.expectedPriceMinor : undefined,
      expectedDurationDays: typeof body.expectedDurationDays === "number" ? body.expectedDurationDays : undefined,
      expectedAllowance: typeof body.expectedAllowance === "number" ? body.expectedAllowance : undefined,
    });

    if (!result.success) {
      const httpStatus = result.code === "STALE_QUOTE" ? 409 : 400;
      return NextResponse.json(
        {
          error: result.error || "Failed to purchase membership.",
          code: result.code,
          requiredMinor: result.requiredMinor,
          currentBalanceMinor: result.currentBalanceMinor,
        },
        { status: httpStatus }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Successfully subscribed to ${result.subscription?.tierName}!`,
      receiptNumber: result.receiptNumber,
      paymentId: result.paymentId,
      subscription: result.subscription,
    });
  } catch (err) {
    console.error("Membership tier purchase route error:", err);
    return NextResponse.json(
      { error: "An unexpected error occurred during checkout." },
      { status: 500 }
    );
  }
}
