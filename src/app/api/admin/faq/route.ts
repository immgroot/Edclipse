import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { DEFAULT_FAQS } from "@/lib/faq-defaults";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireStaffCapability40("content.faq.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const status = searchParams.get("status");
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
          createdByAdminId: auth.user.id,
        })),
      });
    }

    const where: any = {};
    if (category && category !== "ALL") {
      where.category = category;
    }
    if (status && status !== "ALL") {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { question: { contains: search, mode: "insensitive" } },
        { answer: { contains: search, mode: "insensitive" } },
      ];
    }

    const faqs = await prisma.fAQ.findMany({
      where,
      orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ faqs });
  } catch (err) {
    console.error("Admin FAQ GET error:", err);
    return NextResponse.json({ error: "Failed to load FAQs" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("content.faq.create");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const { question, answer, category = "GETTING_STARTED", status = "PUBLISHED", displayOrder = 0 } = body;

    if (!question || !question.trim()) {
      return NextResponse.json({ error: "Question is required." }, { status: 400 });
    }
    if (!answer || !answer.trim()) {
      return NextResponse.json({ error: "Answer is required." }, { status: 400 });
    }

    const faq = await prisma.fAQ.create({
      data: {
        question: question.trim(),
        answer: answer.trim(),
        category,
        status,
        displayOrder: Number(displayOrder) || 0,
        createdByAdminId: auth.user.id,
      },
    });

    await createAuditLog({
      action: "FAQ_CREATED",
      adminId: auth.user.id,
      metadata: JSON.stringify({ faqId: faq.id, question: faq.question, category: faq.category }),
    });

    return NextResponse.json({ success: true, faq });
  } catch (err) {
    console.error("Admin FAQ POST error:", err);
    return NextResponse.json({ error: "Failed to create FAQ." }, { status: 500 });
  }
}
