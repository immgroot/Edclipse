import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.desk.queue.view", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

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
    const auth = await requireStaffAnyCapability40(["support.desk.queue.view", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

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
