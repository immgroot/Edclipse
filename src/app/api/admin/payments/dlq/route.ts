import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { listDeadLetterJobs } from "@/lib/payments/dlq-service";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/payments/dlq
 *
 * Lists payment dead-letter queue jobs with pagination, status filters, and summary metrics.
 * Requires `commerce.payments.view` capability.
 */
export async function GET(req: Request) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.view");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "20", 10) || 20));
    const state = searchParams.get("state") || undefined;
    const category = searchParams.get("category") || undefined;
    const provider = searchParams.get("provider") || undefined;
    const jobType = searchParams.get("jobType") || undefined;
    const search = searchParams.get("search") || undefined;

    const result = await listDeadLetterJobs({
      page,
      limit,
      state: state as any,
      category,
      provider,
      jobType: jobType as any,
      search,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error("[DLQ List] Error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to retrieve DLQ jobs.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
