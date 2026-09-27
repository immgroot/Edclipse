import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import { isPlatformStaffRole } from "@/lib/types";
import { hasPlatformPermission } from "@/lib/permissions/service";
import { executeExpiredAttachmentsPurge } from "@/lib/support-attachments";

export const dynamic = "force-dynamic";

/**
 * POST /api/support/attachments/purge
 *
 * Idempotently purges support image attachments whose 5-hour post-resolution window
 * has expired. Deletes physical file binaries from storage and updates database tombstone.
 * Can be invoked by platform staff or scheduled cron jobs.
 */
export async function POST(req: Request) {
  try {
    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isPlatformStaffRole(user.role)) {
      const canResolve = await hasPlatformPermission(user.id, "support.resolve");
      if (!canResolve) {
        return NextResponse.json(
          { error: "Forbidden: Platform staff or support.resolve permission required." },
          { status: 403 }
        );
      }
    }

    const result = await executeExpiredAttachmentsPurge();

    return NextResponse.json({
      success: true,
      purgedCount: result.purgedCount,
      errors: result.errors,
      executedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("[Attachment Purge Execution Error]:", err);
    return NextResponse.json(
      { error: "Failed to execute attachment purge", details: err.message },
      { status: 500 }
    );
  }
}
