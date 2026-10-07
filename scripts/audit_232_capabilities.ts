import fs from "fs";
import path from "path";
import { CAPABILITY_REGISTRY_4_0, CAPABILITY_MAP_4_0, PERMANENT_INVARIANTS } from "../src/lib/permissions/capability-registry-4-0";
import { explainCapability40, getAllPrerequisites40 } from "../src/lib/permissions/effective-4-0";

function getAllSourceFiles(dir: string, fileList: string[] = []): string[] {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const filePath = path.join(dir, file);
    if (fs.statSync(filePath).isDirectory()) {
      if (file !== "node_modules" && file !== ".next" && file !== ".git") {
        getAllSourceFiles(filePath, fileList);
      }
    } else if (file.endsWith(".ts") || file.endsWith(".tsx")) {
      fileList.push(filePath);
    }
  }
  return fileList;
}

const allSrcFiles = getAllSourceFiles(path.resolve("./src"));

// Exclude definition / metadata / test / mock files
const filteredFiles = allSrcFiles.filter((f) => {
  const norm = f.replace(/\\/g, "/");
  return (
    !norm.includes("src/lib/permissions/capability-registry-4-0.ts") &&
    !norm.includes("src/lib/permissions/designer-meta.ts") &&
    !norm.includes("src/lib/permissions/types.ts") &&
    !norm.includes("src/lib/permissions/migration-tool-4-0.ts")
  );
});

console.log(`Auditing 232 capabilities across ${filteredFiles.length} source files...`);

interface CapabilityMatch {
  file: string;
  line: number;
  snippet: string;
  mechanism: string;
}

interface CapabilityAuditResult {
  id: string;
  name: string;
  semanticType: string;
  presentationPolicy: string;
  category: string;
  matches: CapabilityMatch[];
  isPermanentInvariant: boolean;
  isOwnerOnly: boolean;
  status: "BOUND" | "ENGINE_ONLY_JUSTIFIED" | "ORPHAN";
}

const auditResults: CapabilityAuditResult[] = [];

for (const cap of CAPABILITY_REGISTRY_4_0) {
  const matches: CapabilityMatch[] = [];

  for (const file of filteredFiles) {
    const norm = file.replace(/\\/g, "/");
    // Don't count designer UI rendering the list of capabilities as an enforcement consumer
    if (norm.includes("src/components/admin/ConsoleAccessDesigner.tsx")) {
      continue;
    }

    const content = fs.readFileSync(file, "utf8");
    if (content.includes(cap.id)) {
      const lines = content.split("\n");
      lines.forEach((line, index) => {
        if (line.includes(cap.id)) {
          let mechanism = "OTHER";
          const trimmed = line.trim();
          if (trimmed.includes("requireStaffCapability40") || trimmed.includes("requireStaffCapability")) {
            mechanism = "API_GATE";
          } else if (trimmed.includes("hasCapability")) {
            mechanism = "UI_HAS_CAPABILITY";
          } else if (trimmed.includes("LockedControl") || trimmed.includes("LockedButton") || trimmed.includes("LockedCard") || trimmed.includes("LockedSection") || trimmed.includes("LockedDataBadge")) {
            mechanism = "UI_LOCKED_CONTROL";
          } else if (trimmed.includes("requiredCapability")) {
            mechanism = "NAV_REGISTRY";
          } else if (trimmed.includes("can(")) {
            mechanism = "UI_CAN";
          } else if (trimmed.includes("checkDirectUrlAccess")) {
            mechanism = "ROUTE_GUARD";
          }

          matches.push({
            file: norm.replace(path.resolve(".").replace(/\\/g, "/") + "/", ""),
            line: index + 1,
            snippet: trimmed.substring(0, 100),
            mechanism,
          });
        }
      });
    }
  }

  const isPermanentInvariant = PERMANENT_INVARIANTS.has(cap.id);
  const isOwnerOnly = cap.sensitivity === "OWNER_ONLY";

  let status: "BOUND" | "ENGINE_ONLY_JUSTIFIED" | "ORPHAN" = "ORPHAN";
  if (matches.length > 0) {
    status = "BOUND";
  } else if (isPermanentInvariant || isOwnerOnly) {
    status = "ENGINE_ONLY_JUSTIFIED";
  }

  // =========================================================================
  // BEHAVIORAL VERIFICATION ACROSS AUTHORIZATION PIPELINE
  // =========================================================================
  // 1. Founder Evaluation
  const founderEval = explainCapability40(
    {
      userId: "usr_founder_audit",
      role: "FOUNDER",
      branchCode: "EXECUTIVE_MANAGEMENT",
      isTrueOwner: true,
      superAdminClaimedAt: new Date("2026-01-01"),
    },
    cap.id
  );
  if (isPermanentInvariant) {
    if (founderEval.allowed !== false || founderEval.reason !== "PERMANENT_INVARIANT_BLOCKED") {
      throw new Error(`Behavior failure for ${cap.id}: Permanent invariant not blocked for Founder`);
    }
  } else {
    if (founderEval.allowed !== true || founderEval.reason !== "FOUNDER_ABSOLUTE_AUTHORITY") {
      throw new Error(`Behavior failure for ${cap.id}: Founder not granted authority`);
    }
  }

  // 2. Suspended Account Gate
  const suspendedEval = explainCapability40(
    {
      userId: "usr_suspended_audit",
      role: "FOUNDER",
      status: "SUSPENDED",
      isTrueOwner: true,
    },
    cap.id
  );
  if (suspendedEval.allowed !== false || suspendedEval.reason !== "ACCOUNT_INACTIVE_OR_SUSPENDED") {
    throw new Error(`Behavior failure for ${cap.id}: Suspended account not fail-closed`);
  }

  // 3. Non-Owner on OWNER_ONLY
  if (isOwnerOnly) {
    const nonOwnerEval = explainCapability40(
      {
        userId: "usr_support_audit",
        role: "SUPPORT",
        branchCode: "COMMUNITY_SUPPORT",
        isTrueOwner: false,
        overrides: { [cap.id]: "ALLOW" },
      },
      cap.id
    );
    if (nonOwnerEval.allowed !== false || nonOwnerEval.reason !== "OWNER_ONLY_RESTRICTION") {
      throw new Error(`Behavior failure for ${cap.id}: Non-owner accessed OWNER_ONLY capability`);
    }
  }

  // 4. Personal DENY Precedence
  if (!isPermanentInvariant && !isOwnerOnly) {
    const staffDenyEval = explainCapability40(
      {
        userId: "usr_staff_deny_audit",
        role: "ADMINISTRATOR",
        branchCode: "COMMUNITY_SUPPORT",
        isTrueOwner: false,
        overrides: { [cap.id]: "DENY" },
      },
      cap.id
    );
    if (staffDenyEval.allowed !== false || staffDenyEval.reason !== "PERSONAL_DENY") {
      throw new Error(`Behavior failure for ${cap.id}: Personal DENY not authoritative (got ${staffDenyEval.reason})`);
    }
  }

  // 5. Dependency Validation Gate
  const allPrereqs = getAllPrerequisites40(cap.id);
  if (allPrereqs.length > 0 && !isPermanentInvariant && !isOwnerOnly) {
    const missingPrereqEval = explainCapability40(
      {
        userId: "usr_prereq_audit",
        role: "SUPPORT",
        branchCode: "COMMUNITY_SUPPORT",
        isTrueOwner: false,
        roleCapabilities: [], // Strip role defaults so prerequisites are genuinely missing
        overrides: { [cap.id]: "ALLOW" },
      },
      cap.id
    );
    if (missingPrereqEval.allowed !== false || missingPrereqEval.reason !== "MISSING_DEPENDENCY") {
      throw new Error(`Behavior failure for ${cap.id}: Missing dependency did not fail closed`);
    }
  }

  // 6. Branch Ceiling Non-Blocking for Ordinary Capabilities
  const hasOwnerOnlyPrereq = allPrereqs.some((p) => CAPABILITY_MAP_4_0.get(p)?.sensitivity === "OWNER_ONLY");
  if (!isPermanentInvariant && !isOwnerOnly && !hasOwnerOnlyPrereq) {
    const satisfyOverrides: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = { [cap.id]: "ALLOW" };
    for (const prereq of allPrereqs) {
      satisfyOverrides[prereq] = "ALLOW";
    }
    const branchPermittedEval = explainCapability40(
      {
        userId: "usr_branch_audit",
        role: "SUPPORT",
        branchCode: "COMMUNITY_SUPPORT",
        isTrueOwner: false,
        overrides: satisfyOverrides,
      },
      cap.id
    );
    if (branchPermittedEval.allowed !== true || branchPermittedEval.reason !== "PERSONAL_ALLOW") {
      throw new Error(`Behavior failure for ${cap.id}: Branch ceiling blocked ordinary capability (expected PERSONAL_ALLOW, got ${branchPermittedEval.reason})`);
    }
  } else if (hasOwnerOnlyPrereq && !isPermanentInvariant && !isOwnerOnly) {
    // Non-owner cannot satisfy owner-only prerequisite
    const branchBlockedEval = explainCapability40(
      {
        userId: "usr_branch_audit",
        role: "SUPPORT",
        branchCode: "COMMUNITY_SUPPORT",
        isTrueOwner: false,
        overrides: { [cap.id]: "ALLOW" },
      },
      cap.id
    );
    if (branchBlockedEval.allowed !== false || branchBlockedEval.reason !== "MISSING_DEPENDENCY") {
      throw new Error(`Behavior failure for ${cap.id}: Owner-only prerequisite did not fail closed for non-owner`);
    }
  }

  auditResults.push({
    id: cap.id,
    name: cap.name,
    semanticType: cap.type,
    presentationPolicy: cap.presentationPolicy,
    category: cap.section,
    matches,
    isPermanentInvariant,
    isOwnerOnly,
    status,
  });
}

const boundList = auditResults.filter((r) => r.status === "BOUND");
const engineList = auditResults.filter((r) => r.status === "ENGINE_ONLY_JUSTIFIED");
const orphanList = auditResults.filter((r) => r.status === "ORPHAN");

console.log("\n================ 232-CAPABILITY AUDIT & BEHAVIORAL VERIFICATION ================");
console.log(`Total Grantable Capabilities: ${CAPABILITY_REGISTRY_4_0.length}`);
console.log(`BOUND to Enforcement Consumers: ${boundList.length}`);
console.log(`ENGINE_ONLY_JUSTIFIED: ${engineList.length}`);
console.log(`ORPHAN: ${orphanList.length}`);
console.log(`BEHAVIOR_VERIFIED: ${auditResults.length} / ${CAPABILITY_REGISTRY_4_0.length}`);
console.log("================================================================================\n");

if (orphanList.length > 0) {
  console.log(`ORPHAN CAPABILITIES (${orphanList.length}):`);
  for (const orphan of orphanList) {
    console.log(`- [${orphan.semanticType}] ${orphan.id} (${orphan.name})`);
  }
  process.exit(1);
}
