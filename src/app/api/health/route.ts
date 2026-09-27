import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Lightweight production health check endpoint.
 *
 * Rules:
 * - Checks database connectivity safely.
 * - Never exposes connection strings, internal stack traces, or environment secrets.
 * - Returns 200 OK when healthy, 503 Service Unavailable when database unreachable.
 */
export async function GET() {
  const timestamp = new Date().toISOString();

  try {
    // Quick query to confirm database responsiveness
    await prisma.$queryRaw`SELECT 1`;

    return NextResponse.json(
      {
        status: "healthy",
        timestamp,
        database: "connected",
        uptime: process.uptime ? Math.floor(process.uptime()) : undefined,
      },
      { status: 200 }
    );
  } catch (err) {
    // Return degraded status without leaking stack traces or credentials
    return NextResponse.json(
      {
        status: "degraded",
        timestamp,
        database: "unreachable",
      },
      { status: 503 }
    );
  }
}
