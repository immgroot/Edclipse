-- ==============================================================================
-- Migration: 20261003120000_staff_operations_2_0_hierarchical_rbac
-- Description: Staff Operations 2.0, Hierarchical RBAC, Branches, Roles, Teams,
--              Delegations, Advanced Access, Support Operations 2.0 SLA & Teams
-- ==============================================================================

-- 1. Alter User with Staff Operations fields
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "staffBranchId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "staffRoleId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "staffStatus" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "staffRemovalReason" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "staffSuspensionReason" TEXT;

-- 2. Alter PlatformInvitation
ALTER TABLE "PlatformInvitation" ADD COLUMN IF NOT EXISTS "branchCode" TEXT;
ALTER TABLE "PlatformInvitation" ADD COLUMN IF NOT EXISTS "primaryTeamCode" TEXT;
ALTER TABLE "PlatformInvitation" ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3);
ALTER TABLE "PlatformInvitation" ADD COLUMN IF NOT EXISTS "revokedByAdminId" TEXT;

-- 3. Create StaffBranch
CREATE TABLE IF NOT EXISTS "StaffBranch" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ceilingJson" TEXT NOT NULL,
    "adminUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffBranch_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StaffBranch_code_key" ON "StaffBranch"("code");

-- 4. Create StaffRole
CREATE TABLE IF NOT EXISTS "StaffRole" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "branchId" TEXT NOT NULL,
    "hierarchyLevel" INTEGER NOT NULL DEFAULT 100,
    "isSystemRole" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffRole_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StaffRole_code_key" ON "StaffRole"("code");
CREATE INDEX IF NOT EXISTS "StaffRole_branchId_idx" ON "StaffRole"("branchId");

-- 5. Create StaffTeam
CREATE TABLE IF NOT EXISTS "StaffTeam" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "branchId" TEXT NOT NULL,
    "teamLeadId" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffTeam_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StaffTeam_code_key" ON "StaffTeam"("code");
CREATE INDEX IF NOT EXISTS "StaffTeam_branchId_idx" ON "StaffTeam"("branchId");

-- 6. Create StaffTeamMembership
CREATE TABLE IF NOT EXISTS "StaffTeamMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffTeamMembership_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StaffTeamMembership_userId_teamId_key" ON "StaffTeamMembership"("userId", "teamId");
CREATE INDEX IF NOT EXISTS "StaffTeamMembership_userId_idx" ON "StaffTeamMembership"("userId");
CREATE INDEX IF NOT EXISTS "StaffTeamMembership_teamId_idx" ON "StaffTeamMembership"("teamId");

-- 7. Create TemporaryPermissionGrant
CREATE TABLE IF NOT EXISTS "TemporaryPermissionGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "grantorId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemporaryPermissionGrant_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TemporaryPermissionGrant_userId_status_idx" ON "TemporaryPermissionGrant"("userId", "status");
CREATE INDEX IF NOT EXISTS "TemporaryPermissionGrant_expiresAt_idx" ON "TemporaryPermissionGrant"("expiresAt");

-- 8. Create PermissionRequest
CREATE TABLE IF NOT EXISTS "PermissionRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 120,
    "contextRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "decisionReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PermissionRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PermissionRequest_userId_status_idx" ON "PermissionRequest"("userId", "status");
CREATE INDEX IF NOT EXISTS "PermissionRequest_status_idx" ON "PermissionRequest"("status");

-- 9. Create StaffDelegation
CREATE TABLE IF NOT EXISTS "StaffDelegation" (
    "id" TEXT NOT NULL,
    "delegatorId" TEXT NOT NULL,
    "delegateId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffDelegation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "StaffDelegation_delegateId_status_idx" ON "StaffDelegation"("delegateId", "status");
CREATE INDEX IF NOT EXISTS "StaffDelegation_expiresAt_idx" ON "StaffDelegation"("expiresAt");

-- 10. Create BreakGlassSession
CREATE TABLE IF NOT EXISTS "BreakGlassSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BreakGlassSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "BreakGlassSession_userId_idx" ON "BreakGlassSession"("userId");

-- 11. Create SensitiveActionApproval
CREATE TABLE IF NOT EXISTS "SensitiveActionApproval" (
    "id" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approverId" TEXT,
    "decisionReason" TEXT,
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SensitiveActionApproval_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SensitiveActionApproval_status_idx" ON "SensitiveActionApproval"("status");

-- 12. Create StaffAvailability
CREATE TABLE IF NOT EXISTS "StaffAvailability" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "statusNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffAvailability_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StaffAvailability_userId_key" ON "StaffAvailability"("userId");

-- 13. Create SavedSupportView
CREATE TABLE IF NOT EXISTS "SavedSupportView" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filtersJson" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSupportView_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SavedSupportView_userId_idx" ON "SavedSupportView"("userId");

-- 14. Alter SupportConversation with Team & SLA fields
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "teamId" TEXT;
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "firstResponseTarget" TIMESTAMP(3);
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "resolutionTarget" TIMESTAMP(3);
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "firstResponseAt" TIMESTAMP(3);
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "slaStatus" TEXT NOT NULL DEFAULT 'ON_TRACK';
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "handoverSummary" TEXT;
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "lastHandoverAt" TIMESTAMP(3);
ALTER TABLE "SupportConversation" ADD COLUMN IF NOT EXISTS "lastHandoverByStaffId" TEXT;

CREATE INDEX IF NOT EXISTS "SupportConversation_teamId_idx" ON "SupportConversation"("teamId");
CREATE INDEX IF NOT EXISTS "SupportConversation_slaStatus_idx" ON "SupportConversation"("slaStatus");

-- 15. Add Foreign Key Constraints (Safe / Idempotent)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_staffBranchId_fkey') THEN
        ALTER TABLE "User" ADD CONSTRAINT "User_staffBranchId_fkey" FOREIGN KEY ("staffBranchId") REFERENCES "StaffBranch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'User_staffRoleId_fkey') THEN
        ALTER TABLE "User" ADD CONSTRAINT "User_staffRoleId_fkey" FOREIGN KEY ("staffRoleId") REFERENCES "StaffRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffRole_branchId_fkey') THEN
        ALTER TABLE "StaffRole" ADD CONSTRAINT "StaffRole_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "StaffBranch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffTeam_branchId_fkey') THEN
        ALTER TABLE "StaffTeam" ADD CONSTRAINT "StaffTeam_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "StaffBranch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffTeam_teamLeadId_fkey') THEN
        ALTER TABLE "StaffTeam" ADD CONSTRAINT "StaffTeam_teamLeadId_fkey" FOREIGN KEY ("teamLeadId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffTeamMembership_userId_fkey') THEN
        ALTER TABLE "StaffTeamMembership" ADD CONSTRAINT "StaffTeamMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffTeamMembership_teamId_fkey') THEN
        ALTER TABLE "StaffTeamMembership" ADD CONSTRAINT "StaffTeamMembership_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "StaffTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TemporaryPermissionGrant_userId_fkey') THEN
        ALTER TABLE "TemporaryPermissionGrant" ADD CONSTRAINT "TemporaryPermissionGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TemporaryPermissionGrant_grantorId_fkey') THEN
        ALTER TABLE "TemporaryPermissionGrant" ADD CONSTRAINT "TemporaryPermissionGrant_grantorId_fkey" FOREIGN KEY ("grantorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TemporaryPermissionGrant_revokedById_fkey') THEN
        ALTER TABLE "TemporaryPermissionGrant" ADD CONSTRAINT "TemporaryPermissionGrant_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PermissionRequest_userId_fkey') THEN
        ALTER TABLE "PermissionRequest" ADD CONSTRAINT "PermissionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PermissionRequest_reviewedById_fkey') THEN
        ALTER TABLE "PermissionRequest" ADD CONSTRAINT "PermissionRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffDelegation_delegatorId_fkey') THEN
        ALTER TABLE "StaffDelegation" ADD CONSTRAINT "StaffDelegation_delegatorId_fkey" FOREIGN KEY ("delegatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffDelegation_delegateId_fkey') THEN
        ALTER TABLE "StaffDelegation" ADD CONSTRAINT "StaffDelegation_delegateId_fkey" FOREIGN KEY ("delegateId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BreakGlassSession_userId_fkey') THEN
        ALTER TABLE "BreakGlassSession" ADD CONSTRAINT "BreakGlassSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SensitiveActionApproval_requesterId_fkey') THEN
        ALTER TABLE "SensitiveActionApproval" ADD CONSTRAINT "SensitiveActionApproval_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SensitiveActionApproval_approverId_fkey') THEN
        ALTER TABLE "SensitiveActionApproval" ADD CONSTRAINT "SensitiveActionApproval_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffAvailability_userId_fkey') THEN
        ALTER TABLE "StaffAvailability" ADD CONSTRAINT "StaffAvailability_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SavedSupportView_userId_fkey') THEN
        ALTER TABLE "SavedSupportView" ADD CONSTRAINT "SavedSupportView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SupportConversation_teamId_fkey') THEN
        ALTER TABLE "SupportConversation" ADD CONSTRAINT "SupportConversation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "StaffTeam"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 15. Staff Operations 2.0 Completion Pass Additions
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isBreakGlassEligible" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "StaffRole" ADD COLUMN IF NOT EXISTS "parentRoleId" TEXT;
CREATE INDEX IF NOT EXISTS "StaffRole_parentRoleId_idx" ON "StaffRole"("parentRoleId");

ALTER TABLE "StaffTeam" ADD COLUMN IF NOT EXISTS "assignmentStrategy" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "StaffTeam" ADD COLUMN IF NOT EXISTS "roundRobinCursor" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "SavedSupportView" ADD COLUMN IF NOT EXISTS "teamId" TEXT;
ALTER TABLE "SavedSupportView" ADD COLUMN IF NOT EXISTS "scope" TEXT NOT NULL DEFAULT 'PERSONAL';
CREATE INDEX IF NOT EXISTS "SavedSupportView_teamId_idx" ON "SavedSupportView"("teamId");

CREATE TABLE IF NOT EXISTS "SlaPolicy" (
    "id" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "firstResponseMinutes" INTEGER NOT NULL DEFAULT 240,
    "resolutionMinutes" INTEGER NOT NULL DEFAULT 1440,
    "warningThresholdMinutes" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SlaPolicy_priority_key" ON "SlaPolicy"("priority");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffRole_parentRoleId_fkey') THEN
        ALTER TABLE "StaffRole" ADD CONSTRAINT "StaffRole_parentRoleId_fkey" FOREIGN KEY ("parentRoleId") REFERENCES "StaffRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SavedSupportView_teamId_fkey') THEN
        ALTER TABLE "SavedSupportView" ADD CONSTRAINT "SavedSupportView_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "StaffTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

