import { NextRequest, NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import {
  listBankAccounts,
  SUPPORTED_BANK_CURRENCIES,
  BankAccountRecord,
} from "@/lib/payments/bank-config";
import {
  DesktopBankAccountsResponse,
  BankAccountRecordDTO,
} from "@edclipse/contracts/payments";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/admin/bank-accounts
 *
 * Read-only institutional bank accounts management endpoint for Edclipse Desktop.
 * Lists configured institutional accounts with capability-based identifier masking.
 *
 * Security & RBAC:
 * - Requires authenticated desktop staff session (`requireDesktopStaff`).
 * - Validates active device trust and non-suspended account standing.
 * - Requires `commerce.payments.view` capability (or SuperAdmin/Founder).
 * - Masks full accountNumber and IBAN unless caller possesses `commerce.payments.edit_details`
 *   or is a SuperAdmin/Founder.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        {
          success: false,
          error: auth.error || "UNAUTHORIZED",
          message: "Desktop staff authorization required.",
        },
        { status: auth.status || 401 }
      );
    }

    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    const hasViewPerm = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["commerce.payments.view"])
    );

    if (!hasViewPerm) {
      return NextResponse.json(
        {
          success: false,
          error: "INSUFFICIENT_CAPABILITY",
          requiredCapability: "commerce.payments.view",
          message: "Staff member lacks permission to view bank accounts.",
        },
        { status: 403 }
      );
    }

    const canViewRawCredentials = Boolean(
      isSuper || (auth.capabilities && auth.capabilities["commerce.payments.edit_details"])
    );

    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get("includeArchived") !== "false";
    const currency = searchParams.get("currency") || undefined;
    const status = (searchParams.get("status") as any) || undefined;

    const records: BankAccountRecord[] = await listBankAccounts({
      includeArchived,
      currency,
      status,
    });

    const bankAccounts: BankAccountRecordDTO[] = records.map((acc) => {
      // If caller cannot view raw credentials, mask accountNumber and iban
      const displayAccountNumber = canViewRawCredentials
        ? acc.accountNumber
        : acc.maskedAccountNumber;
      const displayIban = canViewRawCredentials ? acc.iban : acc.maskedIban;

      return {
        id: acc.id,
        nickname: acc.nickname,
        bankName: acc.bankName,
        accountTitle: acc.accountTitle,
        accountNumber: displayAccountNumber,
        maskedAccountNumber: acc.maskedAccountNumber,
        iban: displayIban,
        maskedIban: acc.maskedIban,
        swiftCode: acc.swiftCode,
        raastId: acc.raastId,
        routingNumber: acc.routingNumber,
        branchCode: null,
        localMethod: acc.localMethod,
        currency: acc.currency,
        instructions: acc.instructions,
        currencyVerified: acc.currencyVerified,
        isEnabled: acc.isEnabled,
        isDefault: acc.isDefault,
        isDefaultForCurrency: acc.isDefaultForCurrency,
        isArchived: acc.isArchived,
        createdAt: acc.createdAt ? acc.createdAt.toISOString() : new Date().toISOString(),
        updatedAt: acc.updatedAt ? acc.updatedAt.toISOString() : new Date().toISOString(),
        referencedAttemptsCount: acc.referencedAttemptsCount,
        activeAttemptsCount: acc.activeAttemptsCount,
        completedAttemptsCount: acc.completedAttemptsCount,
        cancelledOrExpiredAttemptsCount: acc.cancelledOrExpiredAttemptsCount,
        deleteRestrictionReason: acc.deleteRestrictionReason,
        canDelete: acc.canDelete,
        isReceivingLivePayments: acc.isReceivingLivePayments,
      };
    });

    const responsePayload: DesktopBankAccountsResponse = {
      success: true,
      bankAccounts,
      supportedCurrencies: SUPPORTED_BANK_CURRENCIES,
    };

    return NextResponse.json(responsePayload);
  } catch (err: any) {
    console.error("[Desktop Admin Bank Accounts GET] Error:", err);
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to list bank accounts.",
        code: "SERVER_ERROR",
      },
      { status: 500 }
    );
  }
}
