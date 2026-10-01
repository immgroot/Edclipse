import { NextResponse } from "next/server";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import {
  getCustomComparisonRows,
  persistCustomComparisonRows,
  getResolvedComparisonMatrix,
  CustomComparisonRow,
} from "@/lib/membership-comparison";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireAdmin();
  if (error || !user) {
    return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
  }

  try {
    const customRows = await getCustomComparisonRows();
    const activeTiers = await prisma.membershipTier.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
      select: { id: true, name: true, slug: true, accessMode: true },
    });
    const matrix = await getResolvedComparisonMatrix();

    return NextResponse.json({
      success: true,
      customRows,
      activeTiers,
      matrix,
    });
  } catch (err: any) {
    console.error("GET /api/admin/membership-comparison error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load comparison data" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const { user, error } = await requireAdmin();
  if (error || !user) {
    return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { rows } = body;

    if (!Array.isArray(rows)) {
      return NextResponse.json(
        { error: "Invalid format: rows array required" },
        { status: 400 }
      );
    }

    const validatedRows: CustomComparisonRow[] = rows.map((r: any, idx: number) => ({
      id: r.id || `row_${idx}_${Date.now()}`,
      category: r.category || "General",
      featureName: String(r.featureName || "").trim() || "Untitled Feature",
      freeTierValue: String(r.freeTierValue || "").trim() || "—",
      tierValues: typeof r.tierValues === "object" && r.tierValues ? r.tierValues : {},
    }));

    const saved = await persistCustomComparisonRows(validatedRows, user.id);
    if (!saved) {
      return NextResponse.json(
        { error: "Failed to persist comparison rows" },
        { status: 500 }
      );
    }

    await createAuditLog({
      action: "ADMIN_UPDATE_MEMBERSHIP_COMPARISON",
      userId: user.id,
      metadata: {
        rowCount: validatedRows.length,
        featureNames: validatedRows.map((r) => r.featureName),
      },
    });

    const updatedMatrix = await getResolvedComparisonMatrix();

    return NextResponse.json({
      success: true,
      message: "Membership comparison matrix saved successfully.",
      customRows: validatedRows,
      matrix: updatedMatrix,
    });
  } catch (err: any) {
    console.error("POST /api/admin/membership-comparison error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to save comparison data" },
      { status: 500 }
    );
  }
}
