import { NextResponse } from "next/server";
import { requireDesktopStaff } from "@/lib/desktop-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    const user = auth.user;
    const device = auth.device;

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isSuperAdmin: user.role === "SUPER_ADMIN" || user.role === "FOUNDER",
      },
      device: device
        ? {
            id: device.id,
            label: device.deviceLabel,
            status: device.status,
            lastSeenAt: device.lastSeenAt,
            registeredAt: device.createdAt,
          }
        : null,
      capabilities: auth.capabilities || {},
    });
  } catch (err: any) {
    console.error("Desktop /me error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
