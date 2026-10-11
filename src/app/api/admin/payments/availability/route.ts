import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  evaluatePaymentMethodsCatalog,
  updatePaymentMethodAvailability,
  UpdateMethodAvailabilityInput,
} from "@/lib/payments/availability";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/availability
 *
 * Returns the complete payment-method catalog with:
 * - Admin-selected presentation status (AVAILABLE, COMING_SOON, UNDER_MAINTENANCE, CURRENTLY_UNAVAILABLE, HIDDEN)
 * - Effective operational status and backend readiness reason
 * - Custom public messages and scheduled maintenance windows
 * Requires `commerce.payments.view` capability.
 */
export async function GET() {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const evaluation = await evaluatePaymentMethodsCatalog({
      purpose: "COURSE_PURCHASE",
      baseCurrency: "USD",
      baseAmountMinor: 2000,
      includeAllCurrencies: true,
    });

    return NextResponse.json({
      success: true,
      catalog: evaluation.catalog,
      methods: evaluation.catalog,
      fxConfig: evaluation.fxConfig,
    });
  } catch (err: any) {
    console.error("[Admin Payment Availability GET] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load payment method availability catalog." },
      { status: 500 }
    );
  }
}

/**
 * PUT / PATCH /api/admin/payments/availability
 *
 * Updates one or more payment method availability configurations.
 * Requires `commerce.payments.edit_details` capability.
 * Enforces hard backend readiness checks when setting `adminStatus: "AVAILABLE"`.
 */
async function handleUpdate(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.edit_details");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const items: UpdateMethodAvailabilityInput[] = Array.isArray(body.updates)
      ? body.updates
      : body.methodKey
      ? [body]
      : [];

    if (items.length === 0) {
      return NextResponse.json(
        {
          error: "methodKey (or updates array) is required.",
          code: "MISSING_METHOD_KEY",
        },
        { status: 400 }
      );
    }

    const updatedItems = [];
    for (const item of items) {
      const updated = await updatePaymentMethodAvailability({
        ...item,
        adminId: auth.user.id,
      });
      updatedItems.push(updated);
    }

    const refreshed = await evaluatePaymentMethodsCatalog({
      purpose: "COURSE_PURCHASE",
      baseCurrency: "USD",
      baseAmountMinor: 2000,
      includeAllCurrencies: true,
    });

    return NextResponse.json({
      success: true,
      message: "Payment method availability updated successfully.",
      updated: updatedItems.length === 1 ? updatedItems[0] : updatedItems,
      method: updatedItems[0] || null,
      catalog: refreshed.catalog,
      methods: refreshed.catalog,
    });
  } catch (err: any) {
    console.error("[Admin Payment Availability UPDATE] Error:", err);
    const msg = err.message || "Failed to update payment method availability.";
    const match = msg.match(/^([A-Z_]+):/);
    const code = match ? match[1] : "AVAILABILITY_UPDATE_ERROR";
    return NextResponse.json({ error: msg, code }, { status: 400 });
  }
}

export async function PUT(req: Request) {
  return handleUpdate(req);
}

export async function PATCH(req: Request) {
  return handleUpdate(req);
}
