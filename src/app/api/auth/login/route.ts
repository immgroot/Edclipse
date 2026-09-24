import { NextResponse } from "next/server";
import { verifyPasscode, getOrCreateUserForPasscode, setSessionCookie } from "@/lib/auth";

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

    const verification = await verifyPasscode(passcode);

    if (!verification) {
      return NextResponse.json(
        { error: "Incorrect passcode." },
        { status: 401 }
      );
    }

    // Get or create dedicated database user for this passcode/learner
    const user = await getOrCreateUserForPasscode(verification);

    // Set secure HTTP-only session cookie
    await setSessionCookie({
      userId: user.id,
      role: verification.role,
      name: user.name || (verification.role === "ADMIN" ? "Administrator" : "Student"),
    });

    const redirectTo = verification.role === "ADMIN" ? "/admin" : "/";

    return NextResponse.json({
      success: true,
      role: verification.role,
      redirectTo,
      userName: user.name,
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred. Please try again." },
      { status: 500 }
    );
  }
}
