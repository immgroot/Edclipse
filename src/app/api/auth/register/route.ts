import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, createAuditLog } from "@/lib/auth-server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { name, email, password, confirmPassword } = body;

    // 1. Validation
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }

    if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 2. Check existing user
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 400 }
      );
    }

    // 3. Hash password and create user with status PENDING
    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: "STUDENT",
        status: "PENDING",
        sessionVersion: 1,
        freeCourseAllowance: 5,
        isUnlimitedFreeCourses: false,
        membershipType: "NORMAL",
      },
    });

    // 4. Audit Log
    await createAuditLog({
      action: "USER_REGISTERED",
      userId: user.id,
      metadata: { email: normalizedEmail, name: user.name },
    });

    return NextResponse.json(
      {
        success: true,
        message:
          "Registration submitted. Your account is waiting for administrator approval. You will be able to access VAULT LEARN after your account has been approved.",
        status: "PENDING",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "An error occurred while creating your account. Please try again." },
      { status: 500 }
    );
  }
}
