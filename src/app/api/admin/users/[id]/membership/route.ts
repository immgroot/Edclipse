import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog, getUserSubscriptionAndAllowance } from "@/lib/auth-server";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const body = await req.json().catch(() => ({}));
  const { action, days = 30, customDate, tierId } = body;

  const ACTION_CAPABILITY_MAP: Record<string, string> = {
    ASSIGN: "users.detail.membership.assign",
    ASSIGN_TIER: "users.detail.membership.assign",
    EXTEND: "users.detail.membership.extend",
    RENEW: "users.detail.membership.extend",
    SET_DATE: "users.detail.membership.set_expiry",
    SET_EXPIRY: "users.detail.membership.set_expiry",
    TOGGLE_UNLIMITED: "users.detail.membership.grant_lifetime",
    MAKE_UNLIMITED: "users.detail.membership.grant_lifetime",
    GRANT_LIFETIME: "users.detail.membership.grant_lifetime",
    EXPIRE: "users.detail.membership.expire_now",
    EXPIRE_NOW: "users.detail.membership.expire_now",
    REMOVE_UNLIMITED: "users.detail.membership.revoke",
    REVOKE_LIFETIME: "users.detail.membership.revoke",
    REVOKE: "users.detail.membership.revoke",
  };

  const requiredCap = ACTION_CAPABILITY_MAP[action];
  if (!requiredCap) {
    return NextResponse.json({ error: `Invalid or unrecognized membership action: '${action}'` }, { status: 400 });
  }

  const auth = await requireStaffCapability40(requiredCap);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  const targetUser = await prisma.user.findUnique({
    where: { id },
    include: {
      subscriptionPeriods: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const now = new Date();
  const activeSub = targetUser.subscriptionPeriods[0] || null;

  try {
    await prisma.$transaction(async (tx) => {
      switch (action) {
        case "ASSIGN":
        case "ASSIGN_TIER": {
          if (!tierId) {
            throw new Error("Tier ID is required for ASSIGN action.");
          }
          const tier = await tx.membershipTier.findUnique({ where: { id: tierId } });
          if (!tier) {
            throw new Error("Selected membership tier does not exist.");
          }

          const expiryDate = tier.isUnlimited
            ? null
            : new Date(now.getTime() + tier.durationDays * 24 * 60 * 60 * 1000);

          // 1. Update user
          await tx.user.update({
            where: { id },
            data: {
              membershipType: tier.isUnlimited ? "UNLIMITED" : "NORMAL",
              isUnlimitedFreeCourses: tier.isUnlimited,
              membershipExpiresAt: expiryDate,
              membershipStartedAt: now,
              freeCourseAllowance: tier.isUnlimited ? 999 : tier.courseAllowance,
            },
          });

          // 2. Mark existing active subscription periods superseded
          await tx.subscriptionPeriod.updateMany({
            where: { userId: id, status: "ACTIVE" },
            data: { status: "SUPERSEDED" },
          });

          // 3. Create fresh active subscription period record
          await tx.subscriptionPeriod.create({
            data: {
              userId: id,
              tierId: tier.id,
              status: "ACTIVE",
              startedAt: now,
              expiresAt: tier.isUnlimited ? new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000) : expiryDate!,
              offerNameSnapshot: tier.name,
              tierNameSnapshot: tier.name,
              durationDaysSnapshot: tier.durationDays,
              baseAllowanceSnapshot: tier.courseAllowance,
              totalAllowanceSnapshot: tier.isUnlimited ? 999 : tier.courseAllowance,
              source: "ADMIN_OVERRIDE",
              notes: `Tier ${tier.name} assigned by admin ${auth.user.email}`,
            },
          });
          break;
        }

        case "EXTEND": {
          const isCurrentUnlimited = targetUser.membershipType === "UNLIMITED" || targetUser.isUnlimitedFreeCourses;
          if (isCurrentUnlimited) {
            // Already unlimited, cannot extend days
            break;
          }

          const currentExpiry = targetUser.membershipExpiresAt
            ? new Date(targetUser.membershipExpiresAt)
            : now;
          const baseTime = currentExpiry > now ? currentExpiry.getTime() : now.getTime();
          const addDays = Number(days) || 30;
          const newExpiry = new Date(baseTime + addDays * 24 * 60 * 60 * 1000);

          await tx.user.update({
            where: { id },
            data: {
              membershipType: "NORMAL",
              membershipExpiresAt: newExpiry,
              membershipStartedAt: targetUser.membershipStartedAt || now,
            },
          });

          if (activeSub) {
            await tx.subscriptionPeriod.update({
              where: { id: activeSub.id },
              data: {
                expiresAt: newExpiry,
                durationDaysSnapshot: activeSub.durationDaysSnapshot + addDays,
              },
            });
          } else {
            await tx.subscriptionPeriod.create({
              data: {
                userId: id,
                status: "ACTIVE",
                startedAt: now,
                expiresAt: newExpiry,
                offerNameSnapshot: "Standard Membership",
                durationDaysSnapshot: addDays,
                baseAllowanceSnapshot: targetUser.freeCourseAllowance || 3,
                totalAllowanceSnapshot: targetUser.freeCourseAllowance || 3,
                source: "ADMIN_OVERRIDE",
                notes: `Extended by ${addDays} days by admin ${auth.user.email}`,
              },
            });
          }
          break;
        }

        case "SET_DATE":
        case "SET_EXPIRY": {
          if (!customDate) {
            throw new Error("customDate is required for setting expiration.");
          }
          const parsedDate = new Date(customDate);
          if (isNaN(parsedDate.getTime())) {
            throw new Error("Invalid date format for customDate.");
          }
          if (typeof customDate === "string" && customDate.length === 10) {
            parsedDate.setHours(23, 59, 59, 999);
          }

          await tx.user.update({
            where: { id },
            data: {
              membershipType: "NORMAL",
              membershipExpiresAt: parsedDate,
              membershipStartedAt: targetUser.membershipStartedAt || now,
            },
          });

          if (activeSub) {
            await tx.subscriptionPeriod.update({
              where: { id: activeSub.id },
              data: { expiresAt: parsedDate },
            });
          } else {
            const diffDays = Math.max(1, Math.ceil((parsedDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
            await tx.subscriptionPeriod.create({
              data: {
                userId: id,
                status: "ACTIVE",
                startedAt: now,
                expiresAt: parsedDate,
                offerNameSnapshot: "Standard Membership",
                durationDaysSnapshot: diffDays,
                baseAllowanceSnapshot: targetUser.freeCourseAllowance || 3,
                totalAllowanceSnapshot: targetUser.freeCourseAllowance || 3,
                source: "ADMIN_OVERRIDE",
                notes: `Expiry set to ${parsedDate.toISOString()} by admin ${auth.user.email}`,
              },
            });
          }
          break;
        }

        case "TOGGLE_UNLIMITED": {
          const isCurrentlyUnlimited = targetUser.membershipType === "UNLIMITED" || Boolean(targetUser.isUnlimitedFreeCourses);
          if (isCurrentlyUnlimited) {
            // Revoke unlimited -> expire now
            await tx.user.update({
              where: { id },
              data: {
                membershipType: "NORMAL",
                isUnlimitedFreeCourses: false,
                membershipExpiresAt: new Date(now.getTime() - 60 * 1000),
              },
            });
            await tx.subscriptionPeriod.updateMany({
              where: { userId: id, status: "ACTIVE" },
              data: { status: "EXPIRED", expiresAt: now },
            });
          } else {
            // Grant unlimited
            await tx.user.update({
              where: { id },
              data: {
                membershipType: "UNLIMITED",
                isUnlimitedFreeCourses: true,
                membershipExpiresAt: null,
                membershipStartedAt: targetUser.membershipStartedAt || now,
              },
            });
            await tx.subscriptionPeriod.updateMany({
              where: { userId: id, status: "ACTIVE" },
              data: { status: "SUPERSEDED" },
            });
            await tx.subscriptionPeriod.create({
              data: {
                userId: id,
                status: "ACTIVE",
                startedAt: now,
                expiresAt: new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000),
                offerNameSnapshot: "Lifetime Unlimited Access",
                durationDaysSnapshot: 36500,
                baseAllowanceSnapshot: 999,
                totalAllowanceSnapshot: 999,
                source: "ADMIN_OVERRIDE",
                notes: `Lifetime Unlimited granted by admin ${auth.user.email}`,
              },
            });
          }
          break;
        }

        case "MAKE_UNLIMITED":
        case "GRANT_LIFETIME": {
          await tx.user.update({
            where: { id },
            data: {
              membershipType: "UNLIMITED",
              isUnlimitedFreeCourses: true,
              membershipExpiresAt: null,
              membershipStartedAt: targetUser.membershipStartedAt || now,
            },
          });
          await tx.subscriptionPeriod.updateMany({
            where: { userId: id, status: "ACTIVE" },
            data: { status: "SUPERSEDED" },
          });
          await tx.subscriptionPeriod.create({
            data: {
              userId: id,
              status: "ACTIVE",
              startedAt: now,
              expiresAt: new Date(now.getTime() + 100 * 365 * 24 * 60 * 60 * 1000),
              offerNameSnapshot: "Lifetime Unlimited Access",
              durationDaysSnapshot: 36500,
              baseAllowanceSnapshot: 999,
              totalAllowanceSnapshot: 999,
              source: "ADMIN_OVERRIDE",
              notes: `Lifetime Unlimited granted by admin ${auth.user.email}`,
            },
          });
          break;
        }

        case "REMOVE_UNLIMITED":
        case "REVOKE_LIFETIME":
        case "REVOKE":
        case "EXPIRE":
        case "EXPIRE_NOW": {
          await tx.user.update({
            where: { id },
            data: {
              membershipType: "NORMAL",
              isUnlimitedFreeCourses: false,
              membershipExpiresAt: new Date(now.getTime() - 60 * 1000),
            },
          });
          await tx.subscriptionPeriod.updateMany({
            where: { userId: id, status: "ACTIVE" },
            data: { status: "EXPIRED", expiresAt: now },
          });
          break;
        }

        case "RENEW": {
          const renewDays = Number(days) || 30;
          const renewExpiry = new Date(now.getTime() + renewDays * 24 * 60 * 60 * 1000);
          await tx.user.update({
            where: { id },
            data: {
              membershipType: "NORMAL",
              membershipStartedAt: now,
              membershipExpiresAt: renewExpiry,
            },
          });
          await tx.subscriptionPeriod.updateMany({
            where: { userId: id, status: "ACTIVE" },
            data: { status: "SUPERSEDED" },
          });
          await tx.subscriptionPeriod.create({
            data: {
              userId: id,
              status: "ACTIVE",
              startedAt: now,
              expiresAt: renewExpiry,
              offerNameSnapshot: "Renewed Membership",
              durationDaysSnapshot: renewDays,
              baseAllowanceSnapshot: targetUser.freeCourseAllowance || 3,
              totalAllowanceSnapshot: targetUser.freeCourseAllowance || 3,
              source: "ADMIN_OVERRIDE",
              notes: `Renewed for ${renewDays} days by admin ${auth.user.email}`,
            },
          });
          break;
        }

        default:
          throw new Error(`Invalid membership action: '${action}'`);
      }
    });

    const subData = await getUserSubscriptionAndAllowance(id);

    await createAuditLog({
      action: `MEMBERSHIP_${action}`,
      userId: id,
      adminId: auth.user.id,
      metadata: {
        action,
        days,
        customDate,
        tierId,
        resolvedMembership: subData?.membership,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Membership successfully updated via action: ${action}.`,
      subData,
      membership: subData?.membership,
      user: subData?.user,
    });
  } catch (err: any) {
    console.error("Admin membership action error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update membership." },
      { status: 400 }
    );
  }
}
