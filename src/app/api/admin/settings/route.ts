import { isPlatformStaffRole, isSuperAdmin } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { validateSiteSettings } from "@/lib/site-settings";
import { hasPlatformPermission } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check settings.view permission
  const canView = isSuperAdmin(session.role) || (await hasPlatformPermission(session.userId, "settings.view"));
  if (!canView) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    let settings = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    if (!settings) {
      settings = await prisma.siteSetting.create({
        data: {
          id: "default",
          siteName: "EDCLIPSE",
          siteDescription: "Premium learning. Within reach.",
          tagline: "Premium learning. Within reach.",
          defaultPlaybackSpeed: 1.0,
          autoplayNext: true,
          videoWatermarkEnabled: true,
          discordSupportUrl: "https://discord.gg/edclipse",
          discordInviteUrl: "https://discord.gg/edclipse",
          discordButtonLabel: "Join Discord",
          discordEnabled: true,
          supportEnabled: true,
          supportDisplayName: "Edclipse Support",
          supportEmail: "support@edclipse.com",
          supportOfflineMessage: "Our support team will reply when available.",
          footerEnabled: true,
          copyrightText: "© 2026 Edclipse. All rights reserved.",
          contactEmail: "support@edclipse.com",
          contactMessage: "Reach out to our team for course questions, billing inquiries, or technical support.",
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
        databaseProvider: "PostgreSQL (Neon)",
      },
    });
  } catch (error) {
    console.error("Admin settings get error:", error);
    return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Check settings.manage permission
  const canManage = isSuperAdmin(session.role) || (await hasPlatformPermission(session.userId, "settings.manage"));
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions to manage settings." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const validation = validateSiteSettings(body);
    if (!validation.isValid) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.errors },
        { status: 400 }
      );
    }

    const { sanitized } = validation;

    const updated = await prisma.siteSetting.upsert({
      where: { id: "default" },
      update: {
        ...sanitized,
      },
      create: {
        id: "default",
        siteName: sanitized.siteName || "EDCLIPSE",
        siteDescription: sanitized.siteDescription || "Premium learning. Within reach.",
        tagline: sanitized.tagline || "Premium learning. Within reach.",
        defaultPlaybackSpeed: sanitized.defaultPlaybackSpeed || 1.0,
        autoplayNext: sanitized.autoplayNext !== undefined ? sanitized.autoplayNext : true,
        videoWatermarkEnabled: sanitized.videoWatermarkEnabled !== undefined ? sanitized.videoWatermarkEnabled : true,
        discordSupportUrl: sanitized.discordInviteUrl || "https://discord.gg/edclipse",
        discordInviteUrl: sanitized.discordInviteUrl || "https://discord.gg/edclipse",
        discordButtonLabel: sanitized.discordButtonLabel || "Join Discord",
        discordEnabled: sanitized.discordEnabled !== undefined ? sanitized.discordEnabled : true,
        supportEnabled: sanitized.supportEnabled !== undefined ? sanitized.supportEnabled : true,
        supportDisplayName: sanitized.supportDisplayName || "Edclipse Support",
        supportEmail: sanitized.supportEmail || "support@edclipse.com",
        supportOfflineMessage: sanitized.supportOfflineMessage || "Our support team will reply when available.",
        footerEnabled: sanitized.footerEnabled !== undefined ? sanitized.footerEnabled : true,
        copyrightText: sanitized.copyrightText || "© 2026 Edclipse. All rights reserved.",
        contactEmail: sanitized.contactEmail || "support@edclipse.com",
        contactMessage: sanitized.contactMessage || null,
        paymentInstructions: body.paymentInstructions ? String(body.paymentInstructions).trim() : null,
        paymentTicketInstructions: body.paymentTicketInstructions ? String(body.paymentTicketInstructions).trim() : null,
      },
    });

    return NextResponse.json({ success: true, settings: updated });
  } catch (error) {
    console.error("Admin settings update error:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
