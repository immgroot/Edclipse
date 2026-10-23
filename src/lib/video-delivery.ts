import { prisma } from "@/lib/db";
import { isPlatformStaffRole, SessionUser } from "@/lib/types";
import { checkLectureEntitlement } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { extractBunnyVideoId, extractYouTubeId, extractVimeoId } from "@/lib/video-providers";
import {
  generateBunnySignedEmbedUrl,
  generateBunnySignedHlsUrl,
  generateBunnySignedDirectUrl,
  isBunnyTokenConfigured,
  isValidBunnyVideoId,
  DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS,
} from "@/lib/bunny";

export interface PlaybackCaptionTrack {
  id: string;
  title: string;
  url: string;
  fileType: string;
}

export interface PlaybackDeliveryPayload {
  provider: "bunny" | "direct" | "youtube" | "vimeo";
  videoId: string;
  libraryId: string | null;
  embedUrl: string;
  hlsUrl?: string | null;
  directUrl?: string | null;
  qualities?: Record<string, string>;
  expiresAt: number;
  expiresInSeconds: number;
  isSigned: boolean;
  duration: number;
  captions: PlaybackCaptionTrack[];
  isAdExempt?: boolean;
}

export interface SecurePlaybackAuthResult {
  authorized: boolean;
  status: number;
  error?: string;
  code?: string;
  lecture?: {
    id: string;
    title: string;
    duration: number;
    courseId: string;
    courseSlug: string;
    courseTitle: string;
    isStaffPreview: boolean;
    isAdExempt?: boolean;
  };
  playback?: PlaybackDeliveryPayload;
}

/**
 * Server-authoritative playback authorization and signed CDN URL issuer.
 *
 * Validates:
 * 1. Active authenticated session & valid user.
 * 2. Account standing (blocks PENDING, SUSPENDED, REJECTED).
 * 3. Published state for course, section, and lecture (unless staff preview).
 * 4. Active course entitlement or valid membership.
 * 5. Staff preview capabilities (ADMIN, SUPER_ADMIN, PLATFORM_ADMIN, or courses.view).
 *
 * Produces:
 * - Time-limited, signed Bunny Stream embed URLs (SHA-256).
 * - Directory-scoped signed Bunny CDN HLS stream URLs (HMAC-SHA256 V2 token_path).
 * - Multi-quality signed direct MP4 fallbacks.
 * - Entitlement-protected subtitle tracks.
 *
 * Invariant: Never exposes signing secrets (BUNNY_STREAM_TOKEN_AUTH_KEY or BUNNY_STREAM_API_KEY) to client!
 */
export async function resolveSecurePlaybackAuth(
  user: SessionUser | any,
  lectureId: string,
  options: {
    expiresInSeconds?: number;
    userIp?: string;
    quality?: string | null;
  } = {}
): Promise<SecurePlaybackAuthResult> {
  // 1. Verify User Session & Account Status
  if (!user || !user.id) {
    return {
      authorized: false,
      status: 401,
      error: "Authentication required for video playback.",
      code: "UNAUTHORIZED",
    };
  }

  const userStatus = (user.status || "ACTIVE").toUpperCase();
  if (userStatus === "PENDING") {
    return {
      authorized: false,
      status: 403,
      error: "Your account is pending administrator approval.",
      code: "ACCOUNT_PENDING",
    };
  }
  if (userStatus === "SUSPENDED") {
    return {
      authorized: false,
      status: 403,
      error: "Your account has been suspended.",
      code: "ACCOUNT_SUSPENDED",
    };
  }
  if (userStatus === "REJECTED") {
    return {
      authorized: false,
      status: 403,
      error: "Your account application was rejected.",
      code: "ACCOUNT_REJECTED",
    };
  }

  // 2. Fetch Lecture, Section, Course, and Attachments
  const lecture = await prisma.lecture.findUnique({
    where: { id: lectureId },
    include: {
      section: {
        include: {
          course: true,
        },
      },
      attachments: true,
    },
  });

  if (!lecture) {
    return {
      authorized: false,
      status: 404,
      error: "Lecture not found.",
      code: "LECTURE_NOT_FOUND",
    };
  }

  // 3. Resolve Staff Preview Authorization
  const isPlatformStaff = isPlatformStaffRole(user.role);
  let isStaffPreview = isPlatformStaff;

  if (!isStaffPreview) {
    // Check specific staff capabilities
    const canViewCourses = await hasStaffCapability40(user.id, "content.courses.view");
    const canManageCurriculum = await hasStaffCapability40(user.id, "content.curriculum.lectures.edit");
    if (canViewCourses || canManageCurriculum) {
      isStaffPreview = true;
    }
  }

  // 4. Verify Published Lifecycle Rules
  if (!isStaffPreview) {
    const isLecturePub = lecture.status?.toUpperCase() === "PUBLISHED";
    const isSectionPub = lecture.section.status?.toUpperCase() === "PUBLISHED";
    const isCoursePub = lecture.section.course.status?.toUpperCase() === "PUBLISHED";

    if (!isLecturePub || !isSectionPub || !isCoursePub) {
      return {
        authorized: false,
        status: 404,
        error: "Lecture not available.",
        code: "LECTURE_UNPUBLISHED",
      };
    }
  }

  // 5. Verify Active Course Entitlement & DEC-029 Ad Exemption
  let isAdExempt = isStaffPreview;
  if (!isStaffPreview) {
    const entitlement = await checkLectureEntitlement(user.id, lectureId, user.role);
    if (!entitlement.hasAccess) {
      return {
        authorized: false,
        status: 403,
        error: "Active course enrollment required.",
        code: entitlement.reason || "NOT_ENROLLED",
      };
    }

    // DEC-029: Direct cash/wallet purchases are 100% ad-free during valid access, even for Starter accounts.
    const enrType = (entitlement as any).enrollment?.enrollmentType || (entitlement as any).enrollment?.type;
    if (
      enrType === "PAID" ||
      enrType === "ADMIN_PAID" ||
      enrType === "ADMIN_COMPLIMENTARY" ||
      enrType === "ADMIN_FREE"
    ) {
      isAdExempt = true;
    }
  }

  // 6. Handle Retired Video Providers
  if (
    lecture.videoProvider === "google-drive" ||
    (lecture.videoUrl && lecture.videoUrl.includes("drive.google.com"))
  ) {
    return {
      authorized: false,
      status: 410,
      error: "Google Drive course video playback has been retired. Bunny Stream is the exclusive course-video provider.",
      code: "PROVIDER_RETIRED",
    };
  }

  // 7. Resolve Upstream Video Identifiers
  const lectureAny = lecture as any;
  let bunnyId = lectureAny.bunnyVideoId;
  let bunnyLib = lectureAny.bunnyLibraryId || process.env.BUNNY_STREAM_LIBRARY_ID || "763761";

  if (!bunnyId && lecture.videoProvider === "bunny") {
    const extracted = extractBunnyVideoId(lecture.videoUrl);
    bunnyId = extracted?.videoId || (lecture.videoUrl.includes("mediadelivery.net") ? lecture.videoUrl : null);
    if (extracted?.libraryId) bunnyLib = extracted.libraryId;
  }

  if (!bunnyId && lecture.videoMetadata) {
    try {
      const meta = JSON.parse(lecture.videoMetadata);
      bunnyId = meta.bunnyVideoId || meta.bunny?.videoId || (meta.provider === "bunny" ? meta.videoId : null);
      if (meta.bunnyLibraryId || meta.bunny?.libraryId) {
        bunnyLib = meta.bunnyLibraryId || meta.bunny.libraryId;
      }
    } catch {}
  }

  const hasBunny = Boolean(bunnyId);
  const expiresInSeconds = options.expiresInSeconds || DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS;
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME || "vz-default.b-cdn.net";

  // Format safe subtitle attachment tracks
  const subtitleAttachments = lecture.attachments.filter((att) => {
    const ft = (att.fileType || "").toLowerCase();
    const title = att.title.toLowerCase();
    return (
      ft === "vtt" ||
      ft === "srt" ||
      title.endsWith(".vtt") ||
      title.endsWith(".srt") ||
      title.includes("caption") ||
      title.includes("subtitle")
    );
  });

  const captions: PlaybackCaptionTrack[] = subtitleAttachments.map((att) => ({
    id: att.id,
    title: att.title,
    url: `/api/attachments/${att.id}?vtt=true`,
    fileType: att.fileType,
  }));

  // Enrich with multilingual captions from videoMetadata (Bunny Stream captions)
  if (lecture.videoMetadata) {
    try {
      const meta = JSON.parse(lecture.videoMetadata);
      if (Array.isArray(meta.captions)) {
        for (const cap of meta.captions) {
          if (cap && cap.srclang && !captions.some((c) => c.id === `bunny_${cap.srclang}`)) {
            captions.push({
              id: `bunny_${cap.srclang}`,
              title: cap.label || cap.srclang.toUpperCase(),
              url: `/api/lectures/${lecture.id}/captions/${encodeURIComponent(cap.srclang)}`,
              fileType: "vtt",
            });
          }
        }
      }
    } catch {}
  }

  // 8. Generate Provider-Specific Playback Delivery Credentials
  if (lecture.videoProvider === "bunny" || (hasBunny && bunnyId)) {
    if (!bunnyId || !isValidBunnyVideoId(bunnyId)) {
      return {
        authorized: false,
        status: 500,
        error: "Bunny video GUID is invalid or could not be resolved for this lecture.",
        code: "INVALID_BUNNY_CONFIGURATION",
      };
    }

    // Fail closed: Require active Bunny token configuration
    if (!isBunnyTokenConfigured()) {
      return {
        authorized: false,
        status: 500,
        error: "Secure playback configuration unavailable: BUNNY_STREAM_TOKEN_AUTH_KEY is not configured.",
        code: "STREAM_SIGNING_NOT_CONFIGURED",
      };
    }

    // Generate signed Bunny Stream Embed URL
    const signedEmbed = generateBunnySignedEmbedUrl(bunnyLib, bunnyId, {
      expiresAt,
      autoplay: false,
      preload: true,
      responsive: true,
    });

    if (!signedEmbed.isSigned || !signedEmbed.url) {
      return {
        authorized: false,
        status: 500,
        error: signedEmbed.error || "Failed to generate signed Bunny embed URL.",
        code: "STREAM_SIGNING_FAILED",
      };
    }

    // Generate signed Bunny CDN HLS Stream URL (Directory Token V2 Path Format for Segment Inheritance)
    const signedHls = generateBunnySignedHlsUrl(cdnHostname, bunnyId, {
      expiresAt,
      userIp: options.userIp,
      usePathFormat: true,
    });

    // Generate signed direct MP4 fallbacks (e.g. 720p, 1080p, 480p)
    const signedDirect = generateBunnySignedDirectUrl(cdnHostname, bunnyId, options.quality || "720", {
      expiresAt,
    });

    const qualities: Record<string, string> = {};
    for (const res of ["1080", "720", "480", "360"]) {
      const qResult = generateBunnySignedDirectUrl(cdnHostname, bunnyId, res, { expiresAt });
      if (qResult.isSigned && qResult.url) {
        qualities[`${res}p`] = qResult.url;
      }
    }

    return {
      authorized: true,
      status: 200,
      lecture: {
        id: lecture.id,
        title: lecture.title,
        duration: lecture.duration,
        courseId: lecture.section.courseId,
        courseSlug: lecture.section.course.slug,
        courseTitle: lecture.section.course.title,
        isStaffPreview,
        isAdExempt,
      },
      playback: {
        isAdExempt,
        provider: "bunny",
        videoId: bunnyId,
        libraryId: bunnyLib,
        embedUrl: signedEmbed.url,
        hlsUrl: signedHls.isSigned ? signedHls.url : null,
        directUrl: signedDirect.isSigned ? signedDirect.url : null,
        qualities,
        expiresAt,
        expiresInSeconds,
        isSigned: true,
        duration: lecture.duration,
        captions,
      },
    };
  }

  // Fallback for YouTube or Vimeo if legacy content configured
  if (lecture.videoProvider === "youtube") {
    const ytId = extractYouTubeId(lecture.videoUrl);
    if (!ytId) {
      return {
        authorized: false,
        status: 400,
        error: "Invalid YouTube video configuration.",
        code: "INVALID_VIDEO_CONFIGURATION",
      };
    }
    return {
      authorized: true,
      status: 200,
      lecture: {
        id: lecture.id,
        title: lecture.title,
        duration: lecture.duration,
        courseId: lecture.section.courseId,
        courseSlug: lecture.section.course.slug,
        courseTitle: lecture.section.course.title,
        isStaffPreview,
        isAdExempt,
      },
      playback: {
        isAdExempt,
        provider: "youtube",
        videoId: ytId,
        libraryId: null,
        embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`,
        expiresAt,
        expiresInSeconds,
        isSigned: false,
        duration: lecture.duration,
        captions,
      },
    };
  }

  if (lecture.videoProvider === "vimeo") {
    const vimeoId = extractVimeoId(lecture.videoUrl);
    if (!vimeoId) {
      return {
        authorized: false,
        status: 400,
        error: "Invalid Vimeo video configuration.",
        code: "INVALID_VIDEO_CONFIGURATION",
      };
    }
    return {
      authorized: true,
      status: 200,
      lecture: {
        id: lecture.id,
        title: lecture.title,
        duration: lecture.duration,
        courseId: lecture.section.courseId,
        courseSlug: lecture.section.course.slug,
        courseTitle: lecture.section.course.title,
        isStaffPreview,
        isAdExempt,
      },
      playback: {
        isAdExempt,
        provider: "vimeo",
        videoId: vimeoId,
        libraryId: null,
        embedUrl: `https://player.vimeo.com/video/${vimeoId}`,
        expiresAt,
        expiresInSeconds,
        isSigned: false,
        duration: lecture.duration,
        captions,
      },
    };
  }

  if (lecture.videoProvider === "direct") {
    const rawUrl = (lecture.videoUrl || "").trim();
    if (
      !rawUrl ||
      (!rawUrl.startsWith("https://") &&
        !rawUrl.startsWith("http://") &&
        !rawUrl.startsWith("/"))
    ) {
      return {
        authorized: false,
        status: 400,
        error: "Invalid or unsafe direct video URL.",
        code: "UNSAFE_DIRECT_URL",
      };
    }

    return {
      authorized: true,
      status: 200,
      lecture: {
        id: lecture.id,
        title: lecture.title,
        duration: lecture.duration,
        courseId: lecture.section.courseId,
        courseSlug: lecture.section.course.slug,
        courseTitle: lecture.section.course.title,
        isStaffPreview,
        isAdExempt,
      },
      playback: {
        isAdExempt,
        provider: "direct",
        videoId: lecture.id,
        libraryId: null,
        embedUrl: rawUrl,
        directUrl: rawUrl,
        expiresAt,
        expiresInSeconds,
        isSigned: false,
        duration: lecture.duration,
        captions,
      },
    };
  }

  return {
    authorized: false,
    status: 400,
    error: `Unsupported or unconfigured video provider: ${lecture.videoProvider || "none"}`,
    code: "UNSUPPORTED_PROVIDER",
  };
}
