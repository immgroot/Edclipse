import crypto from "crypto";
import { prisma } from "@/lib/db";
import { PlatformStaffRole } from "@/lib/types";

export function generateInvitationToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashInvitationToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashInvitationToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export async function findValidInvitation(rawToken: string) {
  if (!rawToken || typeof rawToken !== "string") return null;
  const tokenHash = hashInvitationToken(rawToken);

  const invitation = await prisma.platformInvitation.findUnique({
    where: { tokenHash },
    include: {
      inviter: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  if (!invitation) return null;
  if (invitation.acceptedAt) return null;
  if (new Date() > invitation.expiresAt) return null;

  return invitation;
}
