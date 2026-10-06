import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffAnyCapability40, maskEmail } from "@/lib/permissions/service-4-0";
import { evaluateAllEffectiveCapabilities40 } from "@/lib/permissions/effective-4-0";
import { ADMIN_NAV_REGISTRY, evaluateNavItem40 } from "@/lib/permissions/navigation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    // 1. Authoritative 4.0 Capability Guard
    const guard = await requireStaffAnyCapability40([
      "console.dashboard.enter",
      "support.desk.enter",
      "users.directory.enter",
      "content.courses.enter",
      "commerce.payments.enter",
      "staff.console.enter",
      "security.audit.enter",
      "system.health.enter",
    ]);

    if (!guard.authorized || !guard.context) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const ep40 = evaluateAllEffectiveCapabilities40(guard.context);

    const canViewTickets = Boolean(ep40.capabilities["support.ticket.view"]);
    const canViewStudents = Boolean(ep40.capabilities["users.directory.view"]);
    const canViewCourses = Boolean(ep40.capabilities["content.courses.view"]);
    const canViewPii = Boolean(ep40.capabilities["users.directory.data.pii"]);

    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const cleanQ = q.replace(/^#+/, "").trim();

    // 2. Navigation Commands (Unified with ADMIN_NAV_REGISTRY, omitting HIDDEN, marking LOCKED)
    const evaluatedNav = ADMIN_NAV_REGISTRY.map((item) => {
      const evaluated = evaluateNavItem40(item, ep40);
      return {
        item,
        status: evaluated.status,
        lockReason: evaluated.lockReason,
      };
    }).filter((res) => res.status !== "HIDDEN");

    const matchedNav = (q
      ? evaluatedNav.filter((res) =>
          res.item.label.toLowerCase().includes(q.toLowerCase()) ||
          res.item.href.toLowerCase().includes(q.toLowerCase()) ||
          (res.item.description && res.item.description.toLowerCase().includes(q.toLowerCase()))
        )
      : evaluatedNav.slice(0, 10)
    ).map((res) => ({
      id: res.item.id,
      title: res.item.label,
      category: res.item.section,
      href: res.item.href,
      isLocked: res.status === "LOCKED",
      lockReason: res.lockReason,
      capability: res.item.requiredCapability,
    }));

    // 3. Tickets (if permitted)
    let tickets: any[] = [];
    if (canViewTickets && cleanQ) {
      const dbTickets = await prisma.supportConversation.findMany({
        where: {
          OR: [
            { id: { contains: cleanQ, mode: "insensitive" } },
            { subject: { contains: cleanQ, mode: "insensitive" } },
            { user: { name: { contains: cleanQ, mode: "insensitive" } } },
            { user: { email: { contains: cleanQ, mode: "insensitive" } } },
          ],
        },
        take: 5,
        orderBy: { updatedAt: "desc" },
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
      });

      tickets = dbTickets.map((t) => ({
        id: t.id,
        ref: `#${t.id.slice(-6).toUpperCase()}`,
        title: t.subject,
        student: t.user.name || (canViewPii ? t.user.email : maskEmail(t.user.email)),
        status: t.status,
        priority: t.priority,
        href: `/admin/support?id=${t.id}`,
        isLocked: false,
      }));
    }

    // 4. Students (if permitted)
    let students: any[] = [];
    if (canViewStudents && q && q.length >= 2) {
      const dbStudents = await prisma.user.findMany({
        where: {
          role: "STUDENT",
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 5,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          email: true,
          pricingRegion: true,
          status: true,
        },
      });

      students = dbStudents.map((s) => ({
        id: s.id,
        title: s.name || "Student",
        subtitle: canViewPii ? s.email : maskEmail(s.email),
        region: s.pricingRegion,
        status: s.status,
        href: `/admin/users/${s.id}`,
        isLocked: false,
      }));
    }

    // 5. Courses (if permitted)
    let courses: any[] = [];
    if (canViewCourses && q && q.length >= 2) {
      const dbCourses = await prisma.course.findMany({
        where: {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { slug: { contains: q, mode: "insensitive" } },
          ],
        },
        take: 5,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
        },
      });

      courses = dbCourses.map((c) => ({
        id: c.id,
        title: c.title,
        subtitle: c.status,
        href: `/admin/courses`,
        isLocked: false,
      }));
    }

    return NextResponse.json({
      navigation: matchedNav,
      tickets,
      students,
      courses,
    });
  } catch (error: any) {
    console.error("[COMMAND_PALETTE_API_ERROR]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
