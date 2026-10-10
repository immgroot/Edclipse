import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.2 — MULTI-CURRENCY BANK TRANSFER CONFIGURATION SERVICE
 * ============================================================================
 *
 * Manages institutional bank transfer credentials across USD, PKR, and INR:
 * - Unlimited bank accounts (including multiple accounts per currency)
 * - New accounts and master bank rail disabled by default
 * - Explicit currency capability verification (`currencyVerified`)
 * - Per-currency default selection & custom display ordering
 * - Safe archiving with historical order/attempt reference protection
 * - Full backward compatibility with legacy single-account SiteSetting fields
 */

export const SUPPORTED_BANK_CURRENCIES = ["USD", "PKR", "INR"] as const;
export type SupportedBankCurrency = (typeof SUPPORTED_BANK_CURRENCIES)[number];

export interface BankAccountRecord {
  id: string;
  nickname: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber: string | null;
  iban: string | null;
  swiftCode: string | null;
  raastId: string | null;
  routingNumber: string | null;
  localMethod: string | null;
  currency: SupportedBankCurrency;
  instructions: string | null;
  currencyVerified: boolean;
  isEnabled: boolean;
  isDefault: boolean;
  isArchived: boolean;
  archivedAt?: Date | null;
  archivedByAdminId?: string | null;
  displayOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
  referencedAttemptsCount?: number;
  isLegacyFallback?: boolean;
}

export interface CreateBankAccountInput {
  nickname?: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber?: string | null;
  iban?: string | null;
  swiftCode?: string | null;
  raastId?: string | null;
  routingNumber?: string | null;
  localMethod?: string | null;
  currency: string;
  instructions?: string | null;
  currencyVerified?: boolean;
  isEnabled?: boolean;
  isDefault?: boolean;
  displayOrder?: number;
  adminId?: string | null;
}

export interface UpdateBankAccountInput {
  nickname?: string | null;
  bankName?: string;
  accountTitle?: string;
  accountNumber?: string | null;
  iban?: string | null;
  swiftCode?: string | null;
  raastId?: string | null;
  routingNumber?: string | null;
  localMethod?: string | null;
  currency?: string;
  instructions?: string | null;
  currencyVerified?: boolean;
  isEnabled?: boolean;
  isDefault?: boolean;
  displayOrder?: number;
  isArchived?: boolean;
  adminId?: string | null;
}

export interface BankTransferConfig {
  bankTransferEnabled: boolean;
  bankName: string | null;
  bankAccountTitle: string | null;
  bankAccountNumber: string | null;
  bankIban: string | null;
  bankSwiftCode: string | null;
  bankRaastId: string | null;
  bankCurrency?: SupportedBankCurrency | null;
  bankCurrencyVerified?: boolean;
  paymentInstructions: string | null;
  isOperational: boolean;
  bankAccounts?: BankAccountRecord[];
  operationalCurrencies?: SupportedBankCurrency[];
}

export interface StudentBankInstructions {
  isAvailable: boolean;
  bankAccountId?: string;
  nickname?: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber: string;
  iban: string | null;
  swiftCode: string | null;
  raastId: string | null;
  routingNumber?: string | null;
  localMethod?: string | null;
  currency: SupportedBankCurrency;
  paymentReference: string;
  instructions: string;
}

export interface StudentBankAccountOption {
  id: string;
  nickname: string | null;
  bankName: string;
  accountTitle: string;
  accountNumber: string | null;
  iban: string | null;
  swiftCode: string | null;
  raastId: string | null;
  routingNumber: string | null;
  localMethod: string | null;
  currency: SupportedBankCurrency;
  instructions: string | null;
  isDefault: boolean;
}

export function normalizeBankCurrency(currency?: string | null): SupportedBankCurrency {
  const upper = (currency || "").trim().toUpperCase();
  if (upper === "USD" || upper === "PKR" || upper === "INR") {
    return upper;
  }
  throw new Error(
    `INVALID_BANK_CURRENCY: Unsupported bank account currency "${currency}". Supported currencies are USD, PKR, INR.`
  );
}

function hasValidDestinationIdentifier(acc: {
  accountNumber?: string | null;
  iban?: string | null;
  raastId?: string | null;
  routingNumber?: string | null;
}): boolean {
  return Boolean(
    acc.accountNumber?.trim() ||
      acc.iban?.trim() ||
      acc.raastId?.trim() ||
      acc.routingNumber?.trim()
  );
}

function formatBankAccountRecord(row: any, referencedCount?: number): BankAccountRecord {
  return {
    id: row.id,
    nickname: row.nickname || null,
    bankName: row.bankName,
    accountTitle: row.accountTitle,
    accountNumber: row.accountNumber || null,
    iban: row.iban || null,
    swiftCode: row.swiftCode || null,
    raastId: row.raastId || null,
    routingNumber: row.routingNumber || null,
    localMethod: row.localMethod || null,
    currency: (row.currency?.toUpperCase() as SupportedBankCurrency) || "PKR",
    instructions: row.instructions || null,
    currencyVerified: Boolean(row.currencyVerified),
    isEnabled: Boolean(row.isEnabled),
    isDefault: Boolean(row.isDefault),
    isArchived: Boolean(row.isArchived),
    archivedAt: row.archivedAt || null,
    archivedByAdminId: row.archivedByAdminId || null,
    displayOrder: typeof row.displayOrder === "number" ? row.displayOrder : 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    referencedAttemptsCount:
      typeof referencedCount === "number"
        ? referencedCount
        : typeof row._count?.paymentAttempts === "number"
        ? row._count.paymentAttempts
        : undefined,
  };
}

/**
 * Lists bank accounts from the database.
 */
export async function listBankAccounts(
  options: {
    includeArchived?: boolean;
    currency?: string;
    onlyEnabled?: boolean;
  } = {},
  dbClient: any = prisma
): Promise<BankAccountRecord[]> {
  if (!dbClient.bankAccount) {
    return [];
  }

  const where: any = {};
  if (!options.includeArchived) {
    where.isArchived = false;
  }
  if (options.currency) {
    where.currency = normalizeBankCurrency(options.currency);
  }
  if (options.onlyEnabled) {
    where.isEnabled = true;
  }

  const rows = await dbClient.bankAccount.findMany({
    where,
    include: {
      _count: {
        select: { paymentAttempts: true },
      },
    },
    orderBy: [
      { isArchived: "asc" },
      { currency: "asc" },
      { isDefault: "desc" },
      { displayOrder: "asc" },
      { createdAt: "asc" },
    ],
  });

  return rows.map((r: any) => formatBankAccountRecord(r));
}

/**
 * Returns eligible, enabled, currency-verified bank accounts for student checkout.
 * Preserves legacy SiteSetting fallback ONLY when zero non-archived BankAccount rows exist.
 */
export async function getEligibleBankAccountsForCurrency(
  currency?: string,
  dbClient: any = prisma
): Promise<BankAccountRecord[]> {
  const settings = await dbClient.siteSetting.findUnique({
    where: { id: "default" },
  });

  if (!settings || !Boolean(settings.bankTransferEnabled)) {
    return [];
  }

  const targetCurrency = currency ? normalizeBankCurrency(currency) : undefined;

  if (dbClient.bankAccount) {
    const totalNonArchivedCount = await dbClient.bankAccount.count({
      where: { isArchived: false },
    });

    if (totalNonArchivedCount > 0) {
      const where: any = {
        isArchived: false,
        isEnabled: true,
        currencyVerified: true,
      };
      if (targetCurrency) {
        where.currency = targetCurrency;
      }

      const rows = await dbClient.bankAccount.findMany({
        where,
        orderBy: [
          { isDefault: "desc" },
          { displayOrder: "asc" },
          { createdAt: "asc" },
        ],
      });

      return rows
        .filter((r: any) => Boolean(r.bankName?.trim()) && Boolean(r.accountTitle?.trim()) && hasValidDestinationIdentifier(r))
        .map((r: any) => formatBankAccountRecord(r));
    }
  }

  // Legacy single-account fallback when zero BankAccount rows are configured:
  // NEVER fabricate currency capability from targetCurrency. The legacy account must be
  // explicitly bound to a verified currency in SiteSetting (bankCurrency + bankCurrencyVerified=true)
  // and must match targetCurrency when a currency is requested.
  const hasLegacyDetails =
    Boolean(settings.bankName?.trim()) &&
    Boolean(settings.bankAccountTitle?.trim()) &&
    (Boolean(settings.bankAccountNumber?.trim()) || Boolean(settings.bankIban?.trim()));

  if (
    !hasLegacyDetails ||
    !settings.bankCurrency ||
    !Boolean(settings.bankCurrencyVerified)
  ) {
    return [];
  }

  let verifiedLegacyCurrency: SupportedBankCurrency;
  try {
    verifiedLegacyCurrency = normalizeBankCurrency(settings.bankCurrency);
  } catch {
    return [];
  }

  if (targetCurrency && verifiedLegacyCurrency !== targetCurrency) {
    return [];
  }

  return [
    {
      id: "legacy-default",
      nickname: settings.bankName?.trim() || "Primary Bank Account",
      bankName: settings.bankName.trim(),
      accountTitle: settings.bankAccountTitle.trim(),
      accountNumber: settings.bankAccountNumber?.trim() || null,
      iban: settings.bankIban?.trim() || null,
      swiftCode: settings.bankSwiftCode?.trim() || null,
      raastId: settings.bankRaastId?.trim() || null,
      routingNumber: null,
      localMethod: settings.bankRaastId?.trim() ? "RAAST" : null,
      currency: verifiedLegacyCurrency,
      instructions: settings.paymentInstructions?.trim() || null,
      currencyVerified: true,
      isEnabled: true,
      isDefault: true,
      isArchived: false,
      displayOrder: 0,
      isLegacyFallback: true,
    },
  ];
}

/**
 * Creates a new BankAccount record.
 * All newly created bank accounts default to `isEnabled: false` for safety.
 */
export async function createBankAccount(
  input: CreateBankAccountInput,
  dbClient: any = prisma
): Promise<BankAccountRecord> {
  const currency = normalizeBankCurrency(input.currency);
  const bankName = input.bankName?.trim() || "";
  const accountTitle = input.accountTitle?.trim() || "";

  if (!bankName) {
    throw new Error("BANK_ACCOUNT_VALIDATION_FAILED: Bank / institution name is required.");
  }
  if (!accountTitle) {
    throw new Error("BANK_ACCOUNT_VALIDATION_FAILED: Account title / beneficiary name is required.");
  }

  const accountNumber = input.accountNumber?.trim() || null;
  const iban = input.iban?.trim() || null;
  const swiftCode = input.swiftCode?.trim() || null;
  const raastId = input.raastId?.trim() || null;
  const routingNumber = input.routingNumber?.trim() || null;
  const localMethod = input.localMethod?.trim() || null;
  const nickname = input.nickname?.trim() || null;
  const instructions = input.instructions?.trim() || null;

  if (!hasValidDestinationIdentifier({ accountNumber, iban, raastId, routingNumber })) {
    throw new Error(
      "BANK_ACCOUNT_VALIDATION_FAILED: At least one account identifier (Account Number, IBAN, Raast ID, or Routing/IFSC/UPI) is required."
    );
  }

  // All new bank accounts are strictly disabled by default on creation
  const currencyVerified = input.currencyVerified === true;
  const isEnabled = false;

  const isDefault = Boolean(input.isDefault);

  const runCreate = async (tx: any) => {
    if (isDefault) {
      await tx.bankAccount.updateMany({
        where: { currency, isArchived: false, isDefault: true },
        data: { isDefault: false },
      });
    }

    const created = await tx.bankAccount.create({
      data: {
        nickname,
        bankName,
        accountTitle,
        accountNumber,
        iban,
        swiftCode,
        raastId,
        routingNumber,
        localMethod,
        currency,
        instructions,
        currencyVerified,
        isEnabled,
        isDefault,
        isArchived: false,
        displayOrder: typeof input.displayOrder === "number" ? input.displayOrder : 0,
        createdByAdminId: input.adminId || null,
        updatedByAdminId: input.adminId || null,
      },
    });

    await createAuditLog({
      action: "BANK_ACCOUNT_CREATED",
      adminId: input.adminId || null,
      client: tx,
      metadata: {
        bankAccountId: created.id,
        bankName: created.bankName,
        nickname: created.nickname,
        currency: created.currency,
        currencyVerified: created.currencyVerified,
        isEnabled: created.isEnabled,
        isDefault: created.isDefault,
      },
    });

    return formatBankAccountRecord(created, 0);
  };

  if (typeof dbClient.$transaction === "function") {
    return await dbClient.$transaction(runCreate);
  }
  return await runCreate(dbClient);
}

/**
 * Updates an existing BankAccount record.
 * Enforces currency verification before enabling and preserves historical attempt snapshots.
 */
export async function updateBankAccount(
  id: string,
  input: UpdateBankAccountInput,
  dbClient: any = prisma
): Promise<BankAccountRecord> {
  const existing = await dbClient.bankAccount.findUnique({
    where: { id },
    include: {
      _count: { select: { paymentAttempts: true } },
    },
  });

  if (!existing) {
    throw new Error(`BANK_ACCOUNT_NOT_FOUND: Bank account "${id}" was not found.`);
  }

  const nextCurrency =
    input.currency !== undefined
      ? normalizeBankCurrency(input.currency)
      : normalizeBankCurrency(existing.currency);

  const nextBankName =
    input.bankName !== undefined ? input.bankName.trim() : existing.bankName;
  const nextAccountTitle =
    input.accountTitle !== undefined ? input.accountTitle.trim() : existing.accountTitle;

  if (!nextBankName) {
    throw new Error("BANK_ACCOUNT_VALIDATION_FAILED: Bank / institution name cannot be empty.");
  }
  if (!nextAccountTitle) {
    throw new Error("BANK_ACCOUNT_VALIDATION_FAILED: Account title cannot be empty.");
  }

  const nextAccountNumber =
    input.accountNumber !== undefined ? input.accountNumber?.trim() || null : existing.accountNumber;
  const nextIban =
    input.iban !== undefined ? input.iban?.trim() || null : existing.iban;
  const nextSwiftCode =
    input.swiftCode !== undefined ? input.swiftCode?.trim() || null : existing.swiftCode;
  const nextRaastId =
    input.raastId !== undefined ? input.raastId?.trim() || null : existing.raastId;
  const nextRoutingNumber =
    input.routingNumber !== undefined ? input.routingNumber?.trim() || null : existing.routingNumber;
  const nextLocalMethod =
    input.localMethod !== undefined ? input.localMethod?.trim() || null : existing.localMethod;
  const nextNickname =
    input.nickname !== undefined ? input.nickname?.trim() || null : existing.nickname;
  const nextInstructions =
    input.instructions !== undefined ? input.instructions?.trim() || null : existing.instructions;

  if (
    !hasValidDestinationIdentifier({
      accountNumber: nextAccountNumber,
      iban: nextIban,
      raastId: nextRaastId,
      routingNumber: nextRoutingNumber,
    })
  ) {
    throw new Error(
      "BANK_ACCOUNT_VALIDATION_FAILED: At least one destination identifier (Account Number, IBAN, Raast ID, or Routing/IFSC/UPI) is required."
    );
  }

  // If currency changed, require explicit currencyVerified confirmation unless provided
  const currencyChanged = nextCurrency !== existing.currency;
  const nextCurrencyVerified =
    input.currencyVerified !== undefined
      ? Boolean(input.currencyVerified)
      : currencyChanged
      ? false
      : Boolean(existing.currencyVerified);

  const nextIsArchived =
    input.isArchived !== undefined ? Boolean(input.isArchived) : Boolean(existing.isArchived);

  let nextIsEnabled =
    input.isEnabled !== undefined ? Boolean(input.isEnabled) : Boolean(existing.isEnabled);

  if (nextIsArchived) {
    nextIsEnabled = false;
  }

  if (nextIsEnabled && !nextCurrencyVerified) {
    throw new Error(
      `BANK_CURRENCY_UNVERIFIED: Cannot enable a ${nextCurrency} bank account without explicit confirmation that the institution supports receiving ${nextCurrency} settlements.`
    );
  }

  const nextIsDefault = nextIsArchived
    ? false
    : input.isDefault !== undefined
    ? Boolean(input.isDefault)
    : Boolean(existing.isDefault);

  const runUpdate = async (tx: any) => {
    if (nextIsDefault) {
      await tx.bankAccount.updateMany({
        where: {
          currency: nextCurrency,
          isArchived: false,
          isDefault: true,
          id: { not: id },
        },
        data: { isDefault: false },
      });
    }

    const updated = await tx.bankAccount.update({
      where: { id },
      data: {
        nickname: nextNickname,
        bankName: nextBankName,
        accountTitle: nextAccountTitle,
        accountNumber: nextAccountNumber,
        iban: nextIban,
        swiftCode: nextSwiftCode,
        raastId: nextRaastId,
        routingNumber: nextRoutingNumber,
        localMethod: nextLocalMethod,
        currency: nextCurrency,
        instructions: nextInstructions,
        currencyVerified: nextCurrencyVerified,
        isEnabled: nextIsEnabled,
        isDefault: nextIsDefault,
        isArchived: nextIsArchived,
        archivedAt: nextIsArchived && !existing.isArchived ? new Date() : nextIsArchived ? existing.archivedAt : null,
        archivedByAdminId: nextIsArchived && !existing.isArchived ? input.adminId || null : nextIsArchived ? existing.archivedByAdminId : null,
        displayOrder:
          typeof input.displayOrder === "number" ? input.displayOrder : existing.displayOrder,
        updatedByAdminId: input.adminId || null,
      },
      include: {
        _count: { select: { paymentAttempts: true } },
      },
    });

    await createAuditLog({
      action: nextIsArchived && !existing.isArchived ? "BANK_ACCOUNT_ARCHIVED" : "BANK_ACCOUNT_UPDATED",
      adminId: input.adminId || null,
      client: tx,
      metadata: {
        bankAccountId: updated.id,
        bankName: updated.bankName,
        nickname: updated.nickname,
        currency: updated.currency,
        currencyVerified: updated.currencyVerified,
        isEnabled: updated.isEnabled,
        isDefault: updated.isDefault,
        isArchived: updated.isArchived,
      },
    });

    return formatBankAccountRecord(updated);
  };

  if (typeof dbClient.$transaction === "function") {
    return await dbClient.$transaction(runUpdate);
  }
  return await runUpdate(dbClient);
}

/**
 * Safely archives or deletes a BankAccount.
 * If the account is referenced by any PaymentAttempt, hard deletion is strictly blocked
 * and only safe archiving is permitted.
 */
export async function archiveOrDeleteBankAccount(
  id: string,
  options: { permanent?: boolean; adminId?: string | null } = {},
  dbClient: any = prisma
): Promise<{ action: "ARCHIVED" | "DELETED"; account?: BankAccountRecord }> {
  const existing = await dbClient.bankAccount.findUnique({
    where: { id },
    include: {
      _count: { select: { paymentAttempts: true } },
    },
  });

  if (!existing) {
    throw new Error(`BANK_ACCOUNT_NOT_FOUND: Bank account "${id}" was not found.`);
  }

  const refCount = existing._count?.paymentAttempts || 0;

  if (options.permanent) {
    if (refCount > 0) {
      throw new Error(
        `BANK_ACCOUNT_REFERENCED: Cannot permanently delete bank account "${existing.bankName}" because it is referenced by ${refCount} payment attempt(s). Archive or disable it instead.`
      );
    }

    await dbClient.bankAccount.delete({ where: { id } });
    await createAuditLog({
      action: "BANK_ACCOUNT_DELETED",
      adminId: options.adminId || null,
      client: dbClient,
      metadata: {
        bankAccountId: id,
        bankName: existing.bankName,
        currency: existing.currency,
      },
    });

    return { action: "DELETED" };
  }

  const archived = await updateBankAccount(
    id,
    {
      isArchived: true,
      isEnabled: false,
      isDefault: false,
      adminId: options.adminId,
    },
    dbClient
  );

  return { action: "ARCHIVED", account: archived };
}

/**
 * Retrieves the complete bank transfer configuration from SiteSetting & BankAccount table.
 * Evaluates whether the rail is operational.
 */
export async function getBankTransferConfig(dbClient: any = prisma): Promise<BankTransferConfig> {
  const settings = await dbClient.siteSetting.findUnique({
    where: { id: "default" },
  });

  const bankAccounts = await listBankAccounts({ includeArchived: true }, dbClient);
  const activeNonArchived = bankAccounts.filter((a) => !a.isArchived);

  if (!settings) {
    return {
      bankTransferEnabled: false,
      bankName: null,
      bankAccountTitle: null,
      bankAccountNumber: null,
      bankIban: null,
      bankSwiftCode: null,
      bankRaastId: null,
      bankCurrency: null,
      bankCurrencyVerified: false,
      paymentInstructions: null,
      isOperational: false,
      bankAccounts,
      operationalCurrencies: [],
    };
  }

  const enabled = Boolean(settings.bankTransferEnabled);
  let legacyCurrency: SupportedBankCurrency | null = null;
  if (settings.bankCurrency) {
    try {
      legacyCurrency = normalizeBankCurrency(settings.bankCurrency);
    } catch {
      legacyCurrency = null;
    }
  }
  const legacyCurrencyVerified = Boolean(settings.bankCurrencyVerified) && Boolean(legacyCurrency);

  let isOperational = false;
  const operationalCurrencies: SupportedBankCurrency[] = [];

  if (activeNonArchived.length > 0) {
    for (const curr of SUPPORTED_BANK_CURRENCIES) {
      const hasCurr = activeNonArchived.some(
        (a) =>
          a.currency === curr &&
          a.isEnabled &&
          a.currencyVerified &&
          Boolean(a.bankName?.trim()) &&
          Boolean(a.accountTitle?.trim()) &&
          hasValidDestinationIdentifier(a)
      );
      if (hasCurr && enabled) {
        operationalCurrencies.push(curr);
      }
    }
    isOperational = enabled && operationalCurrencies.length > 0;
  } else {
    const hasRequiredLegacyDetails =
      Boolean(settings.bankName?.trim()) &&
      Boolean(settings.bankAccountTitle?.trim()) &&
      (Boolean(settings.bankAccountNumber?.trim()) || Boolean(settings.bankIban?.trim()));

    isOperational = enabled && hasRequiredLegacyDetails;
    if (isOperational && legacyCurrency && legacyCurrencyVerified) {
      operationalCurrencies.push(legacyCurrency);
    }
  }

  return {
    bankTransferEnabled: enabled,
    bankName: settings.bankName || null,
    bankAccountTitle: settings.bankAccountTitle || null,
    bankAccountNumber: settings.bankAccountNumber || null,
    bankIban: settings.bankIban || null,
    bankSwiftCode: settings.bankSwiftCode || null,
    bankRaastId: settings.bankRaastId || null,
    bankCurrency: legacyCurrency,
    bankCurrencyVerified: legacyCurrencyVerified,
    paymentInstructions: settings.paymentInstructions || null,
    isOperational,
    bankAccounts,
    operationalCurrencies,
  };
}

/**
 * Checks whether Manual Bank Transfer is enabled and operational.
 * Supports optional currency filtering:
 * - `isBankTransferOperational()` -> true if master toggle is enabled and at least one account is operational
 * - `isBankTransferOperational("USD")` -> true if master toggle is enabled and at least one USD account is operational
 * - `isBankTransferOperational(dbClient)` -> backward compatible with dbClient first arg
 */
export async function isBankTransferOperational(
  currencyOrClient?: string | any,
  maybeClient?: any
): Promise<boolean> {
  let currency: string | undefined;
  let dbClient: any = prisma;

  if (typeof currencyOrClient === "string") {
    currency = currencyOrClient;
    dbClient = maybeClient || prisma;
  } else if (currencyOrClient) {
    dbClient = currencyOrClient;
  }

  if (currency) {
    try {
      const eligible = await getEligibleBankAccountsForCurrency(currency, dbClient);
      return eligible.length > 0;
    } catch {
      return false;
    }
  }

  const config = await getBankTransferConfig(dbClient);
  return config.isOperational;
}

/**
 * Generates sanitized bank transfer instructions for student checkout.
 * Supports selecting a specific bankAccountId and/or filtering by order currency.
 */
export async function getStudentBankInstructions(
  orderNumber: string,
  dbClientOrOptions: any = prisma,
  maybeClient?: any
): Promise<StudentBankInstructions | null> {
  let options: { currency?: string; bankAccountId?: string } = {};
  let dbClient: any = prisma;

  if (
    dbClientOrOptions &&
    typeof dbClientOrOptions === "object" &&
    !("siteSetting" in dbClientOrOptions) &&
    ("$transaction" in dbClientOrOptions === false)
  ) {
    options = dbClientOrOptions;
    dbClient = maybeClient || prisma;
  } else if (dbClientOrOptions) {
    dbClient = dbClientOrOptions;
  }

  const settings = await dbClient.siteSetting.findUnique({
    where: { id: "default" },
  });

  if (!settings || !Boolean(settings.bankTransferEnabled)) {
    return null;
  }

  const eligibleAccounts = await getEligibleBankAccountsForCurrency(options.currency, dbClient);
  let chosen: BankAccountRecord | undefined;

  if (eligibleAccounts.length > 0) {
    if (options.bankAccountId) {
      chosen = eligibleAccounts.find((a) => a.id === options.bankAccountId);
      if (!chosen) {
        return null;
      }
    } else {
      chosen = eligibleAccounts.find((a) => a.isDefault) || eligibleAccounts[0];
    }
  } else if (!options.currency && !options.bankAccountId) {
    // Legacy untyped helper call (when no currency or bankAccountId was requested and zero BankAccount rows exist)
    const totalNonArchivedCount = dbClient.bankAccount
      ? await dbClient.bankAccount.count({ where: { isArchived: false } })
      : 0;
    const hasLegacyDetails =
      Boolean(settings.bankName?.trim()) &&
      Boolean(settings.bankAccountTitle?.trim()) &&
      (Boolean(settings.bankAccountNumber?.trim()) || Boolean(settings.bankIban?.trim()));
    if (totalNonArchivedCount === 0 && hasLegacyDetails) {
      let fallbackCurr: SupportedBankCurrency = "PKR";
      if (settings.bankCurrency) {
        try {
          fallbackCurr = normalizeBankCurrency(settings.bankCurrency);
        } catch {}
      }
      chosen = {
        id: "legacy-default",
        nickname: settings.bankName?.trim() || "Primary Bank Account",
        bankName: settings.bankName.trim(),
        accountTitle: settings.bankAccountTitle.trim(),
        accountNumber: settings.bankAccountNumber?.trim() || null,
        iban: settings.bankIban?.trim() || null,
        swiftCode: settings.bankSwiftCode?.trim() || null,
        raastId: settings.bankRaastId?.trim() || null,
        routingNumber: null,
        localMethod: settings.bankRaastId?.trim() ? "RAAST" : null,
        currency: fallbackCurr,
        instructions: settings.paymentInstructions?.trim() || null,
        currencyVerified: Boolean(settings.bankCurrencyVerified),
        isEnabled: true,
        isDefault: true,
        isArchived: false,
        displayOrder: 0,
        isLegacyFallback: true,
      };
    }
  }

  if (!chosen) {
    return null;
  }

  const primaryAccountDisplay =
    chosen.accountNumber || chosen.iban || chosen.raastId || chosen.routingNumber || "";

  return {
    isAvailable: true,
    bankAccountId: chosen.id,
    nickname: chosen.nickname,
    bankName: chosen.bankName,
    accountTitle: chosen.accountTitle,
    accountNumber: primaryAccountDisplay,
    iban: chosen.iban,
    swiftCode: chosen.swiftCode,
    raastId: chosen.raastId,
    routingNumber: chosen.routingNumber,
    localMethod: chosen.localMethod,
    currency: chosen.currency,
    paymentReference: orderNumber,
    instructions:
      chosen.instructions ||
      settings.paymentInstructions ||
      `Please transfer the exact amount in ${chosen.currency} and include your Order Number (${orderNumber}) in the transfer reference/remarks. Then upload your payment receipt below for verification.`,
  };
}

/**
 * Updates bank transfer configuration in SiteSetting.
 * Supports both (adminId, input, dbClient) and (input, dbClient) call signatures.
 */
export async function updateBankTransferConfig(
  adminIdOrInput: string | Partial<Omit<BankTransferConfig, "isOperational">>,
  inputOrDbClient: any = prisma,
  maybeDbClient: any = prisma
): Promise<BankTransferConfig> {
  const isFirstArgAdminId = typeof adminIdOrInput === "string";
  const input: Partial<Omit<BankTransferConfig, "isOperational">> = isFirstArgAdminId
    ? (inputOrDbClient || {})
    : (adminIdOrInput || {});
  const dbClient: any = isFirstArgAdminId ? maybeDbClient : inputOrDbClient;
  const current = await getBankTransferConfig(dbClient);

  const nextEnabled =
    typeof input.bankTransferEnabled === "boolean"
      ? input.bankTransferEnabled
      : current.bankTransferEnabled;

  const nextBankName =
    input.bankName !== undefined ? input.bankName?.trim() || null : current.bankName;
  const nextTitle =
    input.bankAccountTitle !== undefined
      ? input.bankAccountTitle?.trim() || null
      : current.bankAccountTitle;
  const nextNumber =
    input.bankAccountNumber !== undefined
      ? input.bankAccountNumber?.trim() || null
      : current.bankAccountNumber;
  const nextIban =
    input.bankIban !== undefined ? input.bankIban?.trim() || null : current.bankIban;
  const nextSwift =
    input.bankSwiftCode !== undefined ? input.bankSwiftCode?.trim() || null : current.bankSwiftCode;
  const nextRaast =
    input.bankRaastId !== undefined ? input.bankRaastId?.trim() || null : current.bankRaastId;
  const nextInstructions =
    input.paymentInstructions !== undefined
      ? input.paymentInstructions?.trim() || null
      : current.paymentInstructions;
  const nextBankCurrency =
    input.bankCurrency !== undefined
      ? input.bankCurrency
        ? normalizeBankCurrency(input.bankCurrency)
        : null
      : current.bankCurrency || null;
  const nextBankCurrencyVerified =
    input.bankCurrencyVerified !== undefined
      ? Boolean(input.bankCurrencyVerified) && Boolean(nextBankCurrency)
      : input.bankCurrency !== undefined && input.bankCurrency !== current.bankCurrency
      ? false
      : Boolean(current.bankCurrencyVerified) && Boolean(nextBankCurrency);

  if (nextEnabled) {
    const activeMultiAccounts = (current.bankAccounts || []).filter(
      (a) =>
        !a.isArchived &&
        a.isEnabled &&
        a.currencyVerified &&
        Boolean(a.bankName?.trim()) &&
        Boolean(a.accountTitle?.trim()) &&
        hasValidDestinationIdentifier(a)
    );

    const hasLegacyDetails =
      Boolean(nextBankName) && Boolean(nextTitle) && (Boolean(nextNumber) || Boolean(nextIban));

    if (activeMultiAccounts.length === 0 && !hasLegacyDetails) {
      throw new Error(
        "BANK_CONFIG_INCOMPLETE: Cannot enable Bank Transfer without at least one enabled, verified bank account or complete bank details (Bank Name, Account Title, and Account Number or IBAN)."
      );
    }
  }

  await dbClient.siteSetting.upsert({
    where: { id: "default" },
    update: {
      bankTransferEnabled: nextEnabled,
      bankName: nextBankName,
      bankAccountTitle: nextTitle,
      bankAccountNumber: nextNumber,
      bankIban: nextIban,
      bankSwiftCode: nextSwift,
      bankRaastId: nextRaast,
      bankCurrency: nextBankCurrency,
      bankCurrencyVerified: nextBankCurrencyVerified,
      paymentInstructions: nextInstructions,
    },
    create: {
      id: "default",
      bankTransferEnabled: nextEnabled,
      bankName: nextBankName,
      bankAccountTitle: nextTitle,
      bankAccountNumber: nextNumber,
      bankIban: nextIban,
      bankSwiftCode: nextSwift,
      bankRaastId: nextRaast,
      bankCurrency: nextBankCurrency,
      bankCurrencyVerified: nextBankCurrencyVerified,
      paymentInstructions: nextInstructions,
    },
  });

  if (isFirstArgAdminId && adminIdOrInput) {
    try {
      await createAuditLog({
        action: "BANK_CONFIG_UPDATED",
        adminId: adminIdOrInput,
        client: dbClient,
        metadata: {
          bankTransferEnabled: nextEnabled,
          bankName: nextBankName,
          bankCurrency: nextBankCurrency,
          bankCurrencyVerified: nextBankCurrencyVerified,
          hasAccountNumber: Boolean(nextNumber),
          hasIban: Boolean(nextIban),
        },
      });
    } catch {
      // Ignore if adminId is synthetic and not in User table
    }
  }

  return getBankTransferConfig(dbClient);
}
