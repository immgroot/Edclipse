import fs from "fs";
import path from "path";
import { CAPABILITY_REGISTRY_4_0, CAPABILITY_MAP_4_0, PERMANENT_INVARIANTS } from "../src/lib/permissions/capability-registry-4-0";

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

console.log("\n================ AUDIT SUMMARY ================");
console.log(`Total Grantable Capabilities: ${CAPABILITY_REGISTRY_4_0.length}`);
console.log(`BOUND: ${boundList.length}`);
console.log(`ENGINE_ONLY_JUSTIFIED: ${engineList.length}`);
console.log(`ORPHAN: ${orphanList.length}`);
console.log("===============================================\n");

if (orphanList.length > 0) {
  console.log(`ORPHAN CAPABILITIES (${orphanList.length}):`);
  for (const orphan of orphanList) {
    console.log(`- [${orphan.semanticType}] ${orphan.id} (${orphan.name})`);
  }
}
