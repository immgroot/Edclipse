import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole } from "@/lib/types";
import { getEffectivePermissions } from "@/lib/permissions/service";

export const dynamic = "force-dynamic";

interface NavItem {
  id: string;
  title: string;
  category: string;
  href: string;
  requiredPermission?: string;
}

const ALL_ADMIN_NAV: NavItem[] = [
  { id: "nav-dash", title: "Dashboard Overview", category: "Navigation", href: "/admin" },
  { id: "nav-progress", title: "Student Progress & Analytics", category: "Navigation", href: "/admin/progress", requiredPermission: "users.view" },
  { id: "nav-support", title: "Support Desk & Inquiries", category: "Navigation", href: "/admin/support", requiredPermission: "support.view" },
  { id: "nav-users", title: "Users & Access Directory", category: "Navigation", href: "/admin/users", requiredPermission: "users.view" },
  { id: "nav-team", title: "Staff & Permissions (RBAC)", category: "Navigation", href: "/admin/platform-team", requiredPermission: "staff.view" },
  { id: "nav-audit", title: "Audit Log & Compliance", category: "Navigation", href: "/admin/audit", requiredPermission: "users.view" },
  { id: "nav-courses", title: "Course Curriculum Builder", category: "Navigation", href: "/admin/courses", requiredPermission: "courses.view" },
  { id: "nav-content", title: "Curriculum Content Library", category: "Navigation", href: "/admin/content", requiredPermission: "courses.view" },
  { id: "nav-tracks", title: "Specialized Learning Tracks", category: "Navigation", href: "/admin/tracks", requiredPermission: "courses.view" },
  { id: "nav-homepage", title: "Homepage Layout Editor", category: "Navigation", href: "/admin/homepage", requiredPermission: "courses.manage" },
  { id: "nav-faq", title: "Help Center & FAQ Editor", category: "Navigation", href: "/admin/faq", requiredPermission: "courses.manage" },
  { id: "nav-tiers", title: "Membership Tiers & Pricing", category: "Navigation", href: "/admin/membership-tiers", requiredPermission: "settings.manage" },
  { id: "nav-matrix", title: "Course Access Matrix", category: "Navigation", href: "/admin/access-matrix", requiredPermission: "settings.manage" },
  { id: "nav-payments", title: "Orders & Financial Payments", category: "Navigation", href: "/admin/payments", requiredPermission: "payments.view" },
  { id: "nav-offers", title: "Offers & Promotional Codes", category: "Navigation", href: "/admin/offers", requiredPermission: "payments.view" },
  { id: "nav-rewards", title: "Loyalty & Rewards Program", category: "Navigation", href: "/admin/rewards", requiredPermission: "payments.view" },
  { id: "nav-trial", title: "Trial Security & Verification Queue", category: "Navigation", href: "/admin/trial-reviews", requiredPermission: "users.view" },
  { id: "nav-features", title: "System Feature Toggles", category: "Navigation", href: "/admin/features", requiredPermission: "settings.manage" },
  { id: "nav-health", title: "Platform System Health Center", category: "Navigation", href: "/admin/health", requiredPermission: "settings.manage" },
  { id: "nav-settings", title: "Platform Settings & Config", category: "Navigation", href: "/admin/settings", requiredPermission: "settings.manage" },
];

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !session.userId || !isPlatformStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 403 });
    }

    const effective = await getEffectivePermissions(session.userId);
    const hasPerm = (p?: string) => {
      if (!p) return true;
      if (effective.isSuperAdmin) return true;
      return Boolean(effective.permissions[p]);
    };

    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const cleanQ = q.replace(/^#+/, "").trim();

    // 1. Navigation items (Permission-filtered)
    const permittedNav = ALL_ADMIN_NAV.filter((item) => hasPerm(item.requiredPermission));
    const matchedNav = q
      ? permittedNav.filter((item) =>
          item.title.toLowerCase().includes(q.toLowerCase()) ||
          item.href.toLowerCase().includes(q.toLowerCase())
        )
      : permittedNav.slice(0, 8);

    // 2. Tickets (if permitted)
    let tickets: any[] = [];
    if (hasPerm("support.view") && cleanQ) {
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
    if (hasPerm("users.view") && q && q.length >= 2) {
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
