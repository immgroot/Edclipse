import { NextResponse } from "next/server";
import { verifyPasscode, getOrCreateUserForRole, setSessionCookie } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { passcode } = body;

    if (!passcode || typeof passcode !== "string") {
      return NextResponse.json(
        { error: "Incorrect passcode." },
        { status: 401 }
      );
    }

    const role = await verifyPasscode(passcode);

    if (!role) {
      return NextResponse.json(
        { error: "Incorrect passcode." },
        { status: 401 }
      );
    }

    // Get or create database user for this role
    const user = await getOrCreateUserForRole(role);

    // Set secure HTTP-only session cookie
    await setSessionCookie({
      userId: user.id,
      role,
      name: user.name || (role === "ADMIN" ? "Administrator" : "Student"),
    });

    const redirectTo = role === "ADMIN" ? "/admin" : "/";

    return NextResponse.json({
      success: true,
      role,
      redirectTo,
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred. Please try again." },
      { status: 500 }
    );
  }
}
