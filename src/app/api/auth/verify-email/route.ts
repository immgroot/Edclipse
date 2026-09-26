import { NextResponse } from "next/server";
import { verifyEmailToken } from "@/lib/tokens";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`verify-email:${ip}`, { windowMs: 60 * 1000, max: 15 });
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please wait a minute." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const token = body.token;

    if (!token || typeof token !== "string") {
      return NextResponse.json(
        { error: "Verification token is required." },
        { status: 400 }
      );
    }

    const result = await verifyEmailToken(token.trim());

    if (!result.success) {
      if (result.reason === "ALREADY_USED") {
        const user = (result as any).user;
        const currentStatus = user?.status || "PENDING";
        const isApproved = currentStatus === "ACTIVE";

        const { signStatusToken, maskEmail } = await import("@/lib/tokens");
        const statusToken = user ? await signStatusToken(user.id, user.email || "") : null;
        const masked = maskEmail(user?.email);

        const response = NextResponse.json(
          {
            success: true,
            alreadyVerified: true,
            status: currentStatus,
            maskedEmail: masked,
            message: isApproved
              ? "Your email is verified and your Edclipse account is approved."
              : "Your email is already verified and your application is pending administrator review.",
          },
          { status: 200 }
        );

        if (statusToken) {
          response.cookies.set("edclipse_account_status_token", statusToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 7 * 24 * 60 * 60,
          });
        }

        return response;
      }

      if (result.reason === "EXPIRED") {
        return NextResponse.json(
          {
            success: false,
            error: "EXPIRED",
            message: "This verification link has expired (valid for 24 hours). Please request a new verification email.",
          },
          { status: 400 }
        );
      }

      return NextResponse.json(
        {
          success: false,
          error: "INVALID_TOKEN",
          message: "The verification link is invalid or malformed.",
        },
        { status: 400 }
      );
    }

    const { signStatusToken, maskEmail } = await import("@/lib/tokens");
    const statusToken = await signStatusToken(result.user.id, result.user.email || "");
    const masked = maskEmail(result.user.email);
    const userStatus = result.user.status || "PENDING";
    const isApproved = userStatus === "ACTIVE";

    const response = NextResponse.json({
      success: true,
      status: userStatus,
      maskedEmail: masked,
      message: isApproved
        ? "Your email has been verified successfully and your Edclipse account is active!"
        : "Your email has been verified successfully. Your Edclipse access request is now waiting for administrator approval.",
    });

    response.cookies.set("edclipse_account_status_token", statusToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error("Verify email error:", error);
    return NextResponse.json(
      { error: "An error occurred while verifying your email. Please try again." },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json(
        { error: "Verification token parameter is required." },
        { status: 400 }
      );
    }

    const ip = getClientIp(req);
    const rl = await rateLimit(`verify-email-get:${ip}`, { windowMs: 60 * 1000, max: 20 });
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please wait." },
        { status: 429 }
      );
    }

    const result = await verifyEmailToken(token.trim());

    if (!result.success) {
      if (result.reason === "ALREADY_USED") {
        const user = (result as any).user;
        const currentStatus = user?.status || "PENDING";
        return NextResponse.json({
          success: true,
          alreadyVerified: true,
          status: currentStatus,
          message: currentStatus === "ACTIVE"
            ? "Email is verified and account is active."
            : "Email was already verified and awaiting approval.",
        });
      }

      return NextResponse.json(
        {
          success: false,
          error: result.reason,
          message:
            result.reason === "EXPIRED"
              ? "Verification link has expired. Please request a new one."
              : "Invalid verification link.",
        },
        { status: 400 }
      );
    }

    const currentStatus = result.user.status || "PENDING";
    return NextResponse.json({
      success: true,
      status: currentStatus,
      message: currentStatus === "ACTIVE"
        ? "Email successfully verified! Your account is active."
        : "Email successfully verified! Awaiting administrator approval.",
    });
  } catch (error) {
    console.error("GET verify email error:", error);
    return NextResponse.json(
      { error: "An error occurred during email verification." },
      { status: 500 }
    );
  }
}
