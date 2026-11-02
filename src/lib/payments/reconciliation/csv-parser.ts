/**
 * Edclipse Payments 5.0 — Multi-Format CSV Bank Statement Parser
 *
 * Implements strict, decimal-safe bank statement parsing for Pakistani (Meezan, HBL, Alfalah, SCB)
 * and international (Wise, SCB Global) statements:
 * - RFC 4180 compliant tokenizer supporting quoted cells, escaped quotes, and multiline text.
 * - Decimal-safe BigInt minor unit parsing (zero floating-point math).
 * - Automatic preset detection with strict heuristic scoring (never silently guesses when uncertain).
 * - Anti-formula-injection (DDE) sanitization on all narrative and reference text.
 * - Stage 1 3-tier cryptographic fingerprinting (TXID, Balance Continuity, Ambiguous Content).
 * - Strict limits: 5 MB file size, 5,000 rows, 1,000 characters per field.
 */

import {
  computeAuthoritativeTxidFingerprint,
  computeBalanceContinuityFingerprint,
  computeAmbiguousContentSignature,
  classifyFingerprintTier,
  sanitizeFormulaInjection,
  type BankPresetKey,
  type CsvColumnMapping,
} from "@edclipse/contracts";
import {
  MAX_STATEMENT_FILE_SIZE_BYTES,
  MAX_STATEMENT_ROW_COUNT,
  MAX_FIELD_LENGTH,
  ALLOWED_STATEMENT_CURRENCIES,
  type AllowedStatementCurrency,
  type ParsedStatementLine,
  type ParsedStatementResult,
  type CsvParserOptions,
} from "./types";

// ==============================================================================
// PRESET COLUMN DEFINITIONS & MATCHER HEURISTICS
// ==============================================================================

interface PresetDefinition {
  name: BankPresetKey;
  defaultCurrency: AllowedStatementCurrency;
  mapping: CsvColumnMapping;
  // Keywords expected in header row to positively identify this preset
  signatureKeywords: string[];
  requiredKeywords: string[];
}

const PRESET_DEFINITIONS: Record<BankPresetKey, PresetDefinition> = {
  MEEZAN_BANK_PKR: {
    name: "MEEZAN_BANK_PKR",
    defaultCurrency: "PKR",
    mapping: {
      dateColumn: "date",
      narrativeColumn: "transaction details",
      referenceColumn: "cheque/ref number",
      creditColumn: "credit",
      debitColumn: "debit",
      balanceColumn: "balance",
      dateFormat: "DD-MM-YYYY",
    },
    signatureKeywords: ["transaction details", "cheque/ref", "balance"],
    requiredKeywords: ["credit", "debit"],
  },
  HBL_PKR: {
    name: "HBL_PKR",
    defaultCurrency: "PKR",
    mapping: {
      dateColumn: "date",
      narrativeColumn: "description",
      referenceColumn: "reference no",
      creditColumn: "credit",
      debitColumn: "debit",
      balanceColumn: "balance",
      dateFormat: "DD-MMM-YYYY",
    },
    signatureKeywords: ["reference no", "description", "balance"],
    requiredKeywords: ["credit", "debit"],
  },
  BANK_ALFALAH_PKR: {
    name: "BANK_ALFALAH_PKR",
    defaultCurrency: "PKR",
    mapping: {
      dateColumn: "transaction date",
      narrativeColumn: "description",
      referenceColumn: "instrument / ref no",
      creditColumn: "credit",
      debitColumn: "debit",
      balanceColumn: "balance",
      dateFormat: "DD/MM/YYYY",
    },
    signatureKeywords: ["instrument / ref no", "transaction date"],
    requiredKeywords: ["credit", "debit"],
  },
  STANDARD_CHARTERED_PKR: {
    name: "STANDARD_CHARTERED_PKR",
    defaultCurrency: "PKR",
    mapping: {
      dateColumn: "date",
      narrativeColumn: "description",
      referenceColumn: "reference",
      creditColumn: "deposit",
      debitColumn: "withdrawal",
      balanceColumn: "balance",
      dateFormat: "DD/MM/YYYY",
    },
    signatureKeywords: ["withdrawal", "deposit", "balance"],
    requiredKeywords: ["deposit", "withdrawal"],
  },
  WISE_MULTI_CURRENCY: {
    name: "WISE_MULTI_CURRENCY",
    defaultCurrency: "USD",
    mapping: {
      dateColumn: "date",
      narrativeColumn: "description",
      referenceColumn: "transferwise id",
      amountColumn: "amount",
      balanceColumn: "running balance",
      dateFormat: "YYYY-MM-DD",
    },
    signatureKeywords: ["transferwise id", "running balance"],
    requiredKeywords: ["transferwise id", "amount"],
  },
  STANDARD_CHARTERED_GLOBAL_USD: {
    name: "STANDARD_CHARTERED_GLOBAL_USD",
    defaultCurrency: "USD",
    mapping: {
      dateColumn: "date",
      valueDateColumn: "value date",
      narrativeColumn: "description",
      referenceColumn: "reference",
      creditColumn: "credit",
      debitColumn: "debit",
      balanceColumn: "balance",
      dateFormat: "DD/MM/YYYY",
    },
    signatureKeywords: ["value date", "credit", "debit", "balance"],
    requiredKeywords: ["value date", "credit"],
  },
  GENERIC_CSV: {
    name: "GENERIC_CSV",
    defaultCurrency: "USD",
    mapping: {
      dateColumn: "date",
      narrativeColumn: "description",
      creditColumn: "credit",
      debitColumn: "debit",
    },
    signatureKeywords: [],
    requiredKeywords: [],
  },
};

// ==============================================================================
// DECIMAL-SAFE AMOUNT PARSER (ZERO FLOATING POINT MATH)
// ==============================================================================

/**
 * Parses raw money string into strictly positive BigInt minor units (e.g. cents, paisas).
 * Supports both standard format ("1,234.50") and European format ("1.234,50").
 * Traps floating point overflow and precision attacks (rejects >2 decimal places).
 */
export function parseDecimalSafeAmountMinor(raw: string): bigint {
  if (!raw || typeof raw !== "string") {
    throw new Error("Amount must be a non-empty string.");
  }

  // Strip currency prefixes and symbols safely
  let cleaned = raw
    .trim()
    .replace(/^(?:PKR|USD|INR|EUR|GBP|Rs\.?)\s*/i, "")
    .replace(/[$€£₹\s]/g, "");

  if (!cleaned) {
    throw new Error("Amount cannot be empty after stripping symbols.");
  }

  // Check for negative sign or DR/CR suffix
  let isNegative = false;
  if (cleaned.startsWith("-") || cleaned.startsWith("(")) {
    isNegative = true;
    cleaned = cleaned.replace(/^[-()]+|[-()]+$/g, "").trim();
  } else if (/[CD]R$/i.test(cleaned)) {
    if (/DR$/i.test(cleaned)) {
      isNegative = true;
    }
    cleaned = cleaned.replace(/[CD]R$/i, "").trim();
  }

  // Detect delimiter format: standard (comma thousands, dot decimal) vs European (dot thousands, comma decimal)
  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");

  let integerPartStr = "";
  let fractionalPartStr = "";

  if (hasComma && hasDot) {
    const lastCommaIndex = cleaned.lastIndexOf(",");
    const lastDotIndex = cleaned.lastIndexOf(".");
    if (lastCommaIndex > lastDotIndex) {
      // European: 1.250,50
      cleaned = cleaned.replace(/\./g, ""); // remove dots
      const parts = cleaned.split(",");
      integerPartStr = parts[0] || "0";
      fractionalPartStr = parts[1] || "";
    } else {
      // Standard: 1,250.50
      cleaned = cleaned.replace(/,/g, ""); // remove commas
      const parts = cleaned.split(".");
      integerPartStr = parts[0] || "0";
      fractionalPartStr = parts[1] || "";
    }
  } else if (hasComma) {
    const parts = cleaned.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      // Decimal comma: "500,50" or "500,5"
      integerPartStr = parts[0] || "0";
      fractionalPartStr = parts[1] || "";
    } else {
      // Thousands comma: "1,000" or "1,000,000"
      cleaned = cleaned.replace(/,/g, "");
      integerPartStr = cleaned;
      fractionalPartStr = "";
    }
  } else if (hasDot) {
    const parts = cleaned.split(".");
    if (parts.length === 2) {
      integerPartStr = parts[0] || "0";
      fractionalPartStr = parts[1] || "";
    } else {
      throw new Error(`Malformed amount string with multiple decimal points: "${raw}"`);
    }
  } else {
    // Pure integer: "500"
    integerPartStr = cleaned;
    fractionalPartStr = "";
  }

  // Validate only digits remain
  if (!/^\d+$/.test(integerPartStr)) {
    throw new Error(`Invalid numeric characters in amount integer part: "${raw}"`);
  }
  if (fractionalPartStr && !/^\d+$/.test(fractionalPartStr)) {
    throw new Error(`Invalid numeric characters in amount fractional part: "${raw}"`);
  }

  // Precision check: reject >2 decimal digits to prevent sub-cent/paisa rounding ambiguity
  if (fractionalPartStr.length > 2) {
    throw new Error(
      `INVALID_DECIMAL_PRECISION: Amount "${raw}" exceeds 2 decimal places (${fractionalPartStr.length} digits).`
    );
  }

  // Pad fractional part to exactly 2 digits
  fractionalPartStr = fractionalPartStr.padEnd(2, "0");

  const combinedStr = integerPartStr + fractionalPartStr;
  const result = BigInt(combinedStr);

  return isNegative ? -result : result;
}

// ==============================================================================
// DATE PARSER (NORMALIZES TO UTC CALENDAR MIDNIGHT)
// ==============================================================================

const MONTH_NAMES: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

export function parseStatementDate(dateStr: string, preferredFormat?: string): Date {
  if (!dateStr || typeof dateStr !== "string") {
    throw new Error("Date string must be a non-empty string.");
  }

  const trimmed = dateStr.trim();

  // 1. ISO format: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    return createUtcMidnightDate(year, month, day, trimmed);
  }

  // 2. Named month format: DD-MMM-YYYY or DD/MMM/YYYY (e.g. 01-Nov-2026, 15-OCT-26)
  const namedMonthMatch = trimmed.match(/^(\d{1,2})[-/.\s]([A-Za-z]{3})[-/.\s](\d{2,4})/);
  if (namedMonthMatch) {
    const day = parseInt(namedMonthMatch[1], 10);
    const monthKey = namedMonthMatch[2].toLowerCase();
    const month = MONTH_NAMES[monthKey];
    if (month === undefined) {
      throw new Error(`Unrecognized month abbreviation: "${namedMonthMatch[2]}" in "${trimmed}"`);
    }
    let year = parseInt(namedMonthMatch[3], 10);
    if (year < 100) year += 2000;
    return createUtcMidnightDate(year, month, day, trimmed);
  }

  // 3. Delimited numeric format: DD/MM/YYYY vs MM/DD/YYYY
  const delimitedMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (delimitedMatch) {
    const part1 = parseInt(delimitedMatch[1], 10);
    const part2 = parseInt(delimitedMatch[2], 10);
    let year = parseInt(delimitedMatch[3], 10);
    if (year < 100) year += 2000;

    let day: number;
    let month: number;

    if (preferredFormat && preferredFormat.toUpperCase().startsWith("MM")) {
      // MM/DD/YYYY
      month = part1 - 1;
      day = part2;
    } else {
      // Default standard international: DD/MM/YYYY
      day = part1;
      month = part2 - 1;
    }

    return createUtcMidnightDate(year, month, day, trimmed);
  }

  throw new Error(`UNSUPPORTED_DATE_FORMAT: Unable to parse date "${trimmed}".`);
}

function createUtcMidnightDate(year: number, monthIndex: number, day: number, rawInput: string): Date {
  if (year < 2000 || year > 2099) {
    throw new Error(`Date year out of valid range (2000-2099): ${year} in "${rawInput}"`);
  }
  if (monthIndex < 0 || monthIndex > 11) {
    throw new Error(`Invalid month index: ${monthIndex + 1} in "${rawInput}"`);
  }
  if (day < 1 || day > 31) {
    throw new Error(`Invalid day: ${day} in "${rawInput}"`);
  }

  const d = new Date(Date.UTC(year, monthIndex, day, 0, 0, 0, 0));
  // Check if JavaScript rolled over (e.g. Feb 31 -> Mar 3)
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== monthIndex || d.getUTCDate() !== day) {
    throw new Error(`Calendar date overflow: "${rawInput}"`);
  }
  return d;
}

// ==============================================================================
// REFERENCE & ORDER NUMBER EXTRACTOR
// ==============================================================================

export interface ExtractedMetadata {
  extractedReference: string | null;
  bankTransactionId: string | null;
  counterpartyName: string | null;
  counterpartyAccount: string | null;
}

export function extractReferenceMetadata(
  narrative: string,
  referenceField?: string | null
): ExtractedMetadata {
  const combined = [referenceField || "", narrative || ""].join(" ").trim();

  let extractedReference: string | null = null;
  let bankTransactionId: string | null = null;
  let counterpartyAccount: string | null = null;

  // 1. Order Number Extraction (ORD-XXXXX or ord_xxxx, supporting hyphens and underscores)
  const orderMatch =
    combined.match(/\b(ORD-[A-Z0-9_-]{3,30})\b/i) ||
    combined.match(/\b(ord_[a-z0-9_-]{3,40})\b/i);
  if (orderMatch) {
    extractedReference = orderMatch[1].toUpperCase();
  }

  // 2. Raast / UTR / FT Reference Extraction
  const raastMatch = combined.match(/\b(?:RAAST|RAST)[:\s-]*([0-9]{10,24})\b/i);
  const utrMatch = combined.match(/\b(?:UTR|FT|TXN)[:\s-]*([A-Z0-9]{10,26})\b/i);

  if (raastMatch) {
    bankTransactionId = raastMatch[1];
  } else if (utrMatch) {
    bankTransactionId = utrMatch[1];
  } else if (referenceField && referenceField.trim().length >= 4) {
    // If the bank provided an explicit reference column and it's not a generic placeholder
    const cleanRef = referenceField.trim();
    if (!/^(NONE|N\/A|NA|0|-|\.)$/i.test(cleanRef)) {
      bankTransactionId = cleanRef;
    }
  }

  // 3. Counterparty Account Masking (Extract IBAN or account number and mask)
  const ibanMatch = combined.match(/\b([A-Z]{2}\d{2}[A-Z0-9]{12,30})\b/);
  if (ibanMatch) {
    const rawIban = ibanMatch[1];
    counterpartyAccount = `****${rawIban.slice(-4)}`;
  } else {
    const acctMatch = combined.match(/\b(?:A\/C|ACC|ACCT)[:\s-]*([0-9]{8,18})\b/i);
    if (acctMatch) {
      counterpartyAccount = `****${acctMatch[1].slice(-4)}`;
    }
  }

  return {
    extractedReference,
    bankTransactionId,
    counterpartyName: null,
    counterpartyAccount,
  };
}

// ==============================================================================
// RFC 4180 CSV TOKENIZER
// ==============================================================================

export function tokenizeCsv(
  csvContent: string,
  delimiter: string = ","
): string[][] {
  // Strip UTF-8 BOM if present
  let text = csvContent;
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  if (Buffer.byteLength(text, "utf8") > MAX_STATEMENT_FILE_SIZE_BYTES) {
    throw new Error(
      `FILE_EXCEEDS_MAX_SIZE: CSV file exceeds maximum allowed size of ${
        MAX_STATEMENT_FILE_SIZE_BYTES / (1024 * 1024)
      } MB.`
    );
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          // Escaped quote: "" -> "
          currentField += '"';
          i += 2;
          continue;
        } else {
          // End of quote
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentField += char;
        if (currentField.length > MAX_FIELD_LENGTH) {
          throw new Error(
            `FIELD_LENGTH_EXCEEDED: CSV field exceeds maximum length of ${MAX_FIELD_LENGTH} characters.`
          );
        }
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === delimiter) {
        currentRow.push(currentField);
        currentField = "";
        i++;
        continue;
      } else if (char === "\r") {
        if (i + 1 < len && text[i + 1] === "\n") {
          i++;
        }
        currentRow.push(currentField);
        currentField = "";
        rows.push(currentRow);
        currentRow = [];
        if (rows.length > MAX_STATEMENT_ROW_COUNT) {
          throw new Error(
            `STATEMENT_EXCEEDS_ROW_LIMIT: CSV statement exceeds maximum limit of ${MAX_STATEMENT_ROW_COUNT} rows.`
          );
        }
        i++;
        continue;
      } else if (char === "\n") {
        currentRow.push(currentField);
        currentField = "";
        rows.push(currentRow);
        currentRow = [];
        if (rows.length > MAX_STATEMENT_ROW_COUNT) {
          throw new Error(
            `STATEMENT_EXCEEDS_ROW_LIMIT: CSV statement exceeds maximum limit of ${MAX_STATEMENT_ROW_COUNT} rows.`
          );
        }
        i++;
        continue;
      } else {
        currentField += char;
        if (currentField.length > MAX_FIELD_LENGTH) {
          throw new Error(
            `FIELD_LENGTH_EXCEEDED: CSV field exceeds maximum length of ${MAX_FIELD_LENGTH} characters.`
          );
        }
        i++;
        continue;
      }
    }
  }

  // Push final field and row if any remained
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Filter out empty rows (e.g. trailing newlines)
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

// ==============================================================================
// DELIMITER & PRESET DETECTION
// ==============================================================================

export function detectDelimiter(firstFewLines: string): string {
  const candidates = [",", ";", "\t"];
  let bestDelimiter = ",";
  let maxCount = -1;

  for (const delim of candidates) {
    // Count occurrences outside quotes in the first line
    const firstLine = firstFewLines.split(/\r?\n/)[0] || "";
    let count = 0;
    let inQuote = false;
    for (let i = 0; i < firstLine.length; i++) {
      if (firstLine[i] === '"') inQuote = !inQuote;
      else if (!inQuote && firstLine[i] === delim) count++;
    }
    if (count > maxCount) {
      maxCount = count;
      bestDelimiter = delim;
    }
  }
  return bestDelimiter;
}

export function detectPresetFromHeaders(
  headerRow: string[]
): { preset: BankPresetKey; confidence: number } | null {
  const normalizedHeaders = headerRow.map((h) => h.trim().toLowerCase());
  const headerJoined = normalizedHeaders.join(" ");

  let bestMatch: BankPresetKey | null = null;
  let highestScore = 0;

  for (const [key, def] of Object.entries(PRESET_DEFINITIONS)) {
    if (key === "GENERIC_CSV") continue;

    let score = 0;
    // Check required keywords
    const hasAllRequired = def.requiredKeywords.every((req) =>
      normalizedHeaders.some((h) => h.includes(req))
    );

    if (!hasAllRequired) continue;

    score += 40;

    // Check signature keywords
    for (const sig of def.signatureKeywords) {
      if (normalizedHeaders.some((h) => h.includes(sig)) || headerJoined.includes(sig)) {
        score += 20;
      }
    }

    if (score > highestScore && score >= 60) {
      highestScore = score;
      bestMatch = key as BankPresetKey;
    }
  }

  if (bestMatch && highestScore >= 60) {
    return { preset: bestMatch, confidence: highestScore };
  }
  return null;
}

// ==============================================================================
// MAIN CSV PARSER FUNCTION
// ==============================================================================

export function parseBankStatementCsv(
  csvContent: string,
  options: CsvParserOptions
): ParsedStatementResult {
  if (!options || !options.bankAccountId) {
    throw new Error("bankAccountId is required to parse and fingerprint statement lines.");
  }

  const delimiter = options.delimiter || detectDelimiter(csvContent);
  const rows = tokenizeCsv(csvContent, delimiter);

  if (rows.length < 2) {
    throw new Error("INVALID_CSV_STATEMENT: Statement must contain at least a header row and one transaction row.");
  }

  const skipHeaderRows = options.skipHeaderRows || 0;
  const headerRow = rows[skipHeaderRows];
  const dataRows = rows.slice(skipHeaderRows + 1);

  // Resolve Preset or Custom Mapping
  let activePreset: BankPresetKey = options.preset || "GENERIC_CSV";
  let activeMapping: CsvColumnMapping;
  let activeCurrency: AllowedStatementCurrency = options.expectedCurrency || "PKR";

  if (options.customMapping) {
    activeMapping = options.customMapping;
    activePreset = "GENERIC_CSV";
  } else if (options.preset && PRESET_DEFINITIONS[options.preset]) {
    activePreset = options.preset;
    activeMapping = PRESET_DEFINITIONS[options.preset].mapping;
    if (!options.expectedCurrency) {
      activeCurrency = PRESET_DEFINITIONS[options.preset].defaultCurrency;
    }
  } else {
    // Attempt Auto-Detection
    const detected = detectPresetFromHeaders(headerRow);
    if (detected) {
      activePreset = detected.preset;
      activeMapping = PRESET_DEFINITIONS[detected.preset].mapping;
      if (!options.expectedCurrency) {
        activeCurrency = PRESET_DEFINITIONS[detected.preset].defaultCurrency;
      }
    } else {
      // Invariant: Never silently infer when detection is uncertain
      throw new Error(
        "UNRECOGNIZED_CSV_FORMAT: Could not reliably identify bank CSV layout. Please specify a verified bank preset or provide custom column mappings."
      );
    }
  }

  // Validate active currency is supported
  if (!ALLOWED_STATEMENT_CURRENCIES.includes(activeCurrency)) {
    throw new Error(
      `UNSUPPORTED_STATEMENT_CURRENCY: Currency "${activeCurrency}" is not supported. Must be one of: ${ALLOWED_STATEMENT_CURRENCIES.join(
        ", "
      )}`
    );
  }

  // Map header column names to indexes
  const colIndexes: Record<string, number> = {};
  headerRow.forEach((colName, idx) => {
    colIndexes[colName.trim().toLowerCase()] = idx;
  });

  const getColIndex = (colKey?: string): number => {
    if (!colKey) return -1;
    const lower = colKey.trim().toLowerCase();
    if (colIndexes[lower] !== undefined) return colIndexes[lower];
    // Partial substring fallback
    const matched = Object.keys(colIndexes).find((h) => h.includes(lower));
    return matched !== undefined ? colIndexes[matched] : -1;
  };

  const dateIdx = getColIndex(activeMapping.dateColumn);
  const narrativeIdx = getColIndex(activeMapping.narrativeColumn);
  const refIdx = getColIndex(activeMapping.referenceColumn);
  const creditIdx = getColIndex(activeMapping.creditColumn);
  const debitIdx = getColIndex(activeMapping.debitColumn);
  const amountIdx = getColIndex(activeMapping.amountColumn);
  const balanceIdx = getColIndex(activeMapping.balanceColumn);
  const valDateIdx = getColIndex(activeMapping.valueDateColumn);

  if (dateIdx === -1) {
    throw new Error(`MISSING_REQUIRED_COLUMN: Date column "${activeMapping.dateColumn}" not found in CSV header.`);
  }
  if (narrativeIdx === -1) {
    throw new Error(`MISSING_REQUIRED_COLUMN: Narrative column "${activeMapping.narrativeColumn}" not found in CSV header.`);
  }

  // Parse Raw Lines
  interface PreParsedLine {
    lineNumber: number;
    bookingDate: Date;
    valueDate?: Date | null;
    amountMinor: bigint;
    balanceAfterMinor?: bigint | null;
    direction: "CREDIT" | "DEBIT";
    currency: AllowedStatementCurrency;
    rawNarrative: string;
    bankTransactionId?: string | null;
    extractedReference?: string | null;
    counterpartyAccount?: string | null;
  }

  const preParsedLines: PreParsedLine[] = [];
  const warnings: string[] = [];

  for (let r = 0; r < dataRows.length; r++) {
    const row = dataRows[r];
    const physicalLineNum = skipHeaderRows + 2 + r;

    const rawDate = row[dateIdx]?.trim();
    if (!rawDate) {
      warnings.push(`Line ${physicalLineNum}: Empty date, skipped.`);
      continue;
    }

    let bookingDate: Date;
    try {
      bookingDate = parseStatementDate(rawDate, activeMapping.dateFormat);
    } catch (dateErr: any) {
      warnings.push(`Line ${physicalLineNum}: Date parsing error (${dateErr.message}), skipped.`);
      continue;
    }

    let valueDate: Date | null = null;
    if (valDateIdx !== -1 && row[valDateIdx]?.trim()) {
      try {
        valueDate = parseStatementDate(row[valDateIdx].trim(), activeMapping.dateFormat);
      } catch {
        valueDate = null;
      }
    }

    const rawNarrativeText = row[narrativeIdx] || "";
    // Anti-formula injection on raw narrative
    const rawNarrative = sanitizeFormulaInjection(rawNarrativeText);

    const rawRefText = refIdx !== -1 ? row[refIdx] || null : null;
    const meta = extractReferenceMetadata(rawNarrativeText, rawRefText);

    // Amount & Direction Extraction
    let direction: "CREDIT" | "DEBIT" = "CREDIT";
    let amountMinor: bigint = 0n;

    if (creditIdx !== -1 && debitIdx !== -1) {
      const creditStr = row[creditIdx]?.trim();
      const debitStr = row[debitIdx]?.trim();

      const hasCredit = creditStr && creditStr !== "" && creditStr !== "0" && creditStr !== "0.00";
      const hasDebit = debitStr && debitStr !== "" && debitStr !== "0" && debitStr !== "0.00";

      if (hasCredit) {
        direction = "CREDIT";
        amountMinor = parseDecimalSafeAmountMinor(creditStr);
      } else if (hasDebit) {
        direction = "DEBIT";
        amountMinor = parseDecimalSafeAmountMinor(debitStr);
      } else {
        warnings.push(`Line ${physicalLineNum}: Both credit and debit are empty or zero, skipped.`);
        continue;
      }
    } else if (amountIdx !== -1) {
      const amountStr = row[amountIdx]?.trim();
      if (!amountStr) {
        warnings.push(`Line ${physicalLineNum}: Empty amount, skipped.`);
        continue;
      }
      const parsedAmount = parseDecimalSafeAmountMinor(amountStr);
      if (parsedAmount < 0n) {
        direction = "DEBIT";
        amountMinor = -parsedAmount;
      } else if (parsedAmount > 0n) {
        direction = "CREDIT";
        amountMinor = parsedAmount;
      } else {
        warnings.push(`Line ${physicalLineNum}: Zero amount, skipped.`);
        continue;
      }
    } else {
      throw new Error("CSV mapping must define either (creditColumn and debitColumn) or amountColumn.");
    }

    // Amount must be strictly positive
    if (amountMinor <= 0n) {
      warnings.push(`Line ${physicalLineNum}: Non-positive amount (${amountMinor}), skipped.`);
      continue;
    }

    // Running Balance extraction if present
    let balanceAfterMinor: bigint | null = null;
    if (balanceIdx !== -1 && row[balanceIdx]?.trim()) {
      try {
        balanceAfterMinor = parseDecimalSafeAmountMinor(row[balanceIdx].trim());
      } catch {
        balanceAfterMinor = null;
      }
    }

    preParsedLines.push({
      lineNumber: physicalLineNum,
      bookingDate,
      valueDate,
      amountMinor,
      balanceAfterMinor,
      direction,
      currency: activeCurrency,
      rawNarrative,
      bankTransactionId: meta.bankTransactionId,
      extractedReference: meta.extractedReference,
      counterpartyAccount: meta.counterpartyAccount,
    });
  }

  // Pre-calculate Statement Boundary Dates & Totals
  let statementStartDate: Date | null = null;
  let statementEndDate: Date | null = null;
  let totalCreditsMinor = 0n;
  let totalDebitsMinor = 0n;
  let creditLinesCount = 0;
  let debitLinesCount = 0;

  // Track occurrences of bankTransactionId across file for collision downgrade
  const txidOccurrences: Record<string, number> = {};
  preParsedLines.forEach((l) => {
    if (l.bankTransactionId) {
      const norm = l.bankTransactionId.trim().toUpperCase();
      txidOccurrences[norm] = (txidOccurrences[norm] || 0) + 1;
    }
  });

  // Track repeated balances on same date for balance continuity downgrade
  const balanceDateKeys: Record<string, number> = {};
  preParsedLines.forEach((l) => {
    if (l.balanceAfterMinor !== null && l.balanceAfterMinor !== undefined) {
      const dateKey = `${l.bookingDate.toISOString().slice(0, 10)}|${l.balanceAfterMinor.toString()}`;
      balanceDateKeys[dateKey] = (balanceDateKeys[dateKey] || 0) + 1;
    }
  });

  const finalLines: ParsedStatementLine[] = [];

  for (const line of preParsedLines) {
    if (!statementStartDate || line.bookingDate < statementStartDate) {
      statementStartDate = line.bookingDate;
    }
    if (!statementEndDate || line.bookingDate > statementEndDate) {
      statementEndDate = line.bookingDate;
    }

    if (line.direction === "CREDIT") {
      totalCreditsMinor += line.amountMinor;
      creditLinesCount++;
    } else {
      totalDebitsMinor += line.amountMinor;
      debitLinesCount++;
    }

    // Check for conflicting TXID
    const normTxid = line.bankTransactionId ? line.bankTransactionId.trim().toUpperCase() : null;
    const hasConflictingTxid = normTxid ? (txidOccurrences[normTxid] || 0) > 1 : false;

    // Check for repeated balance on same date
    const dateKey =
      line.balanceAfterMinor !== null && line.balanceAfterMinor !== undefined
        ? `${line.bookingDate.toISOString().slice(0, 10)}|${line.balanceAfterMinor.toString()}`
        : "";
    const hasRepeatedBalance = dateKey ? (balanceDateKeys[dateKey] || 0) > 1 : false;

    // Fingerprint classification
    const fingerprintType = classifyFingerprintTier({
      bankTransactionId: line.bankTransactionId,
      balanceAfterMinor: line.balanceAfterMinor,
      hasConflictingTxidInStatement: hasConflictingTxid,
      hasRepeatedBalanceOnSameDate: hasRepeatedBalance,
    });

    const bookingDateStr = line.bookingDate.toISOString().slice(0, 10);
    let lineFingerprint = "";

    if (fingerprintType === "AUTHORITATIVE_TXID" && line.bankTransactionId) {
      lineFingerprint = computeAuthoritativeTxidFingerprint({
        bankAccountId: options.bankAccountId,
        currency: line.currency,
        bankTransactionId: line.bankTransactionId,
      });
    } else if (fingerprintType === "BALANCE_CONTINUITY" && line.balanceAfterMinor !== null && line.balanceAfterMinor !== undefined) {
      lineFingerprint = computeBalanceContinuityFingerprint({
        bankAccountId: options.bankAccountId,
        bookingDate: bookingDateStr,
        currency: line.currency,
        direction: line.direction,
        amountMinor: line.amountMinor,
        balanceAfterMinor: line.balanceAfterMinor,
      });
    } else {
      lineFingerprint = computeAmbiguousContentSignature({
        bankAccountId: options.bankAccountId,
        bookingDate: bookingDateStr,
        currency: line.currency,
        direction: line.direction,
        amountMinor: line.amountMinor,
        rawNarrative: line.rawNarrative,
      });
    }

    finalLines.push({
      lineNumber: line.lineNumber,
      bookingDate: line.bookingDate,
      valueDate: line.valueDate,
      amountMinor: line.amountMinor,
      balanceAfterMinor: line.balanceAfterMinor,
      direction: line.direction,
      currency: line.currency,
      rawNarrative: line.rawNarrative,
      bankTransactionId: line.bankTransactionId,
      extractedReference: line.extractedReference,
      counterpartyName: null,
      counterpartyAccount: line.counterpartyAccount,
      fingerprintType,
      lineFingerprint,
    });
  }

  return {
    fileFormat: "CSV",
    detectedPreset: activePreset,
    statementReference: null,
    accountNumber: null,
    currency: activeCurrency,
    statementStartDate,
    statementEndDate,
    openingBalanceMinor: null,
    closingBalanceMinor: null,
    calculatedClosingBalanceMinor: null,
    balanceVerified: false,
    totalCreditsMinor,
    totalDebitsMinor,
    totalLines: finalLines.length,
    creditLinesCount,
    debitLinesCount,
    lines: finalLines,
    warnings,
  };
}
