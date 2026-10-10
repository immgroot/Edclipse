import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  updateBankAccount,
  archiveOrDeleteBankAccount,
} from "@/lib/payments/bank-config";

export const dynamic = "force-dynamic";

/**
 * PATCH / PUT /api/admin/payments/bank-accounts/[id]
 *
 * Updates an existing bank account (details, currency, verification, enable/disable, default, archive).
 * Requires `commerce.payments.edit_details` capability.
 */
export async function PATCH(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.edit_details");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;
    const body = await req.json().catch(() => ({}));

    const updated = await updateBankAccount(id, {
      nickname: body.nickname,
      bankName: body.bankName,
      accountTitle: body.accountTitle,
      accountNumber: body.accountNumber,
      iban: body.iban,
      swiftCode: body.swiftCode,
      raastId: body.raastId,
      routingNumber: body.routingNumber,
      localMethod: body.localMethod,
      currency: body.currency,
      instructions: body.instructions,
      currencyVerified: body.currencyVerified,
      isEnabled: body.isEnabled,
      isDefault: body.isDefault,
      displayOrder: body.displayOrder,
      isArchived: body.isArchived,
      action: body.action,
      adminId: auth.user.id,
    });

    return NextResponse.json({
      success: true,
      message: "Bank account updated successfully.",
      bankAccount: updated,
    });
  } catch (err: any) {
    console.error("[Admin Bank Account PATCH] Error:", err);
    const status = err.message?.includes("BANK_ACCOUNT_NOT_FOUND") ? 404 : 400;
    return NextResponse.json(
      { error: err.message || "Failed to update bank account.", code: "BANK_ACCOUNT_UPDATE_ERROR" },
      { status }
    );
  }
}

export async function PUT(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  return PATCH(req, props);
}

/**
 * DELETE /api/admin/payments/bank-accounts/[id]
 *
 * Safely archives or deletes a bank account.
 * Blocks permanent deletion if referenced by any historical PaymentAttempt.
 */
export async function DELETE(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.edit_details");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;
    const { searchParams } = new URL(req.url);
    const permanent = searchParams.get("permanent") === "true";

    const result = await archiveOrDeleteBankAccount(id, {
      permanent,
      adminId: auth.user.id,
    });

    return NextResponse.json({
      success: true,
      action: result.action,
      bankAccount: result.account || null,
      message:
        result.action === "DELETED"
          ? "Bank account permanently deleted."
          : "Bank account safely archived.",
    });
  } catch (err: any) {
    console.error("[Admin Bank Account DELETE] Error:", err);
    const isReferenced = err.message?.includes("BANK_ACCOUNT_REFERENCED");
    const isNotFound = err.message?.includes("BANK_ACCOUNT_NOT_FOUND");
    return NextResponse.json(
      {
        error: err.message || "Failed to archive or delete bank account.",
        code: isReferenced ? "BANK_ACCOUNT_REFERENCED" : "BANK_ACCOUNT_DELETE_ERROR",
      },
      { status: isNotFound ? 404 : isReferenced ? 409 : 400 }
    );
  }
}
