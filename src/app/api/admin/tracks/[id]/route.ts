import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Specialized Learning Tracks feature has been decommissioned from active admin product in 3.2.
 * Fail-closed with 410 Gone.
 */
export async function GET() {
  return NextResponse.json(
    { error: "Learning tracks feature has been decommissioned in Staff & Permissions 3.2." },
    { status: 410 }
  );
}

export async function PUT() {
  return NextResponse.json(
    { error: "Learning tracks feature has been decommissioned in Staff & Permissions 3.2." },
    { status: 410 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: "Learning tracks feature has been decommissioned in Staff & Permissions 3.2." },
    { status: 410 }
  );
}
