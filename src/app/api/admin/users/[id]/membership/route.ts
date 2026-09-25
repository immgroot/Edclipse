import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAdmin, createAuditLog, checkMembershipActive } from "@/lib/auth-server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user: admin, error } = await requireAdmin();
  if (error || !admin) {
    return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json();
  const { action, days = 30, customDate } = body;

  const targetUser = await prisma.user.findUnique({ where: { id } });
  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const now = new Date();
  const updateData: any = {};

  switch (action) {
    case "EXTEND": {
      const isCurrentUnlimited = targetUser.membershipType === "UNLIMITED";
      const currentExpiry = (!isCurrentUnlimited && targetUser.membershipExpiresAt)
        ? new Date(targetUser.membershipExpiresAt)
        : now;
      const baseTime = currentExpiry > now ? currentExpiry.getTime() : now.getTime();
      const addDays = Number(days) || 30;
      updateData.membershipType = "NORMAL";
      updateData.membershipExpiresAt = new Date(baseTime + addDays * 24 * 60 * 60 * 1000);
      if (!targetUser.membershipStartedAt) updateData.membershipStartedAt = now;
      break;
    }

    case "SET_DATE": {
      if (!customDate) {
        return NextResponse.json({ error: "customDate is required" }, { status: 400 });
      }
      const parsedDate = new Date(customDate);
      if (isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: "Invalid date format for customDate" }, { status: 400 });
      }
      // If YYYY-MM-DD was provided, set to end-of-day
      if (typeof customDate === "string" && customDate.length === 10) {
        parsedDate.setHours(23, 59, 59, 999);
      }
      updateData.membershipType = "NORMAL";
      updateData.membershipExpiresAt = parsedDate;
      if (!targetUser.membershipStartedAt) updateData.membershipStartedAt = now;
      break;
    }

    case "RENEW": {
      updateData.membershipType = "NORMAL";
      updateData.membershipStartedAt = now;
      updateData.membershipExpiresAt = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
      break;
    }

    case "MAKE_UNLIMITED": {
      updateData.membershipType = "UNLIMITED";
      updateData.membershipExpiresAt = null;
      if (!targetUser.membershipStartedAt) updateData.membershipStartedAt = now;
      break;
    }

    case "REMOVE_UNLIMITED": {
      updateData.membershipType = "NORMAL";
      updateData.membershipStartedAt = now;
      updateData.membershipExpiresAt = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000);
      break;
    }

    case "EXPIRE":
    case "EXPIRE_NOW": {
      updateData.membershipType = "NORMAL";
      updateData.membershipExpiresAt = new Date(now.getTime() - 60 * 1000); // 1 minute in past
      break;
    }

    default:
      return NextResponse.json({ error: "Invalid membership action." }, { status: 400 });
  }

  const updatedUser = await prisma.user.update({
    where: { id },
    data: updateData,
  });

  const membership = checkMembershipActive(updatedUser);

  await createAuditLog({
    action: `MEMBERSHIP_${action}`,
    userId: id,
    adminId: admin.id,
    metadata: {
      action,
      days,
      customDate,
      membershipType: updatedUser.membershipType,
      newExpiry: updatedUser.membershipExpiresAt,
    },
  });

  return NextResponse.json({
    success: true,
    user: {
      ...updatedUser,
      membership,
      membershipDetails: membership,
    },
    membership,
  });
}
