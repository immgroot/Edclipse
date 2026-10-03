import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const availability = await prisma.staffAvailability.findUnique({
      where: { userId: user.id },
    });

    const activeTicketsCount = await prisma.supportConversation.count({
      where: {
        assignedToStaffId: user.id,
        status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] },
      },
    });

    return NextResponse.json({
      success: true,
      availability: {
        status: availability?.status || "AVAILABLE",
        statusNote: availability?.statusNote || null,
        currentCapacity: activeTicketsCount,
        maxCapacity: 10,
        updatedAt: availability?.updatedAt || new Date(),
      },
    });
  } catch (err: any) {
    console.error("[Get Availability Error]:", err);
    return NextResponse.json({ error: "Failed to load availability" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { status, statusNote } = body;

    const validStatuses = ["AVAILABLE", "BUSY", "AWAY", "OFFLINE"];
    if (status && !validStatuses.includes(status)) {
      return NextResponse.json({ error: "Invalid status value" }, { status: 400 });
    }

    const activeTicketsCount = await prisma.supportConversation.count({
      where: {
        assignedToStaffId: user.id,
        status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] },
      },
    });

    const availability = await prisma.staffAvailability.upsert({
      where: { userId: user.id },
      update: {
        ...(status ? { status } : {}),
        ...(statusNote !== undefined ? { statusNote: String(statusNote).trim() } : {}),
      },
      create: {
        userId: user.id,
        status: status || "AVAILABLE",
        statusNote: statusNote ? String(statusNote).trim() : null,
      },
    });

    return NextResponse.json({
      success: true,
      availability: {
        ...availability,
        currentCapacity: activeTicketsCount,
        maxCapacity: 10,
      },
    });
  } catch (err: any) {
    console.error("[Update Availability Error]:", err);
    return NextResponse.json({ error: "Failed to update availability" }, { status: 500 });
  }
}
