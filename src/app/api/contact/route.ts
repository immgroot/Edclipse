import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getClientIp, rateLimit, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { sendContactFormNotificationEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

const COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function GET(req: Request) {
  try {
    const session = await getSession();
    const ip = getClientIp(req);

    const whereClause = session?.userId
      ? { userId: session.userId }
      : { ipAddress: ip };

    const lastSubmission = await prisma.contactSubmission.findFirst({
      where: whereClause,
      orderBy: { createdAt: "desc" },
    });

    if (!lastSubmission) {
      return NextResponse.json({ inCooldown: false });
    }

    const elapsed = Date.now() - lastSubmission.createdAt.getTime();
    if (elapsed < COOLDOWN_MS) {
      const nextAllowedAt = new Date(lastSubmission.createdAt.getTime() + COOLDOWN_MS);
      const remainingSeconds = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
      return NextResponse.json({
        inCooldown: true,
        retryAt: nextAllowedAt.toISOString(),
        remainingSeconds,
      });
    }

    return NextResponse.json({ inCooldown: false });
  } catch (error) {
    console.error("[Contact Status Error]:", error);
    return NextResponse.json({ error: "Failed to check contact status" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`contact-submit:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many contact attempts. Please slow down." },
        { status: 429 }
      );
    }

    const session = await getSession();
    const body = await req.json().catch(() => ({}));
    const { name, email, subject, message } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
    }
    if (!subject || typeof subject !== "string" || !subject.trim()) {
      return NextResponse.json({ error: "Subject is required" }, { status: 400 });
    }
    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const whereClause = session?.userId
      ? { userId: session.userId }
      : { ipAddress: ip };

    // Check 24-hour server-authoritative cooldown
    const lastSubmission = await prisma.contactSubmission.findFirst({
      where: whereClause,
      orderBy: { createdAt: "desc" },
    });

    if (lastSubmission) {
      const elapsed = Date.now() - lastSubmission.createdAt.getTime();
      if (elapsed < COOLDOWN_MS) {
        const nextAllowedAt = new Date(lastSubmission.createdAt.getTime() + COOLDOWN_MS);
        return NextResponse.json(
          {
            error: "You have already submitted an inquiry recently.",
            code: "CONTACT_COOLDOWN",
            retryAt: nextAllowedAt.toISOString(),
            remainingSeconds: Math.ceil((COOLDOWN_MS - elapsed) / 1000),
          },
          { status: 429 }
        );
      }
    }

    // Persist submission in database
    const submission = await prisma.contactSubmission.create({
      data: {
        userId: session?.userId || null,
        name: name.trim().slice(0, 100),
        email: email.trim().toLowerCase().slice(0, 150),
        subject: subject.trim().slice(0, 200),
        message: message.trim().slice(0, 4000),
        ipAddress: ip,
      },
    });

    // Notify official support desk (failure never rolls back DB record)
    try {
      await sendContactFormNotificationEmail({
        name: submission.name,
        email: submission.email,
        subject: submission.subject,
        message: submission.message,
      });
    } catch (emailErr) {
      console.error("[Contact Email] Failed to notify support desk:", emailErr);
    }

    const nextAllowedAt = new Date(submission.createdAt.getTime() + COOLDOWN_MS);

    return NextResponse.json({
      success: true,
      message: "Message received. Thank you for contacting Edclipse.",
      submissionId: submission.id,
      retryAt: nextAllowedAt.toISOString(),
      remainingSeconds: Math.ceil(COOLDOWN_MS / 1000),
    });
  } catch (error) {
    console.error("[Contact Submit Error]:", error);
    return NextResponse.json({ error: "Failed to process contact submission" }, { status: 500 });
  }
}
