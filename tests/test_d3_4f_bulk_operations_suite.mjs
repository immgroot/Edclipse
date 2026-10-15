/**
 * Edclipse Desktop Control Center — Phase D3.4F
 * Comprehensive Bulk Operations, Multi-Select & Organization Test Suite
 * Executed against isolated local staging PostgreSQL database on port 5433
 */

import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import {
  getOrCreateDefaultWorkspace,
  createFolder,
  getOrCreateAssetAndPlace,
  linkAssetToLecture,
  bulkPlaceAssets,
  bulkUnlinkFolderPlacements,
  bulkDeleteAssets,
} from "../src/lib/workspace-service.ts";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:postgres_qa_password@localhost:5433/edclipse_staging?schema=public",
    },
  },
});

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4F BULK OPERATIONS & SMART ORGANIZATION SUITE");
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
    const timestamp = Date.now();

    console.log("--- 1. SEED TEST ASSETS & FOLDERS ---");
    const ws = await getOrCreateDefaultWorkspace();
    assert(Boolean(ws.id), "Default master workspace retrieved.");

    const folderA = await createFolder({
      workspaceId: ws.id,
      name: `Source Module A ${timestamp}`,
    });
    const folderB = await createFolder({
      workspaceId: ws.id,
      name: `Target Module B ${timestamp}`,
    });
    assert(Boolean(folderA.id && folderB.id), "Test folders A and B created successfully.");

    // Create 3 test assets in root (no initial placement)
    const asset1 = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: `Lesson 1 Video - ${timestamp}`,
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: `guid-1-${timestamp}`,
      providerLibraryId: "763761",
      mimeType: "video/mp4",
      fileSize: 50_000_000,
      durationSeconds: 600,
    });
    const asset2 = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: `Lesson 1 Slides - ${timestamp}.pdf`,
      type: "DOCUMENT",
      provider: "bunny_storage",
      providerRef: `resources/slides_${timestamp}.pdf`,
      mimeType: "application/pdf",
      fileSize: 3_200_000,
    });
    const asset3 = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: `Lesson 1 Exercises - ${timestamp}.zip`,
      type: "ARCHIVE",
      provider: "bunny_storage",
      providerRef: `resources/code_${timestamp}.zip`,
      mimeType: "application/zip",
      fileSize: 12_400_000,
    });
    assert(Boolean(asset1.id && asset2.id && asset3.id), "Three test assets initialized.");

    console.log("\n--- 2. BULK PLACEMENT INTO FOLDER A ---");
    const assetIds = [asset1.id, asset2.id, asset3.id];
    const placeResA = await bulkPlaceAssets({
      assetIds,
      folderId: folderA.id,
      actorEmail: "tester@edclipse.local",
    });
    assert(placeResA.success === true, "bulkPlaceAssets returned success.");
    assert(placeResA.count === 3, `Placed 3 assets into Folder A (reported: ${placeResA.count}).`);

    // Verify placements in database
    const placementsA = await prisma.assetPlacement.findMany({
      where: { folderId: folderA.id },
    });
    assert(placementsA.length === 3, "All 3 assets verified in Folder A database placements.");

    console.log("\n--- 3. ZERO-DUPLICATION MULTI-FOLDER PLACEMENT ---");
    // Place 2 of the assets also into Folder B
    const placeResB = await bulkPlaceAssets({
      assetIds: [asset1.id, asset2.id],
      folderId: folderB.id,
      actorEmail: "tester@edclipse.local",
    });
    assert(placeResB.success === true, "Bulk place into second folder succeeded.");
    assert(placeResB.count === 2, "2 assets placed into Folder B.");

    // Check asset1 placement count
    const asset1Placements = await prisma.assetPlacement.count({
      where: { assetId: asset1.id },
    });
    assert(asset1Placements === 2, "Asset 1 safely referenced across both Folder A and Folder B without duplicate files.");

    console.log("\n--- 4. BULK UNLINKING FROM FOLDER B ---");
    const unlinkResB = await bulkUnlinkFolderPlacements({
      assetIds: [asset1.id, asset2.id],
      folderId: folderB.id,
      actorEmail: "tester@edclipse.local",
    });
    assert(unlinkResB.success === true, "bulkUnlinkFolderPlacements returned success.");
    assert(unlinkResB.count === 2, "2 placements removed from Folder B.");

    // Verify Folder B is now empty
    const remainingB = await prisma.assetPlacement.count({
      where: { folderId: folderB.id },
    });
    assert(remainingB === 0, "Folder B confirmed empty after bulk unlink.");

    // Verify Folder A placements remain 100% intact
    const remainingA = await prisma.assetPlacement.count({
      where: { folderId: folderA.id },
    });
    assert(remainingA === 3, "Folder A placements preserved intact after unlinking from Folder B.");

    console.log("\n--- 5. BULK GLOBAL DELETION & LECTURE CLEANUP ---");
    // Create a temporary course and lecture to test lecture dissociation
    const course = await prisma.course.create({
      data: {
        title: `QA Course D3.4F - ${timestamp}`,
        slug: `qa-course-d3-4f-${timestamp}`,
      },
    });
    const section = await prisma.section.create({
      data: { title: "Section Bulk", courseId: course.id, sortOrder: 1 },
    });
    const lecture = await prisma.lecture.create({
      data: { title: "Lecture Bulk", sectionId: section.id, sortOrder: 1, videoUrl: "" },
    });

    // Link asset1 to lecture
    await linkAssetToLecture({
      assetId: asset1.id,
      lectureId: lecture.id,
      role: "PRIMARY_VIDEO",
    });

    // Bulk delete all 3 assets
    const deleteRes = await bulkDeleteAssets({
      assetIds,
      actorEmail: "tester@edclipse.local",
    });
    assert(deleteRes.success === true, "bulkDeleteAssets returned success.");
    assert(deleteRes.count === 3, "3 assets marked deleted.");

    // Verify assets are soft deleted
    const deletedAssets = await prisma.asset.findMany({
      where: { id: { in: assetIds }, isDeleted: true },
    });
    assert(deletedAssets.length === 3, "All 3 assets verified soft-deleted in database.");

    // Verify all placements are cleaned up
    const orphanedPlacements = await prisma.assetPlacement.count({
      where: { assetId: { in: assetIds } },
    });
    assert(orphanedPlacements === 0, "All folder placements cleaned up upon global deletion.");

    // Verify lecture association was cleaned up
    const orphanedLectureLinks = await prisma.lectureAssociation.count({
      where: { assetId: { in: assetIds } },
    });
    assert(orphanedLectureLinks === 0, "Lecture association cleanly removed upon global deletion.");

    console.log("\n--- 6. AUDIT TRAIL VERIFICATION ---");
    const auditEvents = await prisma.workspaceAuditEvent.findMany({
      where: { workspaceId: ws.id },
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    assert(
      auditEvents.some((e) => e.action === "BULK_PLACE"),
      "Audit trail records BULK_PLACE action."
    );
    assert(
      auditEvents.some((e) => e.action === "BULK_UNLINK_FOLDER"),
      "Audit trail records BULK_UNLINK_FOLDER action."
    );
    assert(
      auditEvents.some((e) => e.action === "BULK_DELETE_ASSETS"),
      "Audit trail records BULK_DELETE_ASSETS action."
    );

    console.log("\n--- 7. FRONTEND BUNDLE MULTI-SELECT VERIFICATION ---");
    const distAssetsDir = path.resolve("apps/edclipse-desktop/dist/assets");
    assert(fs.existsSync(distAssetsDir), "Vite production bundle directory exists.");

    const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith(".js"));
    const mainJsFile = jsFiles.find((f) => f.startsWith("index-")) || jsFiles[0];
    const bundleContent = fs.readFileSync(path.join(distAssetsDir, mainJsFile), "utf8");

    assert(
      bundleContent.includes("Place in Folder...") || bundleContent.includes("Place in Folder"),
      "UI bundle includes 'Place in Folder...' bulk action."
    );
    assert(
      bundleContent.includes("Unlink from Folder"),
      "UI bundle includes 'Unlink from Folder' bulk action."
    );
    assert(
      bundleContent.includes("Delete Globally"),
      "UI bundle includes 'Delete Globally' bulk action."
    );
    assert(
      bundleContent.includes("Select Page") || bundleContent.includes("Deselect Page"),
      "UI bundle includes Select/Deselect Page multi-select controls."
    );

    // Clean up test course safely
    await prisma.lecture.deleteMany({ where: { sectionId: section.id } });
    await prisma.section.deleteMany({ where: { courseId: course.id } });
    await prisma.course.delete({ where: { id: course.id } });
    await prisma.folder.deleteMany({ where: { id: { in: [folderA.id, folderB.id] } } });

    console.log("\n===============================================================================");
    console.log(` ALL PHASE D3.4F CHECKS PASSED: ${passed}/${total} assertions successful!`);
    console.log("===============================================================================\n");
  } catch (err) {
    console.error("\nTEST SUITE FAILED:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runSuite();
