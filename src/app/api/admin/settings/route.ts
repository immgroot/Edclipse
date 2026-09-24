import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    let settings = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    if (!settings) {
      settings = await prisma.siteSetting.create({
        data: {
          id: "default",
          siteName: "VAULT LEARN",
          siteDescription: "Private Personal Learning Space",
          defaultPlaybackSpeed: 1.0,
          autoplayNext: true,
        },
      });
    }

    // Return safe configuration info without leaking raw secrets
    return NextResponse.json({
      settings,
      systemInfo: {
        hasAdminPasscode: Boolean(process.env.ADMIN_PASSCODE || process.env.ADMIN_PASSCODE_HASH),
        hasStudentPasscode: Boolean(process.env.STUDENT_PASSCODE || process.env.STUDENT_PASSCODE_HASH),
        nodeEnv: process.env.NODE_ENV,
        databaseProvider: "SQLite / PostgreSQL ready",
      },
    });
  } catch (error) {
    console.error("Admin settings get error:", error);
    return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { siteName, siteDescription, defaultPlaybackSpeed, autoplayNext } = body;

    const updated = await prisma.siteSetting.upsert({
      where: { id: "default" },
      update: {
        siteName: siteName !== undefined ? siteName.trim() : undefined,
        siteDescription: siteDescription !== undefined ? siteDescription.trim() : undefined,
        defaultPlaybackSpeed:
          typeof defaultPlaybackSpeed === "number" ? defaultPlaybackSpeed : undefined,
        autoplayNext: typeof autoplayNext === "boolean" ? autoplayNext : undefined,
      },
      create: {
        id: "default",
        siteName: siteName || "VAULT LEARN",
        siteDescription: siteDescription || "Private Personal Learning Space",
        defaultPlaybackSpeed: defaultPlaybackSpeed || 1.0,
        autoplayNext: autoplayNext !== undefined ? autoplayNext : true,
      },
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (error) {
    console.error("Admin settings update error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
