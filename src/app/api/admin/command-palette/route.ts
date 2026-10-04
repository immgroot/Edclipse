import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole } from "@/lib/types";
import { getEffectivePermissions } from "@/lib/permissions/service";
import { ADMIN_NAV_REGISTRY, isNavItemAuthorized } from "@/lib/permissions/navigation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    const userId = session?.userId;
    if (!session || !userId || !isPlatformStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 403 });
    }

    const effective = await getEffectivePermissions(userId);
    const hasPerm = (p?: string) => {
      if (!p) return true;
      if (effective.isSuperAdmin) return true;
      return Boolean(effective.permissions[p]);
    };

    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const cleanQ = q.replace(/^#+/, "").trim();

    // 1. Navigation items (Unified with ADMIN_NAV_REGISTRY, omitting HIDDEN)
    const permittedNav = ADMIN_NAV_REGISTRY.filter((item) => isNavItemAuthorized(item, effective));
    const matchedNav = q
      ? permittedNav
          .filter((item) =>
            item.label.toLowerCase().includes(q.toLowerCase()) ||
            item.href.toLowerCase().includes(q.toLowerCase()) ||
            (item.description && item.description.toLowerCase().includes(q.toLowerCase()))
          )
          .map((item) => ({
            id: item.id,
            title: item.label,
            category: item.section,
            href: item.href,
          }))
      : permittedNav.slice(0, 8).map((item) => ({
          id: item.id,
          title: item.label,
          category: item.section,
          href: item.href,
        }));

    // 2. Tickets (if permitted)
    let tickets: any[] = [];
    if ((hasPerm("support.ticket.view") || hasPerm("support.view")) && cleanQ) {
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
        student: t.user.name || t.user.email,
        status: t.status,
        priority: t.priority,
        href: `/admin/support?id=${t.id}`,
      }));
    }

    // 3. Students (if permitted)
    let students: any[] = [];
    if ((hasPerm("users.view") || hasPerm("student.view")) && q && q.length >= 2) {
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
        subtitle: s.email,
        region: s.pricingRegion,
        status: s.status,
        href: `/admin/users/${s.id}`,
      }));
    }

    // 4. Courses (if permitted)
    let courses: any[] = [];
    if (hasPerm("courses.view") && q && q.length >= 2) {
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
