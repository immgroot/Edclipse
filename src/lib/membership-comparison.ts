import fs from "fs";
import path from "path";
import { prisma } from "@/lib/db";
import { resolveItemPriceForRegion, formatMoney } from "@/lib/payments/regional";

export interface CustomComparisonRow {
  id: string;
  category?: string;
  featureName: string;
  freeTierValue: string; // e.g. "Standard (720p)", "1 Device", "Community"
  tierValues: Record<string, string>; // tierSlug or tierId -> value string (e.g. "Bunny Stream 1080p Full HD", "Included", "—")
}

export interface ComparisonMatrixColumn {
  id: string;
  name: string;
  slug: string;
  isFreeTier: boolean;
  accessMode?: string;
  isCurrentPlan?: boolean;
  priceFormatted?: string;
}

export interface ComparisonMatrixRow {
  id: string;
  featureName: string;
  isFactual: boolean;
  freeTierValue: string;
  tierValues: Record<string, string>;
}

export interface ResolvedComparisonMatrix {
  columns: ComparisonMatrixColumn[];
  rows: ComparisonMatrixRow[];
}

const STORAGE_FILE = path.join(process.cwd(), "storage", "membership-comparison.json");

const DEFAULT_CUSTOM_ROWS: CustomComparisonRow[] = [
  {
    id: "streaming_cdn",
    featureName: "Streaming Video Quality",
    freeTierValue: "Standard (720p)",
    tierValues: {
      core: "Bunny Stream 1080p Full HD",
      plus: "Bunny Stream 1080p Full HD",
      elite: "Bunny Stream 1080p Full HD",
      "standard-pass": "Bunny Stream 1080p Full HD",
      "pro-pass": "Bunny Stream 1080p Full HD",
      "unlimited-pass": "Bunny Stream 1080p Full HD",
    },
  },
  {
    id: "devices",
    featureName: "Concurrent Devices",
    freeTierValue: "1 Device",
    tierValues: {
      core: "1 Device",
      plus: "2 Devices",
      elite: "Unlimited Devices",
      "standard-pass": "1 Device",
      "pro-pass": "2 Devices",
      "unlimited-pass": "2 Devices",
    },
  },
  {
    id: "notes_bookmarks",
    featureName: "Lecture Notes & Bookmarks",
    freeTierValue: "Included",
    tierValues: {
      core: "Included",
      plus: "Included",
      elite: "Included",
      "standard-pass": "Included",
      "pro-pass": "Included",
      "unlimited-pass": "Included",
    },
  },
  {
    id: "support_priority",
    featureName: "Student Support Priority",
    freeTierValue: "Community",
    tierValues: {
      core: "Standard Support",
      plus: "Priority Live Chat",
      elite: "VIP 24/7 Priority Support",
      "standard-pass": "Standard",
      "pro-pass": "Priority Live Chat",
      "unlimited-pass": "VIP 24/7 Priority",
    },
  },
  {
    id: "certificate",
    featureName: "Certificate of Completion",
    freeTierValue: "—",
    tierValues: {
      core: "Included",
      plus: "Included",
      elite: "Included (Verified)",
      "standard-pass": "Included",
      "pro-pass": "Included",
      "unlimited-pass": "Included (Verified)",
    },
  },
];

const CONFIG_KEY = "config.membership_comparison_rows";

let cachedCustomRows: CustomComparisonRow[] | null = null;

export function loadCustomComparisonRows(): CustomComparisonRow[] {
  if (cachedCustomRows) return cachedCustomRows;

  try {
    if (fs.existsSync(STORAGE_FILE)) {
      const raw = fs.readFileSync(STORAGE_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedCustomRows = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.error("Failed to read membership comparison file:", err);
  }

  cachedCustomRows = DEFAULT_CUSTOM_ROWS;
  return DEFAULT_CUSTOM_ROWS;
}

export function saveCustomComparisonRows(rows: CustomComparisonRow[]): boolean {
  try {
    const dir = path.dirname(STORAGE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORAGE_FILE, JSON.stringify(rows, null, 2), "utf-8");
    cachedCustomRows = rows;
    return true;
  } catch (err) {
    console.error("Failed to write membership comparison file:", err);
    return false;
  }
}

/**
 * Authoritative loader: queries PostgreSQL (prisma.featureDefinition) first,
 * falling back to local file template and then default fixtures.
 */
export async function getCustomComparisonRows(): Promise<CustomComparisonRow[]> {
  if (cachedCustomRows) return cachedCustomRows;

  try {
    const record = await prisma.featureDefinition.findUnique({
      where: { key: CONFIG_KEY },
      select: { description: true },
    });
    if (record?.description) {
      const parsed = JSON.parse(record.description);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cachedCustomRows = parsed;
        return parsed;
      }
    }
  } catch (dbErr) {
    // Database fallback to local file
  }

  return loadCustomComparisonRows();
}

/**
 * Authoritative persistence: writes to PostgreSQL (prisma.featureDefinition)
 * and mirrors to local file storage for container longevity.
 */
export async function persistCustomComparisonRows(
  rows: CustomComparisonRow[],
  adminId?: string
): Promise<boolean> {
  cachedCustomRows = rows;

  try {
    await prisma.featureDefinition.upsert({
      where: { key: CONFIG_KEY },
      update: {
        description: JSON.stringify(rows),
        updatedByAdminId: adminId || null,
      },
      create: {
        key: CONFIG_KEY,
        name: "Membership Comparison Custom Rows",
        description: JSON.stringify(rows),
        enabled: true,
        updatedByAdminId: adminId || null,
      },
    });
  } catch (dbErr) {
    console.error("Failed to persist comparison rows to PostgreSQL:", dbErr);
  }

  saveCustomComparisonRows(rows);
  return true;
}

/**
 * Builds the complete dynamic comparison matrix by fetching active tiers from the database
 * and pairing factual plan characteristics with administratively configurable feature rows.
 */
export async function getResolvedComparisonMatrix(userContext?: {
  pricingRegion?: string;
  currentTierId?: string | null;
}): Promise<ResolvedComparisonMatrix> {
  const activeTiers = await prisma.membershipTier.findMany({
    where: { isActive: true },
    orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
  });

  const region = (userContext?.pricingRegion?.toUpperCase() as any) || "GLOBAL";

  // 1. Build Columns: Free Tier + Active Tiers
  const columns: ComparisonMatrixColumn[] = [
    {
      id: "free-tier",
      name: "Free Tier",
      slug: "free",
      isFreeTier: true,
      priceFormatted: "Free Forever",
      isCurrentPlan: !userContext?.currentTierId,
    },
  ];

  for (const t of activeTiers) {
    const priceRes = resolveItemPriceForRegion({
      pricingRegion: region,
      basePriceMinor: t.priceMinor,
      baseCurrency: t.currency,
      pricePKRMinor: (t as any).pricePKRMinor,
      priceINRMinor: (t as any).priceINRMinor,
    });

    columns.push({
      id: t.id,
      name: t.name,
      slug: t.slug,
      isFreeTier: false,
      accessMode: t.accessMode,
      priceFormatted: priceRes.formattedPrice,
      isCurrentPlan: userContext?.currentTierId === t.id,
    });
  }

  // 2. Build Factual Rows (Derived directly from Tier configuration)
  const factualRows: ComparisonMatrixRow[] = [
    {
      id: "curriculum_access_mode",
      featureName: "Curriculum Access Mode",
      isFactual: true,
      freeTierValue: "Free catalog only",
      tierValues: Object.fromEntries(
        activeTiers.map((t) => {
          let label = "Selected Courses (Rule-Based)";
          if (t.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
            label = "All Published Courses Included";
          } else if (t.accessMode === "UNLIMITED_ALLOWANCE") {
            label = "Credit-Based Catalog Selection";
          }
          return [t.id, label];
        })
      ),
    },
    {
      id: "course_allowance",
      featureName: "Course Allowance",
      isFactual: true,
      freeTierValue: "Free courses only",
      tierValues: Object.fromEntries(
        activeTiers.map((t) => {
          if (t.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED") {
            return [t.id, "Unlimited Access (No credits needed)"];
          }
          return [t.id, `${t.courseAllowance || 1} Courses / Period`];
        })
      ),
    },
    {
      id: "access_duration",
      featureName: "Access Duration",
      isFactual: true,
      freeTierValue: "Ongoing",
      tierValues: Object.fromEntries(
        activeTiers.map((t) => [t.id, `${t.durationDays || 30} Days`])
      ),
    },
    {
      id: "pricing",
      featureName: "Price",
      isFactual: true,
      freeTierValue: "Free Forever",
      tierValues: Object.fromEntries(
        activeTiers.map((t) => {
          const p = resolveItemPriceForRegion({
            pricingRegion: region,
            basePriceMinor: t.priceMinor,
            baseCurrency: t.currency,
            pricePKRMinor: (t as any).pricePKRMinor,
            priceINRMinor: (t as any).priceINRMinor,
          });
          return [
            t.id,
            p.formattedPrice ||
              formatMoney({
                amountMinor: p.effectivePriceMinor,
                currency: p.effectiveCurrency,
              }),
          ];
        })
      ),
    },
  ];

  // 3. Custom Configurable Marketing Rows
  const customRowsConfig = await getCustomComparisonRows();
  const customRows: ComparisonMatrixRow[] = customRowsConfig.map((cr) => {
    const tierValues: Record<string, string> = {};
    for (const t of activeTiers) {
      // Look up by tierId, tierSlug, or lowercase name
      const val =
        cr.tierValues[t.id] ||
        cr.tierValues[t.slug] ||
        cr.tierValues[t.slug.toLowerCase()] ||
        cr.tierValues[t.name.toLowerCase()] ||
        "Included";
      tierValues[t.id] = val;
    }

    return {
      id: cr.id,
      featureName: cr.featureName,
      isFactual: false,
      freeTierValue: cr.freeTierValue,
      tierValues,
    };
  });

  return {
    columns,
    rows: [...factualRows, ...customRows],
  };
}
