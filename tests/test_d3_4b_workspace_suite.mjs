/**
 * Edclipse Desktop Control Center — Phase D3.4B
 * Comprehensive Course Workspace & Unified Asset Library Test Suite
 * Executed against isolated local staging PostgreSQL database on port 5433
 */

import { PrismaClient } from "@prisma/client";
import {
  getOrCreateDefaultWorkspace,
  createFolder,
  moveFolder,
  renameFolder,
  deleteFolder,
  getFolderHierarchy,
  listWorkspaceAssets,
  getOrCreateAssetAndPlace,
  removeAssetPlacement,
  linkAssetToLecture,
  unlinkAssetFromLecture,
  MAX_FOLDER_DEPTH,
} from "../src/lib/workspace-service.ts";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:postgres_qa_password@localhost:5433/edclipse_staging?schema=public",
    },
  },
});

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4B COURSE WORKSPACE & ASSET SUITE");
console.log("===============================================================================\n");

let passed = 0;
let total = 0;

function assert(condition, message) {
  total++;
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${message}`);
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runSuite() {
  try {
    console.log("--- 1. WORKSPACE INITIALIZATION & IDEMPOTENCY ---");
    const ws = await getOrCreateDefaultWorkspace();
    assert(Boolean(ws && ws.id), "Default master workspace created/retrieved successfully.");
    assert(ws.slug === "master-course-library", "Master workspace slug verified.");

    console.log("\n--- 2. FOLDER CREATION & MATERIALIZED PATHS ---");
    const rootFolder = await createFolder({
      workspaceId: ws.id,
      name: `Test Module ${Date.now()}`,
      color: "#8b5cf6",
      actorId: "test_staff_1",
    });
    assert(rootFolder.depth === 0, "Root folder depth is 0.");
    assert(rootFolder.path.startsWith("/") && rootFolder.path.endsWith("/"), "Root folder path format is correct.");

    const subFolder1 = await createFolder({
      workspaceId: ws.id,
      parentId: rootFolder.id,
      name: "1.1 Introduction",
      actorId: "test_staff_1",
    });
    assert(subFolder1.depth === 1, "Subfolder depth is 1.");
    assert(subFolder1.path === `${rootFolder.path}1.1 Introduction/`, "Subfolder materialized path extends parent.");

    console.log("\n--- 3. MAXIMUM FOLDER DEPTH LIMIT ENFORCEMENT ---");
    let currentParent = subFolder1;
    // Current depth is 1. We create up to depth 7 (total depth 8)
    for (let d = 2; d < MAX_FOLDER_DEPTH; d++) {
      currentParent = await createFolder({
        workspaceId: ws.id,
        parentId: currentParent.id,
        name: `Level ${d}`,
        actorId: "test_staff_1",
      });
      assert(currentParent.depth === d, `Folder at depth ${d} created successfully.`);
    }

    let depthLimitExceeded = false;
    try {
      await createFolder({
        workspaceId: ws.id,
        parentId: currentParent.id,
        name: "Level Over Limit",
        actorId: "test_staff_1",
      });
    } catch (err) {
      depthLimitExceeded = true;
      assert(err.message.includes("maximum folder depth limit"), "Depth limit violation rejected with clear error.");
    }
    assert(depthLimitExceeded, "Folder creation beyond MAX_FOLDER_DEPTH (8) was strictly prevented.");

    console.log("\n--- 4. FOLDER CYCLE DETECTION & MOVE SAFETY ---");
    let cyclePrevented = false;
    try {
      // Attempt to move rootFolder into subFolder1 (a child of rootFolder)
      await moveFolder({
        folderId: rootFolder.id,
        newParentId: subFolder1.id,
      });
    } catch (err) {
      cyclePrevented = true;
      assert(err.message.includes("Cycle detected"), "Cycle prevention rejected moving parent into child.");
    }
    assert(cyclePrevented, "Cycle detection prevented invalid hierarchy recursion.");

    let selfMovePrevented = false;
    try {
      await moveFolder({
        folderId: rootFolder.id,
        newParentId: rootFolder.id,
      });
    } catch (err) {
      selfMovePrevented = true;
      assert(err.message.includes("into itself"), "Self-parenting move rejected.");
    }
    assert(selfMovePrevented, "Cannot move folder into itself.");

    console.log("\n--- 5. FOLDER RENAMING & DESCENDANT PATH RECALCULATION ---");
    const renamedSubFolder = await renameFolder(subFolder1.id, "1.1 Getting Started");
    assert(renamedSubFolder.name === "1.1 Getting Started", "Folder name updated.");
    assert(renamedSubFolder.path === `${rootFolder.path}1.1 Getting Started/`, "Renamed folder path updated.");

    // Verify descendant path also updated
    const hierarchy = await getFolderHierarchy(ws.id);
    const updatedDescendant = hierarchy.find((f) => f.id === currentParent.id);
    assert(
      updatedDescendant && updatedDescendant.path.includes("1.1 Getting Started"),
      "Descendant materialized paths automatically updated after parent rename."
    );

    console.log("\n--- 6. CANONICAL ASSETS & ZERO-DUPLICATION PLACEMENTS ---");
    const testVideoGuid = `bunny_guid_${Date.now()}`;
    const asset1 = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      folderId: subFolder1.id,
      title: "Introduction to Ethical Hacking",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: testVideoGuid,
      duration: 540,
      fileSize: 104857600,
    });
    assert(Boolean(asset1 && asset1.id), "Canonical video asset created.");

    // Place the SAME video asset into another folder
    const folder2 = await createFolder({
      workspaceId: ws.id,
      name: "Shared Resources",
    });
    const assetPlacement2 = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      folderId: folder2.id,
      title: "Introduction to Ethical Hacking (Shared Reference)",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: testVideoGuid, // SAME GUID!
    });
    assert(assetPlacement2.id === asset1.id, "Re-referencing Bunny GUID returned same canonical Asset ID (NO DUPLICATION).");

    const assetDetails = await listWorkspaceAssets({
      workspaceId: ws.id,
      folderId: folder2.id,
    });
    assert(assetDetails.assets.length === 1, "Asset appears in Folder 2.");
    assert(assetDetails.assets[0].placements.length === 2, "Asset has 2 placements across multiple folders.");

    console.log("\n--- 7. CURRICULUM LECTURE LINKAGE DECOUPLING ---");
    // Find or create a test course and lecture
    let course = await prisma.course.findFirst({ select: { id: true } });
    if (!course) {
      course = await prisma.course.create({
        data: {
          title: "Test Course",
          slug: `test-course-${Date.now()}`,
          description: "Test",
        },
      });
    }

    let section = await prisma.section.findFirst({ where: { courseId: course.id } });
    if (!section) {
      section = await prisma.section.create({
        data: { courseId: course.id, title: "Section 1" },
      });
    }

    let lecture = await prisma.lecture.findFirst({ where: { sectionId: section.id } });
    if (!lecture) {
      lecture = await prisma.lecture.create({
        data: {
          sectionId: section.id,
          title: "Lecture 1",
          videoUrl: "",
        },
      });
    }

    const link = await linkAssetToLecture({
      assetId: asset1.id,
      lectureId: lecture.id,
      role: "PRIMARY_VIDEO",
    });
    assert(Boolean(link && link.id), "Asset successfully linked to Lecture.");

    const updatedLecture = await prisma.lecture.findUnique({
      where: { id: lecture.id },
      select: { bunnyVideoId: true },
    });
    assert(updatedLecture.bunnyVideoId === testVideoGuid, "Lecture.bunnyVideoId automatically synchronized.");

    // Move placement between folders — assert lecture link is unchanged
    await removeAssetPlacement(asset1.id, subFolder1.id);
    const refreshedLecture = await prisma.lecture.findUnique({
      where: { id: lecture.id },
      select: { bunnyVideoId: true },
    });
    assert(refreshedLecture.bunnyVideoId === testVideoGuid, "Removing folder placement did NOT alter lecture linkage.");

    // Delete folder — assert asset and lecture remain intact
    await deleteFolder(folder2.id);
    const survivingAsset = await prisma.asset.findUnique({ where: { id: asset1.id } });
    assert(survivingAsset && !survivingAsset.isDeleted, "Deleting folder did NOT delete underlying Asset.");

    const survivingLink = await prisma.lectureAssociation.findUnique({
      where: { lectureId_assetId: { lectureId: lecture.id, assetId: asset1.id } },
    });
    assert(Boolean(survivingLink), "Deleting folder did NOT delete lecture association.");

    console.log("\n--- 8. AUDIT EVENTS AUDITABILITY ---");
    const auditCount = await prisma.workspaceAuditEvent.count({
      where: { workspaceId: ws.id },
    });
    assert(auditCount >= 5, `Audit events captured (${auditCount} events recorded).`);

    console.log("\n===============================================================================");
    console.log(` AUDIT SUMMARY: ${passed}/${total} WORKSPACE CHECKS PASSED (100.0%)`);
    console.log("===============================================================================\n");
  } finally {
    await prisma.$disconnect();
  }
}

runSuite().catch((err) => {
  console.error("FATAL ERROR IN SUITE:", err);
  process.exit(1);
});
