import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import { resolveSecurePlaybackAuth } from "@/lib/video-delivery";
import { verifyBunnyEmbedToken, verifyBunnyCdnToken, isValidBunnyVideoId } from "@/lib/bunny";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ lectureId: string }> }
) {
  const { user, error: authError } = await requireActiveUser();
  if (authError || !user) {
    if (authError === "ACCOUNT_PENDING") {
      return NextResponse.json({ error: "Your account is pending administrator approval." }, { status: 403 });
    }
    if (authError === "ACCOUNT_SUSPENDED") {
      return NextResponse.json({ error: "Your account has been suspended." }, { status: 403 });
    }
    if (authError === "ACCOUNT_REJECTED") {
      return NextResponse.json({ error: "Your account application was rejected." }, { status: 403 });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { lectureId } = await params;
  const urlObj = new URL(req.url);
  const requestedQuality = urlObj.searchParams.get("quality");
  const requestedFormat = urlObj.searchParams.get("format");
  const acceptHeader = req.headers.get("accept") || "";
  const wantsJson = requestedFormat === "json" || acceptHeader.includes("application/json");

  try {
    const authResult = await resolveSecurePlaybackAuth(user, lectureId, {
      quality: requestedQuality,
    });

    if (!authResult.authorized || !authResult.playback) {
      return NextResponse.json(
        {
          error: authResult.error || "Playback access denied.",
          reason: authResult.code,
        },
        { status: authResult.status || 403 }
      );
    }

    const { playback } = authResult;

    // Fail closed: Bunny playback requires a valid authorized Bunny video GUID
    if (playback.provider === "bunny") {
      if (!playback.videoId || !isValidBunnyVideoId(playback.videoId)) {
        return NextResponse.json(
          {
            error: "Invalid or missing Bunny video GUID.",
            code: "INVALID_BUNNY_VIDEO_ID",
          },
          { status: 500 }
        );
      }
    }

    // Optional: Explicit token verification probe (testing/tamper checking)
    // Strictly evaluated AFTER session authentication and course entitlement validation
    const probeToken = urlObj.searchParams.get("token") || urlObj.searchParams.get("bcdn_token");
    const probeExpires = urlObj.searchParams.get("expires");
    if (probeToken || probeExpires) {
      if (playback.provider !== "bunny") {
        return NextResponse.json(
          {
            error: "Token verification is only applicable to Bunny Stream playback.",
            code: "PROVIDER_NOT_SUPPORTED",
          },
          { status: 400 }
        );
      }
      if (!probeToken || !probeExpires) {
        return NextResponse.json(
          {
            error: "Both token and expires parameters are required for probe verification.",
            code: "INVALID_PROBE_REQUEST",
          },
          { status: 400 }
        );
      }
      const expNum = parseInt(probeExpires, 10);
      const now = Math.floor(Date.now() / 1000);
      if (isNaN(expNum) || !Number.isFinite(expNum) || expNum < now) {
        return NextResponse.json(
          { error: "Playback token expired", code: "TOKEN_EXPIRED" },
          { status: 403 }
        );
      }
      // Never fall back to Edclipse lectureId; strictly use authorized Bunny videoId
      const isValid = probeToken.startsWith("HS256-")
        ? verifyBunnyCdnToken(probeToken, playback.videoId, expNum)
        : verifyBunnyEmbedToken(probeToken, playback.videoId, expNum);
      if (!isValid) {
        return NextResponse.json(
          { error: "Invalid playback token signature", code: "INVALID_TOKEN_SIGNATURE" },
          { status: 403 }
        );
      }
    }

    // 1. If client requested JSON metadata (Player API / token refresh)
    if (wantsJson) {
      return NextResponse.json({
        success: true,
        lecture: authResult.lecture,
        playback,
      });
    }

    // 2. Direct Media Stream Delivery via CDN (Zero Next.js Proxy Load)
    // Select requested rendition if specified, otherwise default to HLS or direct stream
    let targetStreamUrl = playback.hlsUrl || playback.directUrl || playback.embedUrl;

    if (
      requestedQuality &&
      requestedQuality !== "auto" &&
      playback.qualities &&
      playback.qualities[requestedQuality]
    ) {
      targetStreamUrl = playback.qualities[requestedQuality];
    }

    if (!targetStreamUrl) {
      return NextResponse.json({ error: "Stream unavailable" }, { status: 404 });
    }

    // Fail closed: Prohibit unsigned playback for Bunny Stream
    if (playback.provider === "bunny" && (!playback.isSigned || !targetStreamUrl)) {
      return NextResponse.json(
        {
          error: "Unsigned playback prohibited for Bunny Stream.",
          code: "UNSIGNED_PLAYBACK_PROHIBITED",
        },
        { status: 500 }
      );
    }

    // Redirect client directly to Bunny CDN edge with signed credentials.
    // Offloads all media transfer, seek byte-ranges, and bandwidth from Next.js server.
    return NextResponse.redirect(targetStreamUrl, 307);
  } catch (error) {
    console.error("Video stream authorization error:", error);
    return NextResponse.json({ error: "Internal video delivery error" }, { status: 500 });
  }
}
