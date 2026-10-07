import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireStaffCapability40("system.health.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const telemetryAuth = await requireStaffCapability40("system.health.telemetry.view");
  const canTelemetry = telemetryAuth.authorized;

  const startTime = Date.now();

  try {
    // 1. Database Connectivity & Latency
    let dbStatus = "OPERATIONAL";
    let dbLatencyMs = 0;
    try {
      const dbStart = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Date.now() - dbStart;
    } catch (err: any) {
      dbStatus = "DOWN";
      console.error("DB Health check failed:", err);
    }

    // 2. Bunny Stream CDN Configuration
    const bunnyKey = process.env.BUNNY_STREAM_API_KEY;
    const bunnyLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID;
    const bunnyStatus = bunnyKey && bunnyLibraryId ? "CONFIGURED" : "DEGRADED";

    // 3. Email Delivery (Resend)
    const resendKey = process.env.RESEND_API_KEY;
    const emailStatus = resendKey ? "CONFIGURED" : "UNCONFIGURED";

    // 4. Regional Pricing Engine
    const regionalStatus = "OPERATIONAL";

    // 5. Data Invariant Diagnostics
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 3600 * 1000);

    const [
      publishedCourses,
      corruptedWallets,
      membershipTiers,
      stalePaymentsCount,
      expiredSessionsCount,
    ] = await Promise.all([
      // Published courses with sections & lectures count
      prisma.course.findMany({
        where: { status: "PUBLISHED" },
        select: {
          id: true,
          title: true,
          slug: true,
          sections: {
            select: {
              lectures: {
                select: { id: true },
              },
            },
          },
        },
      }),

      // Users with missing currency or negative balance
      prisma.user.findMany({
        where: {
          OR: [
            { walletCurrency: "" },
            { walletBalanceMinor: { lt: 0 } },
          ],
        },
        select: {
          id: true,
          email: true,
          walletBalanceMinor: true,
          walletCurrency: true,
          pricingRegion: true,
        },
        take: 20,
      }),

      // Membership tiers and access rules
      prisma.membershipTier.findMany({
        include: {
          courseAccessRules: true,
        },
      }),

      // Payments pending review older than 48 hours
      prisma.payment.count({
        where: {
          status: { in: ["AWAITING_PAYMENT", "UNDER_REVIEW"] },
          isBinned: false,
          createdAt: { lt: fortyEightHoursAgo },
        },
      }),

      // Expired user sessions
      prisma.userSession.count({
        where: {
          expiresAt: { lt: new Date() },
        },
      }),
    ]);

    // Zero-lecture published courses
    const emptyPublishedCourses = publishedCourses.filter((course) => {
      const totalLectures = course.sections.reduce(
        (acc, sec) => acc + sec.lectures.length,
        0
      );
      return totalLectures === 0;
    });

    // Unmapped membership tiers (no rules and not unlimited/all-inclusive)
    const unmappedTiers = membershipTiers.filter(
      (tier) =>
        tier.accessMode !== "ALL_PUBLISHED_COURSES_INCLUDED" &&
        !tier.isUnlimited &&
        tier.courseAccessRules.length === 0
    );

    // Compute overall system health status
    let overallHealth: "HEALTHY" | "WARNING" | "CRITICAL" = "HEALTHY";
    const issues: string[] = [];

    if (dbStatus !== "OPERATIONAL") {
      overallHealth = "CRITICAL";
      issues.push("Primary PostgreSQL Database is unreachable");
    }

    if (bunnyStatus !== "CONFIGURED") {
      if (overallHealth !== "CRITICAL") overallHealth = "WARNING";
      issues.push("Bunny Stream CDN credentials are incomplete");
    }

    if (emptyPublishedCourses.length > 0) {
      if (overallHealth !== "CRITICAL") overallHealth = "WARNING";
      issues.push(`${emptyPublishedCourses.length} published course(s) contain zero lectures`);
    }

    if (corruptedWallets.length > 0) {
      if (overallHealth !== "CRITICAL") overallHealth = "WARNING";
      issues.push(`${corruptedWallets.length} user wallet(s) have unpopulated currency or negative balances`);
    }

    if (stalePaymentsCount > 0) {
      if (overallHealth !== "CRITICAL") overallHealth = "WARNING";
      issues.push(`${stalePaymentsCount} payment proof(s) awaiting verification for over 48 hours`);
    }

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      latencyMs: canTelemetry ? Date.now() - startTime : null,
      status: overallHealth,
      issues,
      services: {
        database: {
          status: dbStatus,
          latencyMs: canTelemetry ? dbLatencyMs : null,
          label: "PostgreSQL Database",
        },
        bunnyStream: {
          status: bunnyStatus,
          configuredKey: Boolean(bunnyKey),
          configuredLibrary: Boolean(bunnyLibraryId),
          label: "Bunny Stream Video CDN",
        },
        email: {
          status: emailStatus,
          label: "Transactional Email Delivery",
        },
        regionalEngine: {
          status: regionalStatus,
          label: "Regional Pricing Engine (PKR/INR/USD)",
        },
      },
      diagnostics: {
        emptyPublishedCourses: emptyPublishedCourses.map((c) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
        })),
        corruptedWallets: corruptedWallets.map((w) => ({
          id: w.id,
          email: w.email,
          balanceMinor: w.walletBalanceMinor,
          currency: w.walletCurrency,
          region: w.pricingRegion,
        })),
        unmappedTiers: unmappedTiers.map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          accessMode: t.accessMode,
        })),
        stalePaymentsCount,
        expiredSessionsCount,
      },
    });
  } catch (err: any) {
    console.error("Health check failure:", err);
    return NextResponse.json(
      { error: err.message || "Failed to execute health check" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireStaffCapability40("system.health.diagnostics.run");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { action } = body;

    if (!action) {
      return NextResponse.json({ error: "Action is required" }, { status: 400 });
    }

    if (action === "NORMALIZE_WALLET_CURRENCIES") {
      // Find users with missing or empty walletCurrency
      const usersWithEmptyCurrency = await prisma.user.findMany({
        where: {
          walletCurrency: "",
        },
        select: {
          id: true,
          pricingRegion: true,
          walletBalanceMinor: true,
        },
      });

      // Platform safety rule:
      // Only accounts with walletBalanceMinor === 0 can be safely auto-normalized.
      // Non-zero balances must NEVER be bulk redenominated to prevent ledger corruption.
      const zeroBalanceUsers = usersWithEmptyCurrency.filter(
        (u) => (u.walletBalanceMinor || 0) === 0
      );
      const flaggedNonZero = usersWithEmptyCurrency.filter(
        (u) => (u.walletBalanceMinor || 0) !== 0
      );

      let updatedCount = 0;
      for (const u of zeroBalanceUsers) {
        let assignedCurrency = "USD";
        if (u.pricingRegion === "PK") assignedCurrency = "PKR";
        else if (u.pricingRegion === "IN") assignedCurrency = "INR";

        await prisma.user.update({
          where: { id: u.id },
          data: { walletCurrency: assignedCurrency },
        });
        updatedCount++;
      }

      await createAuditLog({
        action: "HEALTH_REMEDIATION_WALLET_CURRENCIES",
        userId: auth.user.id,
        metadata: JSON.stringify({
          fixedCount: updatedCount,
          flaggedCount: flaggedNonZero.length,
          flaggedIds: flaggedNonZero.map((u) => u.id),
        }),
      });

      const message =
        flaggedNonZero.length > 0
          ? `Normalized ${updatedCount} zero-balance wallet(s). ${flaggedNonZero.length} account(s) with non-zero balances were flagged for manual review to prevent unauthorized currency redenomination.`
          : `Successfully normalized wallet currencies for ${updatedCount} zero-balance user account(s).`;

      return NextResponse.json({
        success: true,
        message,
        count: updatedCount,
        flaggedCount: flaggedNonZero.length,
        flaggedUsers: flaggedNonZero.map((u) => ({
          id: u.id,
          balanceMinor: u.walletBalanceMinor,
          region: u.pricingRegion,
        })),
      });
    }

    if (action === "UNPUBLISH_EMPTY_COURSES") {
      const published = await prisma.course.findMany({
        where: { status: "PUBLISHED" },
        include: {
          sections: {
            include: { lectures: { select: { id: true } } },
          },
        },
      });

      const emptyCourseIds = published
        .filter((c) => c.sections.reduce((acc, s) => acc + s.lectures.length, 0) === 0)
        .map((c) => c.id);

      if (emptyCourseIds.length > 0) {
        await prisma.course.updateMany({
          where: { id: { in: emptyCourseIds } },
          data: { status: "DRAFT" },
        });
      }

      await createAuditLog({
        action: "HEALTH_REMEDIATION_UNPUBLISH_EMPTY_COURSES",
        userId: auth.user.id,
        metadata: JSON.stringify({ unpublishedIds: emptyCourseIds }),
      });

      return NextResponse.json({
        success: true,
        message: `Safely converted ${emptyCourseIds.length} zero-lecture course(s) from Published to Draft.`,
        count: emptyCourseIds.length,
      });
    }

    if (action === "CLEAR_STALE_SESSIONS") {
      const result = await prisma.userSession.deleteMany({
        where: {
          expiresAt: { lt: new Date() },
        },
      });

      await createAuditLog({
        action: "HEALTH_REMEDIATION_CLEAR_STALE_SESSIONS",
        userId: auth.user.id,
        metadata: JSON.stringify({ deletedCount: result.count }),
      });

      return NextResponse.json({
        success: true,
        message: `Successfully purged ${result.count} expired user session record(s).`,
        count: result.count,
      });
    }

    return NextResponse.json({ error: `Unknown remediation action: ${action}` }, { status: 400 });
  } catch (err: any) {
    console.error("Remediation execution error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to execute remediation" },
      { status: 500 }
    );
  }
}
