import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole } from "@/lib/types";
import { checkUserCapability40, loadUserContext40, requireStaffCapability40 } from "@/lib/permissions/service-4-0";
import { formatMoney } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/support/student-context?ticketId=<ticketId>
 * 
 * Context-scoped endpoint providing student context for a specific support ticket.
 * Decoupled from global Users & Accounts (users.directory.* / users.detail.*).
 * 
 * Security Invariants:
 * 1. Requires active platform staff session.
 * 2. Requires ticket view capability (support.ticket.view).
 * 3. Requires support student context capability (support.context.student.open).
 * 4. Bound strictly to a verified ticketId (ticket.userId). No client-supplied userId.
 * 5. Returns minimized view model scoped to granular support-context capabilities:
 *    - identity_view
 *    - account_status_view
 *    - region_view
 *    - membership_view
 *    - enrollments_view
 *    - purchase_summary_view
 * 6. ZERO wallet ledger, session, IP, or global administrative metadata returned.
 */
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId || !isPlatformStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized staff access" }, { status: 401 });
    }

    // 1. Staff Status & Base Support Desk Check
    const authTicketView = await requireStaffCapability40("support.ticket.view");
    if (!authTicketView.authorized) {
      return NextResponse.json({ error: authTicketView.error }, { status: authTicketView.status });
    }

    // 2. 4.0 Support Context Gate (support.context.student.open)
    const openCapability = await checkUserCapability40(session.userId, "support.context.student.open");
    if (!openCapability.allowed) {
      return NextResponse.json(
        { error: openCapability.explanation || "Support student context access is locked." },
        { status: 403 }
      );
    }

    // 3. Ticket Binding: Must supply ticketId and resolve student THROUGH the ticket
    const { searchParams } = new URL(req.url);
    const ticketId = searchParams.get("ticketId")?.trim();
    if (!ticketId) {
      return NextResponse.json({ error: "ticketId query parameter is required" }, { status: 400 });
    }

    const ticket = await prisma.supportConversation.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        userId: true,
        subject: true,
        category: true,
        status: true,
        priority: true,
        assignedToStaffId: true,
        teamId: true,
        createdAt: true,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: "Support ticket not found" }, { status: 404 });
    }

    // 4. Resolve the student strictly through ticket.userId
    const student = await prisma.user.findUnique({
      where: { id: ticket.userId },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        pricingRegion: true,
        createdAt: true,
        membershipType: true,
        membershipExpiresAt: true,
      },
    });

    if (!student) {
      return NextResponse.json({ error: "Student associated with ticket not found" }, { status: 404 });
    }

    // 5. Evaluate Granular 4.0 Support-Context Capabilities
    const [
      capIdentity,
      capStatus,
      capRegion,
      capMembership,
      capEnrollments,
      capPurchases,
    ] = await Promise.all([
      checkUserCapability40(session.userId, "support.context.student.identity_view"),
      checkUserCapability40(session.userId, "support.context.student.account_status_view"),
      checkUserCapability40(session.userId, "support.context.student.region_view"),
      checkUserCapability40(session.userId, "support.context.student.membership_view"),
      checkUserCapability40(session.userId, "support.context.student.enrollments_view"),
      checkUserCapability40(session.userId, "support.context.student.purchase_summary_view"),
    ]);

    const now = new Date();

    // 6. Selective DB Queries (Query minimization: only fetch what staff is authorized to see)
    let membershipSummary: any = null;
    if (capMembership.allowed) {
      const activePeriod = await prisma.subscriptionPeriod.findFirst({
        where: {
          userId: student.id,
          status: "ACTIVE",
          expiresAt: { gt: now },
        },
        include: {
          tier: { select: { id: true, name: true } },
          offer: { select: { id: true, name: true } },
        },
        orderBy: { expiresAt: "desc" },
      });

      const hasActive = Boolean(
        activePeriod ||
        student.membershipType === "UNLIMITED" ||
        (student.membershipExpiresAt && student.membershipExpiresAt > now)
      );

      membershipSummary = {
        tierName: activePeriod?.tierNameSnapshot || activePeriod?.tier?.name || (student.membershipType === "UNLIMITED" ? "Unlimited" : null),
        offerTitle: activePeriod?.offerNameSnapshot || activePeriod?.offer?.name || null,
        status: hasActive ? "ACTIVE" : "EXPIRED",
        expiresAt: activePeriod?.expiresAt || student.membershipExpiresAt || null,
        isUnlimited: student.membershipType === "UNLIMITED",
      };
    }

    let enrollmentsSummary: any[] = [];
    if (capEnrollments.allowed) {
      const enrollments = await prisma.enrollment.findMany({
        where: { userId: student.id },
        select: {
          id: true,
          status: true,
          grantedAt: true,
          expiresAt: true,
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
              thumbnailUrl: true,
            },
          },
        },
        orderBy: { grantedAt: "desc" },
        take: 10,
      });

      enrollmentsSummary = enrollments.map((en) => ({
        id: en.id,
        status: en.status,
        courseTitle: en.course.title,
        courseSlug: en.course.slug,
        thumbnailUrl: en.course.thumbnailUrl,
        grantedAt: en.grantedAt,
      }));
    }

    let purchaseSummary: any[] = [];
    if (capPurchases.allowed) {
      const payments = await prisma.payment.findMany({
        where: {
          userId: student.id,
          status: { in: ["VERIFIED", "PENDING", "REFUNDED", "VOIDED", "MANUALLY_VERIFIED", "PAID"] },
        },
        select: {
          id: true,
          amountMinor: true,
          currency: true,
          status: true,
          purpose: true,
          paymentMethod: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      });

      purchaseSummary = payments.map((p) => ({
        id: p.id,
        amountFormatted: formatMoney({
          amountMinor: p.amountMinor,
          currency: p.currency,
          context: "detailed",
        }),
        currency: p.currency,
        status: p.status,
        purpose: p.purpose,
        paymentMethod: p.paymentMethod,
        createdAt: p.createdAt,
      }));
    }

    // 7. Purpose-Built Minimized Support Context Response
    return NextResponse.json({
      ticketId: ticket.id,
      ticketSubject: ticket.subject,
      ticketStatus: ticket.status,
      studentId: student.id,
      capabilities: {
        open: true,
        identity: capIdentity.allowed,
        accountStatus: capStatus.allowed,
        region: capRegion.allowed,
        membership: capMembership.allowed,
        enrollments: capEnrollments.allowed,
        purchaseSummary: capPurchases.allowed,
      },
      student: {
        id: student.id,
        name: capIdentity.allowed ? student.name : null,
        email: capIdentity.allowed ? student.email : null,
        createdAt: capIdentity.allowed ? student.createdAt : null,
        status: capStatus.allowed ? student.status : null,
        pricingRegion: capRegion.allowed ? student.pricingRegion : null,
        membership: membershipSummary,
        enrollments: enrollmentsSummary,
        purchaseSummary,
      },
    });
  } catch (error: any) {
    console.error("[SUPPORT_STUDENT_CONTEXT_ERROR]", error);
    return NextResponse.json({ error: "Failed to retrieve student context" }, { status: 500 });
  }
}
