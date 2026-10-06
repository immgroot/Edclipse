import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { validateSiteSettings } from "@/lib/site-settings";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireStaffCapability40("system.settings.general.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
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
        authenticationMode: "ACCOUNT_CREDENTIALS_AND_MFA",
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
  try {
    const body = await req.json();
    const editingVideoSecurity = body.videoWatermarkEnabled !== undefined;
    const requiredCap = editingVideoSecurity ? "system.settings.video_security.edit" : "system.settings.general.edit";
    const auth = await requireStaffCapability40(requiredCap);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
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
