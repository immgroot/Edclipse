import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DEFAULT_FAQS } from "@/lib/faq-defaults";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const search = searchParams.get("search")?.trim().toLowerCase();

    // Auto-seed default FAQs if empty
    const count = await prisma.fAQ.count();
    if (count === 0) {
      await prisma.fAQ.createMany({
        data: DEFAULT_FAQS.map((faq) => ({
          question: faq.question,
          answer: faq.answer,
          category: faq.category,
          status: "PUBLISHED",
          displayOrder: faq.displayOrder,
        })),
      });
    }

    const where: any = {
      status: "PUBLISHED",
    };

    if (category && category !== "ALL") {
      where.category = category;
    }

    if (search) {
      where.OR = [
        { question: { contains: search, mode: "insensitive" } },
        { answer: { contains: search, mode: "insensitive" } },
      ];
    }

    const [faqs, siteSetting] = await Promise.all([
      prisma.fAQ.findMany({
        where,
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      }),
      prisma.siteSetting.findUnique({
        where: { id: "default" },
      }),
    ]);

    return NextResponse.json({
      faqs,
      discordSupportUrl: siteSetting?.discordSupportUrl || "https://discord.gg/edclipse",
      paymentInstructions: siteSetting?.paymentInstructions || null,
      paymentTicketInstructions: siteSetting?.paymentTicketInstructions || null,
    });
  } catch (error) {
    console.error("Error fetching FAQs:", error);
    return NextResponse.json({ error: "Failed to load FAQs" }, { status: 500 });
  }
}
