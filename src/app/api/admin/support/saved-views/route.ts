import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffAnyCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.desk.queue.view", "support.desk.queue.filter", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

    // Fetch user's team IDs
    const userTeamMemberships = await prisma.staffTeamMembership.findMany({
      where: { userId: user.id },
      select: { teamId: true },
    });
    const userTeamIds = userTeamMemberships.map((m) => m.teamId);

    const views = await prisma.savedSupportView.findMany({
      where: {
        OR: [
          { userId: user.id },
          { scope: "TEAM", teamId: { in: userTeamIds } },
        ],
      },
      include: {
        team: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      success: true,
      views: views.map((v) => ({
        id: v.id,
        name: v.name,
        filters: JSON.parse(v.filtersJson),
        isDefault: v.isDefault,
        scope: v.scope,
        teamId: v.teamId,
        teamName: v.team?.name || null,
        isOwner: v.userId === user.id,
        createdAt: v.createdAt,
      })),
    });
  } catch (err: any) {
    console.error("[Get Saved Views Error]:", err);
    return NextResponse.json({ error: "Failed to load saved views" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.desk.queue.filter", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

    const body = await req.json().catch(() => ({}));
    const { name, filters, isDefault, scope = "PERSONAL", teamId } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "View name is required" }, { status: 400 });
    }

    if (!filters || typeof filters !== "object") {
      return NextResponse.json({ error: "filters object is required" }, { status: 400 });
    }

    if (scope === "TEAM") {
      if (!teamId) {
        return NextResponse.json({ error: "teamId is required for team-shared saved views" }, { status: 400 });
      }

      // Verify membership
      const membership = await prisma.staffTeamMembership.findUnique({
        where: {
          userId_teamId: {
            userId: user.id,
            teamId,
          },
        },
      });

      if (!membership && user.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "You can only share views with teams you belong to." }, { status: 403 });
      }
    }

    const newView = await prisma.savedSupportView.create({
      data: {
        userId: user.id,
        name: name.trim(),
        filtersJson: JSON.stringify(filters),
        isDefault: Boolean(isDefault),
        scope: scope === "TEAM" ? "TEAM" : "PERSONAL",
        teamId: scope === "TEAM" ? teamId : null,
      },
      include: {
        team: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({
      success: true,
      view: {
        id: newView.id,
        name: newView.name,
        filters,
        isDefault: newView.isDefault,
        scope: newView.scope,
        teamId: newView.teamId,
        teamName: newView.team?.name || null,
        isOwner: true,
        createdAt: newView.createdAt,
      },
    });
  } catch (err: any) {
    console.error("[Create Saved View Error]:", err);
    return NextResponse.json({ error: "Failed to create saved view" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireStaffAnyCapability40(["support.desk.queue.filter", "support.ticket.view"]);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const user = auth.user;

    const { searchParams } = new URL(req.url);
    const viewId = searchParams.get("viewId");

    if (!viewId) {
      return NextResponse.json({ error: "viewId is required" }, { status: 400 });
    }

    const view = await prisma.savedSupportView.findUnique({
      where: { id: viewId },
    });

    if (!view) {
      return NextResponse.json({ error: "View not found" }, { status: 404 });
    }

    if (view.userId !== user.id && user.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "You can only delete views you created." }, { status: 403 });
    }

    await prisma.savedSupportView.delete({
      where: { id: viewId },
    });

    return NextResponse.json({
      success: true,
      message: "Saved view deleted successfully.",
    });
  } catch (err: any) {
    console.error("[Delete Saved View Error]:", err);
    return NextResponse.json({ error: "Failed to delete saved view" }, { status: 500 });
  }
}
