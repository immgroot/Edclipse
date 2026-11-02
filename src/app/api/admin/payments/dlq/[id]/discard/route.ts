import { NextResponse } from "next/server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { discardDeadLetterJob } from "@/lib/payments/dlq-service";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/payments/dlq/[id]/discard
 *
 * Staff administrative action to discard an invalid, unrecoverable, or fraudulent DLQ job.
 * Requires `commerce.payments.void` capability.
 */
export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireStaffCapability40("commerce.payments.void");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await props.params;
    const body = await req.json().catch(() => ({}));
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";

    if (!reason) {
      return NextResponse.json(
        { error: "A discard reason is required to document why this job was discarded.", code: "MISSING_REASON" },
        { status: 400 }
      );
    }

    const updatedJob = await discardDeadLetterJob({
      jobId: id,
      userId: auth.user.id,
      reason,
    });

    return NextResponse.json({
      success: true,
      message: "Dead-letter queue job discarded.",
      job: updatedJob,
    });
  } catch (err: any) {
    console.error("[DLQ Discard] Error:", err);
    if (err?.code === "DLQ_JOB_NOT_FOUND") {
      return NextResponse.json(
        { error: err.message || "DLQ job not found.", code: err.code },
        { status: 404 }
      );
    }
    if (err?.code === "DLQ_JOB_TERMINAL" || err?.code === "DLQ_JOB_LEASE_ACTIVE" || err?.code === "PAYMENT_DLQ_INVALID_STATUS") {
      return NextResponse.json(
        { error: err.message || "State conflict discarding DLQ job.", code: err.code },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Failed to discard DLQ job due to an internal error.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
