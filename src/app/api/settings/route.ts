import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await prisma.siteSetting.findUnique({
      where: { id: "default" },
      select: {
        siteName: true,
        siteDescription: true,
        defaultPlaybackSpeed: true,
        autoplayNext: true,
        videoWatermarkEnabled: true,
        discordSupportUrl: true,
        paymentInstructions: true,
        paymentTicketInstructions: true,
      },
    });

    return NextResponse.json({
      siteName: settings?.siteName || "EDCLIPSE",
      siteDescription: settings?.siteDescription || "Premium learning. Within reach.",
      discordSupportUrl: settings?.discordSupportUrl || "https://discord.gg/edclipse",
      paymentInstructions: settings?.paymentInstructions || "Complete your external payment and open a Discord support ticket with your Order ID.",
      paymentTicketInstructions: settings?.paymentTicketInstructions || "Open a ticket in #payment-support, provide your Order ID, and attach your payment receipt.",
      videoWatermarkEnabled: settings?.videoWatermarkEnabled ?? true,
    });
  } catch (error) {
    console.error("Public settings GET error:", error);
    return NextResponse.json({
      siteName: "EDCLIPSE",
      siteDescription: "Premium learning. Within reach.",
      discordSupportUrl: "https://discord.gg/edclipse",
      paymentInstructions: "Complete your external payment and open a Discord support ticket with your Order ID.",
      paymentTicketInstructions: "Open a ticket in #payment-support, provide your Order ID, and attach your payment receipt.",
      videoWatermarkEnabled: true,
    });
  }
}
