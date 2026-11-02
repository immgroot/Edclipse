import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { resolveDeadLetterJob } from "@/lib/payments/dlq-service";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/dlq/[id]/resolve
 *
 * Staff administrative action to manually resolve a quarantined or failed DLQ job.
 * Requires `commerce.payments.verify` capability.
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.verify");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;
    const body = await req.json().catch(() => ({}));
    const notes =
      typeof body.resolutionNotes === "string" && body.resolutionNotes.trim()
        ? body.resolutionNotes.trim()
        : typeof body.notes === "string" && body.notes.trim()
        ? body.notes.trim()
        : "";

    if (!notes) {
      return NextResponse.json(
        { error: "Resolution notes are required to document manual resolution.", code: "MISSING_NOTES" },
        { status: 400 }
      );
    }

    const updatedJob = await resolveDeadLetterJob({
      jobId: id,
      userId: auth.user.id,
      notes,
    });

    return NextResponse.json({
      success: true,
      message: "Dead-letter queue job manually resolved.",
      job: updatedJob,
    });
  } catch (err: any) {
    console.error("[DLQ Resolve] Error:", err);
    if (err?.code === "DLQ_JOB_NOT_FOUND") {
      return NextResponse.json(
        { error: err.message || "DLQ job not found.", code: err.code },
        { status: 404 }
      );
    }
    if (err?.code === "DLQ_JOB_TERMINAL" || err?.code === "DLQ_JOB_LEASE_ACTIVE" || err?.code === "PAYMENT_DLQ_INVALID_STATUS") {
      return NextResponse.json(
        { error: err.message || "State conflict resolving DLQ job.", code: err.code },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to resolve DLQ job due to an internal error.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
