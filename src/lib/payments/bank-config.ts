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
  maskedAccountNumber: string | null;
  iban: string | null;
  maskedIban: string | null;
  swiftCode: string | null;
  raastId: string | null;
  routingNumber: string | null;
  localMethod: string | null;
  currency: SupportedBankCurrency;
  instructions: string | null;
  currencyVerified: boolean;
  isEnabled: boolean;
  isDefault: boolean;
  isDefaultForCurrency: boolean;
  isArchived: boolean;
  archivedAt?: Date | null;
  archivedByAdminId?: string | null;
  displayOrder: number;
  createdAt?: Date;
  updatedAt?: Date;
  referencedAttemptsCount: number;
  activeAttemptsCount?: number;
  completedAttemptsCount?: number;
  cancelledOrExpiredAttemptsCount?: number;
  deleteRestrictionReason?: string | null;
  isReceivingLivePayments?: boolean;
  canDelete: boolean;
  isLegacyFallback?: boolean;
}

export type BankAccountStatusFilter = "ALL" | "ENABLED" | "DISABLED" | "ARCHIVED";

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
  action?: "ENABLE" | "DISABLE" | "SET_DEFAULT" | "ARCHIVE" | "RESTORE";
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

/**
 * Masks sensitive bank account numbers and IBANs for safe card display.
 */
export function maskBankIdentifier(
  value?: string | null,
  options: { isIban?: boolean } = {}
): string | null {
  const trimmed = (value || "").trim();
  if (!trimmed) {
    return null;
  }
  const compact = trimmed.replace(/\s+/g, "");
  if (options.isIban && compact.length > 8) {
    return `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`;
  }
  if (compact.length > 4) {
    return `•••• ${compact.slice(-4)}`;
  }
  return "••••";
}

/**
 * Sanitizes a stored JSON bank account snapshot.
 * When `canViewRawCredentials` is false, masks `accountNumber` and `iban`
 * using authoritative maskBankIdentifier, preventing exposure of sensitive banking credentials.
 * Preserves non-sensitive reconciliation metadata (bankName, accountTitle, currency, instructions, swiftCode, raastId, etc.).
 */
export function sanitizeBankSnapshot(
  snapshot: any,
  canViewRawCredentials = false
): any {
  if (!snapshot) {
    return null;
  }
  let parsed = snapshot;
  if (typeof snapshot === "string") {
    try {
      parsed = JSON.parse(snapshot);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") {
    return null;
  }
  if (canViewRawCredentials) {
    return parsed;
  }

  const accountNumber = parsed.accountNumber || null;
  const iban = parsed.iban || null;

  return {
    ...parsed,
    accountNumber: parsed.maskedAccountNumber || maskBankIdentifier(accountNumber),
    maskedAccountNumber: parsed.maskedAccountNumber || maskBankIdentifier(accountNumber),
    iban: parsed.maskedIban || maskBankIdentifier(iban, { isIban: true }),
    maskedIban: parsed.maskedIban || maskBankIdentifier(iban, { isIban: true }),
  };
}

/**
 * Resolves authoritative settlement currency and expected settlement amount (minor units)
 * for a payment order and its payment attempt, strictly enforcing currency isolation and
 * preventing cross-currency fallback leakage across all payment routes.
 */
export function resolveSettlementFinancials(params: {
  order: {
    currency?: string | null;
    amountMinor?: number | null;
    settlementCurrency?: string | null;
    settlementAmountMinor?: number | null;
  };
  attempt?: {
    currency?: string | null;
    settlementCurrency?: string | null;
    settlementAmountMinor?: number | null;
  } | null;
}): {
  orderCurrency: string;
  expectedSettlementCurrency: string;
  expectedSettlementAmountMinor: number;
  attemptSettlementCurrency: string;
  attemptSettlementAmountMinor: number;
} {
  const { order, attempt } = params;

  const orderCur = (order.currency || "").trim().toUpperCase();
  const orderSettleCur = (order.settlementCurrency || "").trim().toUpperCase();
  const attRawSettleCur = (attempt?.settlementCurrency || "").trim().toUpperCase();

  // 1. Attempt settlement currency: explicit attempt currency -> order settlement currency -> order base currency
  const attemptSettlementCurrency = attRawSettleCur || orderSettleCur || orderCur;

  // 2. Attempt settlement amount: strictly require source currency to match target settlement currency
  let attemptSettlementAmountMinor = 0;
  if (typeof attempt?.settlementAmountMinor === "number" && attempt.settlementAmountMinor >= 0) {
    attemptSettlementAmountMinor = attempt.settlementAmountMinor;
  } else if (
    attemptSettlementCurrency &&
    orderSettleCur === attemptSettlementCurrency &&
    typeof order.settlementAmountMinor === "number" &&
    order.settlementAmountMinor >= 0
  ) {
    attemptSettlementAmountMinor = order.settlementAmountMinor;
  } else if (
    attemptSettlementCurrency &&
    orderCur === attemptSettlementCurrency &&
    typeof order.amountMinor === "number" &&
    order.amountMinor >= 0
  ) {
    attemptSettlementAmountMinor = order.amountMinor;
  } else {
    attemptSettlementAmountMinor = 0;
  }

  // 3. Expected overall order settlement currency: explicit attempt currency -> order settlement currency -> order base currency
  const expectedSettlementCurrency = attRawSettleCur || orderSettleCur || orderCur;

  // 4. Expected overall order settlement amount: strictly require source currency to match expectedSettlementCurrency
  let expectedSettlementAmountMinor = 0;
  if (
    expectedSettlementCurrency &&
    attRawSettleCur === expectedSettlementCurrency &&
    typeof attempt?.settlementAmountMinor === "number" &&
    attempt.settlementAmountMinor > 0
  ) {
    expectedSettlementAmountMinor = attempt.settlementAmountMinor;
  } else if (
    expectedSettlementCurrency &&
    orderSettleCur === expectedSettlementCurrency &&
    typeof order.settlementAmountMinor === "number" &&
    order.settlementAmountMinor >= 0
  ) {
    expectedSettlementAmountMinor = order.settlementAmountMinor;
  } else if (
    expectedSettlementCurrency &&
    orderCur === expectedSettlementCurrency &&
    typeof order.amountMinor === "number" &&
    order.amountMinor >= 0
  ) {
    expectedSettlementAmountMinor = order.amountMinor;
  } else {
    expectedSettlementAmountMinor = 0;
  }

  return {
    orderCurrency: orderCur,
    expectedSettlementCurrency,
    expectedSettlementAmountMinor,
    attemptSettlementCurrency,
    attemptSettlementAmountMinor,
  };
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

const isNonPostgresTestMockError = (lockErr: any) =>
  process.env.NODE_ENV === "test" &&
  (String(lockErr?.message || "").includes("sqlite") ||
    String(lockErr?.message || "").includes("SQLite") ||
    String(lockErr?.message || "").includes("syntax error"));

async function acquireCurrencyDefaultLock(tx: any, currency: SupportedBankCurrency) {
  if (typeof tx.$queryRaw !== "function") return;
  const lockKey = `bank_account_default_${currency}`;
  try {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text as locked`;
  } catch (lockErr: any) {
    if (!isNonPostgresTestMockError(lockErr)) {
      throw lockErr;
    }
  }
}

function formatBankAccountRecord(
  row: any,
  referencedCount?: number,
  bankTransferEnabled?: boolean
): BankAccountRecord {
  const accountNumber = row.accountNumber || null;
  const iban = row.iban || null;
  const attemptsList: Array<{ status?: string }> = Array.isArray(row.paymentAttempts)
    ? row.paymentAttempts
    : [];

  let activeAttemptsCount = 0;
  let completedAttemptsCount = 0;
  let cancelledOrExpiredAttemptsCount = 0;

  for (const att of attemptsList) {
    const st = (att?.status || "").toUpperCase();
    if (st === "PAID" || st === "OVERPAID") {
      completedAttemptsCount++;
    } else if (
      st === "PENDING" ||
      st === "AWAITING_PAYMENT" ||
      st === "PROCESSING" ||
      st === "UNDER_REVIEW"
    ) {
      activeAttemptsCount++;
    } else {
      cancelledOrExpiredAttemptsCount++;
    }
  }

  const refCount =
    typeof referencedCount === "number"
      ? referencedCount
      : typeof row._count?.paymentAttempts === "number"
      ? row._count.paymentAttempts
      : attemptsList.length;

  const isDefault = Boolean(row.isDefault) && !Boolean(row.isArchived);
  const isEnabled = Boolean(row.isEnabled) && !Boolean(row.isArchived);
  const currencyVerified = Boolean(row.currencyVerified);

  const deleteRestrictionReason =
    refCount > 0
      ? `Referenced by ${refCount} historical payment attempt(s) (${activeAttemptsCount} active/review, ${completedAttemptsCount} completed, ${cancelledOrExpiredAttemptsCount} cancelled/expired). Permanent deletion is blocked to preserve financial audit records; use Archive instead.`
      : null;

  return {
    id: row.id,
    nickname: row.nickname || null,
    bankName: row.bankName,
    accountTitle: row.accountTitle,
    accountNumber,
    maskedAccountNumber: maskBankIdentifier(accountNumber),
    iban,
    maskedIban: maskBankIdentifier(iban, { isIban: true }),
    swiftCode: row.swiftCode || null,
    raastId: row.raastId || null,
    routingNumber: row.routingNumber || null,
    localMethod: row.localMethod || null,
    currency: (row.currency?.toUpperCase() as SupportedBankCurrency) || "PKR",
    instructions: row.instructions || null,
    currencyVerified,
    isEnabled,
    isDefault,
    isDefaultForCurrency: isDefault,
    isArchived: Boolean(row.isArchived),
    archivedAt: row.archivedAt || null,
    archivedByAdminId: row.archivedByAdminId || null,
    displayOrder: typeof row.displayOrder === "number" ? row.displayOrder : 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    referencedAttemptsCount: refCount,
    activeAttemptsCount,
    completedAttemptsCount,
    cancelledOrExpiredAttemptsCount,
    deleteRestrictionReason,
    isReceivingLivePayments:
      (bankTransferEnabled ?? true) &&
      isEnabled &&
      currencyVerified &&
      hasValidDestinationIdentifier(row),
    canDelete: refCount === 0,
  };
}

/**
 * Lists bank accounts from the database with optional currency and status filters.
 */
export async function listBankAccounts(
  options: {
    includeArchived?: boolean;
    currency?: string;
    onlyEnabled?: boolean;
    status?: BankAccountStatusFilter | string;
  } = {},
  dbClient: any = prisma
): Promise<BankAccountRecord[]> {
  if (!dbClient.bankAccount) {
    return [];
  }

  let bankTransferEnabled = false;
  try {
    if (dbClient.siteSetting) {
      const s = await dbClient.siteSetting.findUnique({ where: { id: "default" } });
      bankTransferEnabled = Boolean(s?.bankTransferEnabled);
    }
  } catch {
    // Ignore
  }

  const where: any = {};
  const normalizedStatus = (options.status || "").trim().toUpperCase();

  if (normalizedStatus === "ENABLED") {
    where.isArchived = false;
    where.isEnabled = true;
  } else if (normalizedStatus === "DISABLED") {
    where.isArchived = false;
    where.isEnabled = false;
  } else if (normalizedStatus === "ARCHIVED") {
    where.isArchived = true;
  } else {
    if (!options.includeArchived) {
      where.isArchived = false;
    }
    if (options.onlyEnabled) {
      where.isEnabled = true;
    }
  }

  if (options.currency && options.currency.trim().toUpperCase() !== "ALL") {
    where.currency = normalizeBankCurrency(options.currency);
  }

  const rows = await dbClient.bankAccount.findMany({
    where,
    include: {
      _count: {
        select: { paymentAttempts: true },
      },
      paymentAttempts: {
        select: { status: true },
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

  return rows.map((r: any) => formatBankAccountRecord(r, undefined, bankTransferEnabled));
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

  const legacyAccountNumber = settings.bankAccountNumber?.trim() || null;
  const legacyIban = settings.bankIban?.trim() || null;

  return [
    {
      id: "legacy-default",
      nickname: settings.bankName?.trim() || "Primary Bank Account",
      bankName: settings.bankName.trim(),
      accountTitle: settings.bankAccountTitle.trim(),
      accountNumber: legacyAccountNumber,
      maskedAccountNumber: maskBankIdentifier(legacyAccountNumber),
      iban: legacyIban,
      maskedIban: maskBankIdentifier(legacyIban, { isIban: true }),
      swiftCode: settings.bankSwiftCode?.trim() || null,
      raastId: settings.bankRaastId?.trim() || null,
      routingNumber: null,
      localMethod: settings.bankRaastId?.trim() ? "RAAST" : null,
      currency: verifiedLegacyCurrency,
      instructions: settings.paymentInstructions?.trim() || null,
      currencyVerified: true,
      isEnabled: true,
      isDefault: true,
      isDefaultForCurrency: true,
      isArchived: false,
      displayOrder: 0,
      referencedAttemptsCount: 0,
      canDelete: false,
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
      await acquireCurrencyDefaultLock(tx, currency);
      await tx.bankAccount.updateMany({
        where: { currency, isDefault: true },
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
 * Enforces currency verification before enabling, atomic per-currency default selection,
 * safe restore without automatic activation, and preserves historical attempt snapshots.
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

  // Normalize explicit action shorthands if supplied
  const normalizedAction = input.action ? String(input.action).trim().toUpperCase() : undefined;
  const resolvedInput: UpdateBankAccountInput = { ...input };
  if (normalizedAction === "ENABLE") {
    resolvedInput.isEnabled = true;
  } else if (normalizedAction === "DISABLE") {
    resolvedInput.isEnabled = false;
  } else if (normalizedAction === "SET_DEFAULT") {
    resolvedInput.isDefault = true;
  } else if (normalizedAction === "ARCHIVE") {
    resolvedInput.isArchived = true;
    resolvedInput.isEnabled = false;
    resolvedInput.isDefault = false;
  } else if (normalizedAction === "RESTORE") {
    resolvedInput.isArchived = false;
    resolvedInput.isEnabled = false;
    resolvedInput.isDefault = false;
  }

  const nextCurrency =
    resolvedInput.currency !== undefined
      ? normalizeBankCurrency(resolvedInput.currency)
      : normalizeBankCurrency(existing.currency);

  const nextBankName =
    resolvedInput.bankName !== undefined ? resolvedInput.bankName.trim() : existing.bankName;
  const nextAccountTitle =
    resolvedInput.accountTitle !== undefined ? resolvedInput.accountTitle.trim() : existing.accountTitle;

  if (!nextBankName) {
    throw new Error("BANK_ACCOUNT_VALIDATION_FAILED: Bank / institution name cannot be empty.");
  }
  if (!nextAccountTitle) {
    throw new Error("BANK_ACCOUNT_VALIDATION_FAILED: Account title cannot be empty.");
  }

  const nextAccountNumber =
    resolvedInput.accountNumber !== undefined ? resolvedInput.accountNumber?.trim() || null : existing.accountNumber;
  const nextIban =
    resolvedInput.iban !== undefined ? resolvedInput.iban?.trim() || null : existing.iban;
  const nextSwiftCode =
    resolvedInput.swiftCode !== undefined ? resolvedInput.swiftCode?.trim() || null : existing.swiftCode;
  const nextRaastId =
    resolvedInput.raastId !== undefined ? resolvedInput.raastId?.trim() || null : existing.raastId;
  const nextRoutingNumber =
    resolvedInput.routingNumber !== undefined ? resolvedInput.routingNumber?.trim() || null : existing.routingNumber;
  const nextLocalMethod =
    resolvedInput.localMethod !== undefined ? resolvedInput.localMethod?.trim() || null : existing.localMethod;
  const nextNickname =
    resolvedInput.nickname !== undefined ? resolvedInput.nickname?.trim() || null : existing.nickname;
  const nextInstructions =
    resolvedInput.instructions !== undefined ? resolvedInput.instructions?.trim() || null : existing.instructions;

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
    resolvedInput.currencyVerified !== undefined
      ? Boolean(resolvedInput.currencyVerified)
      : currencyChanged
      ? false
      : Boolean(existing.currencyVerified);

  const nextIsArchived =
    resolvedInput.isArchived !== undefined ? Boolean(resolvedInput.isArchived) : Boolean(existing.isArchived);

  const isRestoringFromArchive = Boolean(existing.isArchived) && !nextIsArchived;
  const isArchivingNow = !Boolean(existing.isArchived) && nextIsArchived;

  // Reject attempts to enable or set default on an account that remains archived
  if (nextIsArchived && !isArchivingNow) {
    if (resolvedInput.isEnabled === true) {
      throw new Error(
        "BANK_ACCOUNT_ARCHIVED_ERROR: Cannot enable an archived bank account. Restore the account first."
      );
    }
    if (resolvedInput.isDefault === true) {
      throw new Error(
        "BANK_ACCOUNT_ARCHIVED_ERROR: Cannot set an archived bank account as default. Restore the account first."
      );
    }
  }

  let nextIsEnabled =
    isRestoringFromArchive
      ? false // Restored accounts never auto-activate; must be explicitly enabled after restore
      : resolvedInput.isEnabled !== undefined
      ? Boolean(resolvedInput.isEnabled)
      : Boolean(existing.isEnabled);

  if (nextIsArchived) {
    nextIsEnabled = false;
  }

  if (nextIsEnabled && !nextCurrencyVerified) {
    throw new Error(
      `BANK_CURRENCY_UNVERIFIED: Cannot enable a ${nextCurrency} bank account without explicit confirmation that the institution supports receiving ${nextCurrency} settlements.`
    );
  }

  const nextIsDefault =
    nextIsArchived || isRestoringFromArchive
      ? false
      : resolvedInput.isDefault !== undefined
      ? Boolean(resolvedInput.isDefault)
      : Boolean(existing.isDefault);

  const runUpdate = async (tx: any) => {
    // Acquire deterministic currency-level advisory lock(s) before mutating default state or currency
    if (nextIsDefault || existing.isDefault || currencyChanged) {
      const currenciesToLock = Array.from(
        new Set<SupportedBankCurrency>([
          normalizeBankCurrency(existing.currency),
          nextCurrency,
        ])
      ).sort();
      for (const curr of currenciesToLock) {
        await acquireCurrencyDefaultLock(tx, curr);
      }
    }

    if (nextIsDefault) {
      await tx.bankAccount.updateMany({
        where: {
          currency: nextCurrency,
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
        archivedAt: isArchivingNow ? new Date() : nextIsArchived ? existing.archivedAt : null,
        archivedByAdminId: isArchivingNow
          ? resolvedInput.adminId || null
          : nextIsArchived
          ? existing.archivedByAdminId
          : null,
        displayOrder:
          typeof resolvedInput.displayOrder === "number"
            ? resolvedInput.displayOrder
            : existing.displayOrder,
        updatedByAdminId: resolvedInput.adminId || null,
      },
      include: {
        _count: { select: { paymentAttempts: true } },
        paymentAttempts: { select: { status: true } },
      },
    });

    const auditAction = isArchivingNow
      ? "BANK_ACCOUNT_ARCHIVED"
      : isRestoringFromArchive
      ? "BANK_ACCOUNT_RESTORED"
      : "BANK_ACCOUNT_UPDATED";

    await createAuditLog({
      action: auditAction,
      adminId: resolvedInput.adminId || null,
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
 * Safely archives or permanently deletes a BankAccount.
 * If the account is referenced by any PaymentAttempt (via foreign key or snapshot),
 * permanent deletion is strictly blocked (HTTP 409) and only safe archiving is permitted.
 */
export async function archiveOrDeleteBankAccount(
  id: string,
  options: { permanent?: boolean; adminId?: string | null } = {},
  dbClient: any = prisma
): Promise<{ action: "ARCHIVED" | "DELETED"; account?: BankAccountRecord }> {
  if (!options.permanent) {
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

  const runPermanentDelete = async (tx: any) => {
    if (typeof tx.$queryRaw === "function") {
      try {
        await tx.$queryRaw`SELECT id FROM "BankAccount" WHERE id = ${id} FOR UPDATE`;
      } catch (lockErr: any) {
        if (!isNonPostgresTestMockError(lockErr)) {
          throw lockErr;
        }
      }
    }

    const existing = await tx.bankAccount.findUnique({
      where: { id },
      include: {
        _count: { select: { paymentAttempts: true } },
      },
    });

    if (!existing) {
      throw new Error(`BANK_ACCOUNT_NOT_FOUND: Bank account "${id}" was not found.`);
    }

    let snapshotRefCount = 0;
    if (tx.paymentAttempt && typeof tx.paymentAttempt.count === "function") {
      snapshotRefCount = await tx.paymentAttempt.count({
        where: {
          OR: [
            { bankAccountId: id },
            { bankAccountSnapshot: { contains: id } },
          ],
        },
      });
    }

    const refCount = Math.max(existing._count?.paymentAttempts || 0, snapshotRefCount);

    if (refCount > 0) {
      throw new Error(
        `BANK_ACCOUNT_REFERENCED: Cannot permanently delete bank account "${existing.bankName}" because it is referenced by ${refCount} payment attempt(s). Archive or disable it instead.`
      );
    }

    await tx.bankAccount.delete({ where: { id } });
    await createAuditLog({
      action: "BANK_ACCOUNT_DELETED",
      adminId: options.adminId || null,
      client: tx,
      metadata: {
        bankAccountId: id,
        bankName: existing.bankName,
        nickname: existing.nickname,
        currency: existing.currency,
      },
    });

    return { action: "DELETED" as const };
  };

  if (typeof dbClient.$transaction === "function") {
    return await dbClient.$transaction(runPermanentDelete);
  }
  return await runPermanentDelete(dbClient);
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
      const legacyAccNum = settings.bankAccountNumber?.trim() || null;
      const legacyIban = settings.bankIban?.trim() || null;
      chosen = {
        id: "legacy-default",
        nickname: settings.bankName?.trim() || "Primary Bank Account",
        bankName: settings.bankName.trim(),
        accountTitle: settings.bankAccountTitle.trim(),
        accountNumber: legacyAccNum,
        maskedAccountNumber: maskBankIdentifier(legacyAccNum),
        iban: legacyIban,
        maskedIban: maskBankIdentifier(legacyIban, { isIban: true }),
        swiftCode: settings.bankSwiftCode?.trim() || null,
        raastId: settings.bankRaastId?.trim() || null,
        routingNumber: null,
        localMethod: settings.bankRaastId?.trim() ? "RAAST" : null,
        currency: fallbackCurr,
        instructions: settings.paymentInstructions?.trim() || null,
        currencyVerified: Boolean(settings.bankCurrencyVerified),
        isEnabled: true,
        isDefault: true,
        isDefaultForCurrency: true,
        isArchived: false,
        displayOrder: 0,
        referencedAttemptsCount: 0,
        canDelete: false,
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
