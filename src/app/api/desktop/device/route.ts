import { NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.device) {
      return NextResponse.json(
        { error: auth.error || "DEVICE_NOT_FOUND" },
        { status: auth.status || 401 }
      );
    }

    return NextResponse.json({
      device: {
        id: auth.device.id,
        clientDeviceId: auth.device.clientDeviceId,
        label: auth.device.deviceLabel,
        osVersion: auth.device.osVersion,
        appVersion: auth.device.appVersion,
        status: auth.device.status,
        lastSeenAt: auth.device.lastSeenAt,
        registeredAt: auth.device.createdAt,
      },
    });
  } catch (err: any) {
    console.error("Desktop device info error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
