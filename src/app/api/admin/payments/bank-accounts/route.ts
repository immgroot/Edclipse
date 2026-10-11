import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import {
  listBankAccounts,
  createBankAccount,
  SUPPORTED_BANK_CURRENCIES,
} from "@/lib/payments/bank-config";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/bank-accounts
 *
 * Lists all configured bank accounts (including archived accounts when requested)
 * for Admin -> Payments -> Rails & Configuration.
 */
export async function GET(): Promise<NextResponse>;
export async function GET(req: Request): Promise<NextResponse>;
export async function GET(req?: Request): Promise<NextResponse> {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = req?.url
      ? new URL(req.url)
      : new URL("http://localhost/api/admin/payments/bank-accounts");
    const includeArchived = searchParams.get("includeArchived") !== "false";
    const currency = searchParams.get("currency") || undefined;
    const status = searchParams.get("status") || undefined;

    const bankAccounts = await listBankAccounts({
      includeArchived,
      currency,
      status,
    });

    return NextResponse.json({
      bankAccounts,
      supportedCurrencies: SUPPORTED_BANK_CURRENCIES,
    });
  } catch (err: any) {
    console.error("[Admin Bank Accounts GET] Error:", err);
    const status = err.message?.includes("INVALID_BANK_CURRENCY") ? 400 : 500;
    return NextResponse.json(
      { error: err.message || "Failed to list bank accounts." },
      { status }
    );
  }
}

/**
 * POST /api/admin/payments/bank-accounts
 *
 * Creates a new institutional bank account for USD, PKR, or INR.
 * Requires `commerce.payments.edit_details` capability.
 * New accounts are disabled by default (`isEnabled: false`).
 */
export async function POST(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.edit_details");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));

    const created = await createBankAccount({
      nickname: body.nickname,
      bankName: body.bankName,
      accountTitle: body.accountTitle,
      accountNumber: body.accountNumber,
      iban: body.iban,
      swiftCode: body.swiftCode,
      raastId: body.raastId,
      routingNumber: body.routingNumber,
      localMethod: body.localMethod,
      currency: body.currency || "PKR",
      instructions: body.instructions,
      currencyVerified: Boolean(body.currencyVerified),
      // Strictly disabled by default on creation
      isEnabled: false,
      isDefault: Boolean(body.isDefault),
      displayOrder: typeof body.displayOrder === "number" ? body.displayOrder : 0,
      adminId: auth.user.id,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Bank account created successfully (disabled by default until enabled).",
        bankAccount: created,
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[Admin Bank Accounts POST] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to create bank account.", code: "BANK_ACCOUNT_CREATE_ERROR" },
      { status: 400 }
    );
  }
}
