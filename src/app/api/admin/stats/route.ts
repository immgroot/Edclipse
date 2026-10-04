import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { formatMoney } from "@/lib/payments/regional";
import { getEffectivePermissions } from "@/lib/permissions/service";

export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const effective = await getEffectivePermissions(session.userId);
  const canViewFinancials = Boolean(
    effective.isSuperAdmin ||
    effective.permissions["payments.view"] ||
    effective.permissions["orders.view"]
  );

  try {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const [
      coursesCount,
      sectionsCount,
      lectures,
      recentCourses,
      recentProgress,
      pendingPaymentsCount,
      pendingUsersCount,
      openSupportTicketsCount,
      oldestSupportTicket,
      pendingTrialReviewsCount,
      monthlyCompletedPayments,
    ] = await Promise.all([
      prisma.course.count(),
      prisma.section.count(),
      prisma.lecture.findMany({
        select: { duration: true, status: true },
      }),
      prisma.course.findMany({
        orderBy: { updatedAt: "desc" },
        take: 5,
        include: {
          _count: {
            select: { sections: true },
          },
        },
      }),
      prisma.progress.findMany({
        orderBy: { lastWatchedAt: "desc" },
        take: 8,
        include: {
          lecture: {
            select: {
              id: true,
              title: true,
              duration: true,
              section: {
                select: {
                  title: true,
                  course: {
                    select: {
                      id: true,
                      title: true,
                      slug: true,
                    },
                  },
                },
              },
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              role: true,
            },
          },
        },
      }),
      prisma.payment.count({
        where: {
          status: { in: ["AWAITING_PAYMENT", "UNDER_REVIEW"] },
          isBinned: false,
        },
      }),
      prisma.user.count({
        where: {
          status: "PENDING",
        },
      }),
      prisma.supportConversation.count({
        where: {
          status: { in: ["OPEN", "WAITING_FOR_SUPPORT"] },
        },
      }),
      prisma.supportConversation.findFirst({
        where: {
          status: { in: ["OPEN", "WAITING_FOR_SUPPORT"] },
        },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
      }),
      prisma.user.count({
        where: {
          trialStatus: "REVIEW_REQUIRED",
        },
      }),
      prisma.payment.findMany({
        where: {
          status: { in: ["PAID", "MANUALLY_VERIFIED", "VERIFIED"] },
          isBinned: false,
          createdAt: { gte: startOfMonth },
        },
        select: {
          amountMinor: true,
          currency: true,
        },
      }),
    ]);

    const totalLecturesCount = lectures.length;
    const totalDurationSeconds = lectures.reduce((acc, l) => acc + (l.duration || 0), 0);

    // Calculate oldest ticket waiting time in minutes
    let oldestTicketAgeMinutes: number | null = null;
    if (oldestSupportTicket?.createdAt) {
      oldestTicketAgeMinutes = Math.max(
        0,
        Math.floor((Date.now() - new Date(oldestSupportTicket.createdAt).getTime()) / 60000)
      );
    }

    // Aggregate monthly revenue by currency
    const revenueByCurrency: Record<string, { amountMinor: number; count: number }> = {
      PKR: { amountMinor: 0, count: 0 },
      INR: { amountMinor: 0, count: 0 },
      USD: { amountMinor: 0, count: 0 },
    };

    for (const p of monthlyCompletedPayments) {
      const cur = (p.currency || "USD").toUpperCase();
      if (!revenueByCurrency[cur]) {
        revenueByCurrency[cur] = { amountMinor: 0, count: 0 };
      }
      revenueByCurrency[cur].amountMinor += p.amountMinor || 0;
      revenueByCurrency[cur].count += 1;
    }

    const monthlyRevenue = canViewFinancials ? {
      PKR: {
        amountMinor: revenueByCurrency.PKR.amountMinor,
        formatted: formatMoney({ amountMinor: revenueByCurrency.PKR.amountMinor, currency: "PKR" }),
        count: revenueByCurrency.PKR.count,
      },
      INR: {
        amountMinor: revenueByCurrency.INR.amountMinor,
        formatted: formatMoney({ amountMinor: revenueByCurrency.INR.amountMinor, currency: "INR" }),
        count: revenueByCurrency.INR.count,
      },
      USD: {
        amountMinor: revenueByCurrency.USD.amountMinor,
        formatted: formatMoney({ amountMinor: revenueByCurrency.USD.amountMinor, currency: "USD" }),
        count: revenueByCurrency.USD.count,
      },
    } : null;

    const operationalQueue = {
      pendingPayments: pendingPaymentsCount,
      pendingUsers: pendingUsersCount,
      openSupportTickets: openSupportTicketsCount,
      oldestTicketAgeMinutes,
      pendingTrialReviews: pendingTrialReviewsCount,
      totalActionRequired:
        pendingPaymentsCount +
        pendingUsersCount +
        openSupportTicketsCount +
        pendingTrialReviewsCount,
    };

    return NextResponse.json({
      totalCourses: coursesCount,
      totalSections: sectionsCount,
      totalLectures: totalLecturesCount,
      totalDurationSeconds,
      recentCourses,
      recentActivity: recentProgress.map((p) => ({
        id: p.id,
        userRole: p.user.role,
        userName: p.user.name,
        lectureTitle: p.lecture.title,
        sectionTitle: p.lecture.section.title,
        courseTitle: p.lecture.section.course.title,
        courseSlug: p.lecture.section.course.slug,
        currentPosition: p.currentPosition,
        duration: p.duration || p.lecture.duration,
        completed: p.completed,
        lastWatchedAt: p.lastWatchedAt.toISOString(),
      })),
      operationalQueue,
      monthlyRevenue,
    });
  } catch (error) {
    console.error("Admin stats error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
