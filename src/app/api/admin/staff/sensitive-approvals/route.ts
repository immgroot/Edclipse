import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hasPlatformPermission } from "@/lib/permissions/service";
import { requireStaffCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { requireAuthenticatedUser } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/staff/sensitive-approvals
 * Lists sensitive action approval requests with requester and approver metadata.
 */
export async function GET(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status"); // PENDING | APPROVED | DENIED | EXECUTED
    const mineOnly = searchParams.get("mine") === "true";

    const canReviewAll = await hasStaffCapability40(user.id, "staff.security.sensitive_approvals.review");
    const where: any = {};
    if (status) where.status = status;
    if (mineOnly || !canReviewAll) where.requesterId = user.id;

    const approvals = await prisma.sensitiveActionApproval.findMany({
      where,
      include: {
        requester: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            staffBranch: { select: { code: true, name: true } },
          },
        },
        approver: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({
      success: true,
      approvals: approvals.map((a) => {
        let parsedPayload = {};
        try {
          parsedPayload = JSON.parse(a.payloadJson);
        } catch {
          parsedPayload = {};
        }

        return {
          id: a.id,
          actionType: a.actionType,
          payload: parsedPayload,
          reason: a.reason,
          status: a.status,
          requesterId: a.requesterId,
          requesterName: a.requester.name || a.requester.email,
          requesterEmail: a.requester.email,
          requesterBranch: a.requester.staffBranch?.code || "PLATFORM",
          approverId: a.approverId,
          approverName: a.approver ? a.approver.name || a.approver.email : null,
          decisionReason: a.decisionReason,
          executedAt: a.executedAt,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt,
        };
      }),
    });
  } catch (err: any) {
    console.error("[Get Sensitive Approvals Error]:", err);
    return NextResponse.json({ error: "Failed to load sensitive approvals" }, { status: 500 });
  }
}

/**
 * POST /api/admin/staff/sensitive-approvals
 * Submits a sensitive action for four-eyes supervisory approval.
 */
export async function POST(req: Request) {
  try {
    const { user, error } = await requireAuthenticatedUser();
    if (!user || error) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { actionType, payload, reason } = body;

    const validActions = [
      "WALLET_ADJUSTMENT",
      "PAYMENT_REFUND",
      "HIGH_RISK_GRANT",
      "ROLE_ELEVATION",
      "FEATURE_CONTROL",
    ];

    if (!actionType || !validActions.includes(actionType) || !reason || !payload || typeof payload !== "object") {
      return NextResponse.json(
        { error: "actionType, valid payload object, and justification reason are required." },
        { status: 400 }
      );
    }

    // Sanitize payload: never allow passwords or tokens
    const sanitizedPayload = { ...payload };
    delete (sanitizedPayload as any).password;
    delete (sanitizedPayload as any).token;
    delete (sanitizedPayload as any).secret;

    // Check baseline domain authority
    if (actionType === "WALLET_ADJUSTMENT") {
      const hasCap = await hasStaffCapability40(user.id, "users.detail.wallet.adjust_balance");
      if (!hasCap && user.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "You lack the base wallet adjust authority to request this action." }, { status: 403 });
      }
    } else if (actionType === "PAYMENT_REFUND") {
      const hasCap = await hasStaffCapability40(user.id, "users.detail.financial.refund_trigger");
      if (!hasCap && user.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "You lack the base payment refund authority to request this action." }, { status: 403 });
      }
    } else if (actionType === "HIGH_RISK_GRANT") {
      const hasCap = await hasStaffCapability40(user.id, "staff.designer.overrides.edit");
      if (!hasCap && user.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "You lack the base staff permission edit authority to request this action." }, { status: 403 });
      }
    } else if (actionType === "ROLE_ELEVATION") {
      const hasCap = await hasStaffCapability40(user.id, "staff.roles.change_role");
      if (!hasCap && user.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "You lack the base staff role manage authority to request this action." }, { status: 403 });
      }
      if (sanitizedPayload.newBranchCode) {
        const hasBranchCap = await hasStaffCapability40(user.id, "staff.branch.manage");
        if (!hasBranchCap && user.role !== "SUPER_ADMIN") {
          return NextResponse.json({
            error: "You lack the branch transfer authority required to include a branch change in this elevation request.",
          }, { status: 403 });
        }
      }
    } else if (actionType === "FEATURE_CONTROL") {
      const hasCap = await hasStaffCapability40(user.id, "system.features.toggle");
      if (!hasCap && user.role !== "SUPER_ADMIN") {
        return NextResponse.json({ error: "You lack the base feature edit authority to request this action." }, { status: 403 });
      }
    }

    const approval = await prisma.sensitiveActionApproval.create({
      data: {
        actionType,
        payloadJson: JSON.stringify(sanitizedPayload),
        reason: String(reason).trim(),
        requesterId: user.id,
        status: "PENDING",
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "SENSITIVE_ACTION_REQUESTED",
        userId: user.id,
        metadata: JSON.stringify({
          approvalId: approval.id,
          actionType,
          reason: String(reason).trim(),
        }),
      },
    });

    // Notify deciders
    try {
      const deciders = await prisma.user.findMany({
        where: {
          staffStatus: "ACTIVE",
          OR: [
            { role: "SUPER_ADMIN" },
            { role: "PLATFORM_ADMIN" },
            { role: "BILLING_ADMIN" },
            { staffOverrides: { some: { permission: "approvals.decide", effect: "ALLOW" } } },
          ],
        },
        select: { id: true },
      });

      for (const d of deciders) {
        if (d.id !== user.id) {
          await prisma.notification.create({
            data: {
              userId: d.id,
              title: "Sensitive Action Approval Required",
              message: `${user.name || user.email} requested 4-eyes approval for ${actionType}: "${reason.slice(0, 60)}"`,
              link: "/admin/platform-team?tab=approvals",
              type: "SYSTEM",
            },
          });
        }
      }
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify approvers:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: "Sensitive action submitted for four-eyes supervisory approval.",
      approval,
    });
  } catch (err: any) {
    console.error("[Submit Sensitive Approval Error]:", err);
    return NextResponse.json({ error: "Failed to submit sensitive approval" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/staff/sensitive-approvals
 * Decides and transactionally executes an approved sensitive action exactly once.
 */
export async function PATCH(req: Request) {
  try {
    const auth = await requireStaffCapability40("staff.security.sensitive_approvals.review");
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = await req.json().catch(() => ({}));
    const { approvalId, action, decisionReason } = body; // action: "APPROVE" | "REJECT"

    if (!approvalId || !action || !["APPROVE", "REJECT"].includes(action)) {
      return NextResponse.json(
        { error: "approvalId and valid action (APPROVE/REJECT) are required." },
        { status: 400 }
      );
    }

    const approval = await prisma.sensitiveActionApproval.findUnique({
      where: { id: approvalId },
      include: { requester: true },
    });

    if (!approval) {
      return NextResponse.json({ error: "Approval request not found." }, { status: 404 });
    }

    if (approval.status !== "PENDING") {
      return NextResponse.json(
        { error: `Request has already been processed with status: ${approval.status}.` },
        { status: 400 }
      );
    }

    // FOUR-EYES SECURITY PRINCIPLE: Requester cannot approve their own action
    if (approval.requesterId === auth.user.id) {
      return NextResponse.json(
        { error: "Security Violation: You cannot approve your own sensitive action (Four-Eyes Principle)." },
        { status: 403 }
      );
    }

    // Domain authority checks for approver
    if (approval.actionType === "ROLE_ELEVATION" || approval.actionType === "FEATURE_CONTROL") {
      if (auth.user.role !== "SUPER_ADMIN" && auth.user.role !== "PLATFORM_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin or Platform Admin can decide this sensitive action." }, { status: 403 });
      }
    } else if (approval.actionType === "WALLET_ADJUSTMENT" || approval.actionType === "PAYMENT_REFUND") {
      if (auth.user.role !== "SUPER_ADMIN" && auth.user.role !== "BILLING_ADMIN") {
        return NextResponse.json({ error: "Only Super Admin or Billing Admin can decide this financial sensitive action." }, { status: 403 });
      }
    }

    const now = new Date();

    if (action === "REJECT") {
      const updated = await prisma.sensitiveActionApproval.update({
        where: { id: approvalId },
        data: {
          status: "DENIED",
          approverId: auth.user.id,
          decisionReason: decisionReason ? String(decisionReason).trim() : "Rejected by supervisor.",
        },
      });

      await prisma.auditLog.create({
        data: {
          action: "SENSITIVE_ACTION_DENIED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            approvalId,
            actionType: approval.actionType,
            requesterId: approval.requesterId,
            reason: decisionReason || "Rejected by supervisor.",
          }),
        },
      });

      try {
        await prisma.notification.create({
          data: {
            userId: approval.requesterId,
            title: "Sensitive Action Denied",
            message: `Your request for ${approval.actionType} was denied: "${decisionReason || 'By supervisor.'}"`,
            link: "/admin/platform-team?tab=approvals",
            type: "SYSTEM",
          },
        });
      } catch (notifErr) {
        console.error("[Notification Error] Failed to notify requester:", notifErr);
      }

      return NextResponse.json({
        success: true,
        message: "Sensitive action request rejected.",
        approval: updated,
      });
    }

    // Action: APPROVE & ATOMIC EXECUTION EXACTLY ONCE
    const parsedPayload = JSON.parse(approval.payloadJson);

    const executedResult = await prisma.$transaction(async (tx) => {
      // Re-fetch inside transaction for row lock and double-execution protection
      const lockedApproval = await tx.sensitiveActionApproval.findUnique({
        where: { id: approvalId },
      });

      if (!lockedApproval || lockedApproval.status !== "PENDING") {
        throw new Error("Action has already been approved or processed concurrently.");
      }

      // 1. Execute specific domain action safely
      if (lockedApproval.actionType === "WALLET_ADJUSTMENT") {
        const { targetUserId, amountMinor, currency, note } = parsedPayload;
        if (!targetUserId || amountMinor === undefined) {
          throw new Error("Invalid wallet adjustment payload.");
        }

        const target = await tx.user.findUnique({ where: { id: targetUserId } });
        if (!target) throw new Error("Target user not found for wallet adjustment.");

        const numAmount = Number(amountMinor);
        const newBalance = target.walletBalanceMinor + numAmount;
        if (newBalance < 0) throw new Error("Insufficient target wallet balance for negative adjustment.");

        await tx.user.update({
          where: { id: targetUserId },
          data: { walletBalanceMinor: newBalance },
        });

        await tx.walletTransaction.create({
          data: {
            userId: targetUserId,
            amountMinor: numAmount,
            type: numAmount >= 0 ? "CREDIT" : "DEBIT",
            description: `4-Eyes Approved Adjustment: ${note || lockedApproval.reason}`,
          },
        });
      } else if (lockedApproval.actionType === "PAYMENT_REFUND") {
        const { paymentId, refundAmountMinor, reason } = parsedPayload;
        if (!paymentId) throw new Error("Payment ID required for refund.");

        const payment = await tx.payment.findUnique({ where: { id: paymentId } });
        if (!payment) throw new Error("Target payment record not found.");

        await tx.payment.update({
          where: { id: paymentId },
          data: {
            status: "REFUNDED",
            notes: `Refunded via 4-Eyes Approval #${approvalId}: ${reason || lockedApproval.reason}`,
          },
        });
      } else if (lockedApproval.actionType === "HIGH_RISK_GRANT") {
        const { targetUserId, permission, durationHours, reason: grantReason } = parsedPayload;
        if (!targetUserId || !permission) throw new Error("targetUserId and permission required for HIGH_RISK_GRANT.");

        const targetUser = await tx.user.findUnique({
          where: { id: targetUserId },
          include: { staffBranch: true },
        });
        if (!targetUser) throw new Error("Target user not found for HIGH_RISK_GRANT.");

        const numHours = Math.min(Math.max(Number(durationHours) || 8, 1), 72);
        const expiresAt = new Date(now.getTime() + numHours * 60 * 60 * 1000);

        await tx.temporaryPermissionGrant.create({
          data: {
            userId: targetUserId,
            permission,
            status: "ACTIVE",
            expiresAt,
            reason: `4-Eyes Approved: ${grantReason || lockedApproval.reason}`,
            grantorId: auth.user.id,
          },
        });
      } else if (lockedApproval.actionType === "ROLE_ELEVATION") {
        const { targetUserId, newRoleCode, newBranchCode } = parsedPayload;
        if (!targetUserId || !newRoleCode) throw new Error("targetUserId and newRoleCode required for ROLE_ELEVATION.");

        const roleRecord = await tx.staffRole.findUnique({ where: { code: newRoleCode } });
        if (!roleRecord) throw new Error(`Staff role '${newRoleCode}' not found.`);

        const targetUser = await tx.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, staffBranchId: true },
        });
        if (!targetUser) throw new Error("Target staff user not found for ROLE_ELEVATION.");

        // If newBranchCode is specified, approver must also have branch transfer authority
        if (newBranchCode) {
          const approverHasBranchCap = await hasStaffCapability40(auth.user.id, "staff.branch.manage");
          if (!approverHasBranchCap && auth.user.role !== "SUPER_ADMIN") {
            throw new Error("Approver lacks the branch transfer authority required to approve a branch boundary change.");
          }
        }

        // Default behavior in 4.0: preserve target user's current staffBranchId
        let branchId = targetUser.staffBranchId;
        if (newBranchCode) {
          let resolvedBranchCode = newBranchCode;
          // Deterministic compatibility for pre-4.0 pending elevation payloads
          if (resolvedBranchCode === "PLATFORM") resolvedBranchCode = "ACADEMIC_CURRICULUM";
          else if (resolvedBranchCode === "BILLING") resolvedBranchCode = "BILLING_OPERATIONS";
          else if (resolvedBranchCode === "SUPPORT") resolvedBranchCode = "COMMUNITY_SUPPORT";

          const branchRecord = await tx.staffBranch.findUnique({ where: { code: resolvedBranchCode } });
          if (!branchRecord) throw new Error(`Target branch '${newBranchCode}' not found.`);
          branchId = branchRecord.id;
        }

        if (!branchId) {
          throw new Error("Target staff member has no assigned branch and no newBranchCode was specified in the approved payload. Cannot elevate role without an explicit branch security boundary.");
        }

        await tx.user.update({
          where: { id: targetUserId },
          data: {
            role: newRoleCode,
            staffRoleId: roleRecord.id,
            staffBranchId: branchId,
            sessionVersion: { increment: 1 },
          },
        });

        await tx.userSession.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: now, revokeReason: "ROLE_ELEVATION_4_EYES" },
        });
      } else if (lockedApproval.actionType === "FEATURE_CONTROL") {
        const { featureKey, enabled, isKillSwitch, killReason } = parsedPayload;
        if (!featureKey) throw new Error("featureKey required for FEATURE_CONTROL.");

        await tx.featureDefinition.upsert({
          where: { key: featureKey },
          update: {
            enabled: Boolean(enabled),
            isKillSwitch: Boolean(isKillSwitch),
            killReason: killReason ? String(killReason) : null,
            updatedByAdminId: auth.user.id,
          },
          create: {
            key: featureKey,
            name: featureKey,
            description: "Managed via 4-Eyes Supervisory Control",
            enabled: Boolean(enabled),
            isKillSwitch: Boolean(isKillSwitch),
            killReason: killReason ? String(killReason) : null,
            updatedByAdminId: auth.user.id,
          },
        });
      }

      // 2. Mark approval as EXECUTED exactly once
      const updatedApproval = await tx.sensitiveActionApproval.update({
        where: { id: approvalId },
        data: {
          status: "EXECUTED",
          approverId: auth.user.id,
          decisionReason: decisionReason ? String(decisionReason).trim() : "Approved and executed by supervisor.",
          executedAt: now,
        },
      });

      // 3. Record Audit Logs
      await tx.auditLog.create({
        data: {
          action: "SENSITIVE_ACTION_APPROVED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            approvalId,
            actionType: lockedApproval.actionType,
            requesterId: lockedApproval.requesterId,
            approverId: auth.user.id,
            executedAt: now.toISOString(),
          }),
        },
      });

      await tx.auditLog.create({
        data: {
          action: "SENSITIVE_ACTION_EXECUTED",
          userId: auth.user.id,
          metadata: JSON.stringify({
            approvalId,
            actionType: lockedApproval.actionType,
            payloadSummary: parsedPayload,
          }),
        },
      });

      return updatedApproval;
    });

    try {
      await prisma.notification.create({
        data: {
          userId: approval.requesterId,
          title: "Sensitive Action Approved & Executed",
          message: `Your request for ${approval.actionType} was approved by ${auth.user.name || auth.user.email} and executed successfully.`,
          link: "/admin/platform-team?tab=approvals",
          type: "SYSTEM",
        },
      });
    } catch (notifErr) {
      console.error("[Notification Error] Failed to notify requester:", notifErr);
    }

    return NextResponse.json({
      success: true,
      message: `Sensitive action ${approval.actionType} approved and executed successfully.`,
      approval: executedResult,
    });
  } catch (err: any) {
    console.error("[Decide Sensitive Approval Error]:", err);
    return NextResponse.json({ error: err.message || "Failed to process sensitive approval" }, { status: 500 });
  }
}
