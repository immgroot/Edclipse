import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;
  const faq = await prisma.fAQ.findUnique({ where: { id } });
  if (!faq) {
    return NextResponse.json({ error: "FAQ not found" }, { status: 404 });
  }

  return NextResponse.json({ faq });
}

export const PUT = PATCH;
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;
  const faq = await prisma.fAQ.findUnique({ where: { id } });
  if (!faq) {
    return NextResponse.json({ error: "FAQ not found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { question, answer, category, status, displayOrder } = body;

    const data: any = {
      updatedByAdminId: admin.id,
    };
    if (typeof question === "string") data.question = question.trim();
    if (typeof answer === "string") data.answer = answer.trim();
    if (typeof category === "string") data.category = category;
    if (typeof status === "string") data.status = status;
    if (typeof displayOrder === "number") data.displayOrder = displayOrder;

    const updated = await prisma.fAQ.update({
      where: { id },
      data,
    });

    await createAuditLog({
      action: "FAQ_UPDATED",
      adminId: admin.id,
      metadata: JSON.stringify({ faqId: id, changes: Object.keys(data) }),
    });

    return NextResponse.json({ success: true, faq: updated });
  } catch (err) {
    console.error("Admin FAQ PATCH error:", err);
    return NextResponse.json({ error: "Failed to update FAQ." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;
  const faq = await prisma.fAQ.findUnique({ where: { id } });
  if (!faq) {
    return NextResponse.json({ error: "FAQ not found" }, { status: 404 });
  }

  try {
    await prisma.fAQ.delete({ where: { id } });

    await createAuditLog({
      action: "FAQ_DELETED",
      adminId: admin.id,
      metadata: JSON.stringify({ faqId: id, question: faq.question }),
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Admin FAQ DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete FAQ." }, { status: 500 });
  }
}
