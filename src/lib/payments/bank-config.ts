import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — TRUSTED BANK CONFIGURATION SERVICE
 * ============================================================================
 *
 * Rules:
 * 1. Bank account details must come from trusted server-side configuration.
 * 2. Never hardcode personal banking information.
 * 3. Never expose internal account configurations to unauthorized public callers.
 * 4. Bank transfer is disabled by default until explicitly enabled by staff.
 */

export interface BankTransferConfig {
  bankTransferEnabled: boolean;
  bankName: string | null;
  bankAccountTitle: string | null;
  bankAccountNumber: string | null;
  bankIban: string | null;
  bankSwiftCode: string | null;
  bankRaastId: string | null;
  paymentInstructions: string | null;
}

export interface StudentBankInstructions {
  isAvailable: boolean;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban?: string | null;
  swiftCode?: string | null;
  raastId?: string | null;
  paymentReference: string;
  instructions: string;
}

/**
 * Fetches authoritative bank configuration from the database.
 */
export async function getBankTransferConfig(dbClient: any = prisma): Promise<BankTransferConfig> {
  const setting = await dbClient.siteSetting.findUnique({
    where: { id: "default" },
    select: {
      bankTransferEnabled: true,
      bankName: true,
      bankAccountTitle: true,
      bankAccountNumber: true,
      bankIban: true,
      bankSwiftCode: true,
      bankRaastId: true,
      paymentInstructions: true,
    },
  });

  return {
    bankTransferEnabled: Boolean(setting?.bankTransferEnabled),
    bankName: setting?.bankName || null,
    bankAccountTitle: setting?.bankAccountTitle || null,
    bankAccountNumber: setting?.bankAccountNumber || null,
    bankIban: setting?.bankIban || null,
    bankSwiftCode: setting?.bankSwiftCode || null,
    bankRaastId: setting?.bankRaastId || null,
    paymentInstructions: setting?.paymentInstructions || null,
  };
}

/**
 * Determines whether Bank Transfer is operational for checkout.
 */
export async function isBankTransferOperational(dbClient: any = prisma): Promise<boolean> {
  const config = await getBankTransferConfig(dbClient);
  if (!config.bankTransferEnabled) {
    return false;
  }
  // Must have at least bank name, title, and an account number or IBAN
  const hasDetails = Boolean(
    config.bankName &&
    config.bankAccountTitle &&
    (config.bankAccountNumber || config.bankIban)
  );
  return hasDetails;
}

/**
 * Generates student-facing payment instructions binding the unique order reference.
 */
export async function getStudentBankInstructions(
  orderNumber: string,
  dbClient: any = prisma
): Promise<StudentBankInstructions | null> {
  const config = await getBankTransferConfig(dbClient);
  if (!config.bankTransferEnabled) {
    return null;
  }

  const bankName = config.bankName || "Edclipse Official Account";
  const accountTitle = config.bankAccountTitle || "Edclipse Education";
  const accountNumber = config.bankAccountNumber || "Contact Support";

  return {
    isAvailable: true,
    bankName,
    accountTitle,
    accountNumber,
    iban: config.bankIban,
    swiftCode: config.bankSwiftCode,
    raastId: config.bankRaastId,
    paymentReference: orderNumber,
    instructions:
      config.paymentInstructions ||
      `Please transfer the exact amount and write "${orderNumber}" in the payment reference/remarks. Then upload your transfer receipt below.`,
  };
}

/**
 * Admin action to update bank configuration.
 */
export async function updateBankTransferConfig(
  adminId: string,
  data: Partial<BankTransferConfig>,
  dbClient: any = prisma
) {
  const updated = await dbClient.siteSetting.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      bankTransferEnabled: data.bankTransferEnabled ?? false,
      bankName: data.bankName || null,
      bankAccountTitle: data.bankAccountTitle || null,
      bankAccountNumber: data.bankAccountNumber || null,
      bankIban: data.bankIban || null,
      bankSwiftCode: data.bankSwiftCode || null,
      bankRaastId: data.bankRaastId || null,
      paymentInstructions: data.paymentInstructions || null,
    },
    update: {
      ...(data.bankTransferEnabled !== undefined && { bankTransferEnabled: data.bankTransferEnabled }),
      ...(data.bankName !== undefined && { bankName: data.bankName }),
      ...(data.bankAccountTitle !== undefined && { bankAccountTitle: data.bankAccountTitle }),
      ...(data.bankAccountNumber !== undefined && { bankAccountNumber: data.bankAccountNumber }),
      ...(data.bankIban !== undefined && { bankIban: data.bankIban }),
      ...(data.bankSwiftCode !== undefined && { bankSwiftCode: data.bankSwiftCode }),
      ...(data.bankRaastId !== undefined && { bankRaastId: data.bankRaastId }),
      ...(data.paymentInstructions !== undefined && { paymentInstructions: data.paymentInstructions }),
    },
  });

  await createAuditLog({
    action: "BANK_CONFIG_UPDATED",
    adminId,
    client: dbClient,
    metadata: {
      bankTransferEnabled: updated.bankTransferEnabled,
      bankName: updated.bankName,
      hasAccountNumber: Boolean(updated.bankAccountNumber),
      hasIban: Boolean(updated.bankIban),
    },
  });

  return updated;
}
