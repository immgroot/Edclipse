/**
 * Edclipse Desktop Control Center — Phase D3.4D
 * Comprehensive Curriculum & Lecture Linking Verification Suite
 * Executed against isolated local staging PostgreSQL database on port 5433
 */

import { PrismaClient } from "@prisma/client";
import {
  getOrCreateDefaultWorkspace,
  createFolder,
  getOrCreateAssetAndPlace,
  linkAssetToLecture,
  unlinkAssetFromLecture,
} from "../src/lib/workspace-service.ts";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:postgres_qa_password@localhost:5433/edclipse_staging?schema=public",
    },
  },
});

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4D CURRICULUM & LECTURE LINKING SUITE");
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
    console.log("--- 1. SEED / VERIFY TEST COURSE CURRICULUM HIERARCHY ---");
    
    // Create test Course
    const course = await prisma.course.create({
      data: {
        title: `QA Course D3.4D - ${timestamp}`,
        slug: `qa-course-d3-4d-${timestamp}`,
        description: "Test Course for D3.4D Curriculum & Lecture Linking",
      },
    });
    assert(Boolean(course.id), `Test course created: ${course.title} (${course.id})`);

    // Create test Section
    const section = await prisma.section.create({
      data: {
        title: "Module 1: Core Fundamentals",
        courseId: course.id,
        sortOrder: 1,
      },
    });
    assert(Boolean(section.id), `Test section created: ${section.title}`);

    // Create two test Lectures
    const lecture1 = await prisma.lecture.create({
      data: {
        title: "Lecture 1.1: Architecture & Decoupling",
        sectionId: section.id,
        sortOrder: 1,
        videoUrl: "",
      },
    });
    const lecture2 = await prisma.lecture.create({
      data: {
        title: "Lecture 1.2: Hands-on Practical Lab",
        sectionId: section.id,
        sortOrder: 2,
        videoUrl: "",
      },
    });
    assert(Boolean(lecture1.id && lecture2.id), "Test lectures 1.1 and 1.2 created successfully.");

    console.log("\n--- 2. WORKSPACE ASSET SETUP ---");
    const ws = await getOrCreateDefaultWorkspace();
    assert(Boolean(ws.id), "Master workspace ready.");

    const folder = await createFolder({
      workspaceId: ws.id,
      name: `Curriculum Assets ${timestamp}`,
    });
    assert(Boolean(folder.id), `Test workspace folder created: ${folder.name}`);

    // Create a video asset (Bunny Stream representation)
    const testBunnyGuid = `test-bunny-${timestamp}`;
    const videoAsset = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: "Introduction to System Decoupling",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: testBunnyGuid,
      providerLibraryId: "763761",
      mimeType: "video/mp4",
      fileSize: 45_000_000,
      durationSeconds: 720,
      folderId: folder.id,
      actorEmail: "tester@edclipse.local",
    });
    assert(Boolean(videoAsset.id), `Video asset created: ${videoAsset.title}`);

    // Create a PDF resource asset (Bunny Storage representation)
    const pdfAsset = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: "Lecture 1.1 Architecture Slides.pdf",
      fileName: "architecture_slides.pdf",
      type: "DOCUMENT",
      provider: "bunny_storage",
      providerRef: `resources/${timestamp}_architecture_slides.pdf`,
      mimeType: "application/pdf",
      fileSize: 2_500_000,
      folderId: folder.id,
      actorEmail: "tester@edclipse.local",
    });
    assert(Boolean(pdfAsset.id), `PDF resource asset created: ${pdfAsset.title}`);

    console.log("\n--- 3. LINK VIDEO ASSET AS PRIMARY_VIDEO TO LECTURE 1.1 ---");
    const link1 = await linkAssetToLecture({
      assetId: videoAsset.id,
      lectureId: lecture1.id,
      role: "PRIMARY_VIDEO",
      isDownloadable: false,
      studentVisibility: true,
      actorEmail: "tester@edclipse.local",
    });
    assert(Boolean(link1.id), "LectureAssociation record created for PRIMARY_VIDEO.");
    assert(link1.role === "PRIMARY_VIDEO", "Role verified as PRIMARY_VIDEO.");
    assert(link1.isDownloadable === false, "isDownloadable default verified false for video.");
    assert(link1.studentVisibility === true, "studentVisibility verified true.");

    // Verify automatic synchronization of lecture.bunnyVideoId
    const updatedLecture1 = await prisma.lecture.findUnique({
      where: { id: lecture1.id },
    });
    assert(
      updatedLecture1.bunnyVideoId === testBunnyGuid,
      `Lecture bunnyVideoId synchronized automatically: ${updatedLecture1.bunnyVideoId}`
    );
    assert(
      updatedLecture1.bunnyLibraryId === "763761",
      `Lecture bunnyLibraryId synchronized automatically: ${updatedLecture1.bunnyLibraryId}`
    );

    console.log("\n--- 4. LINK SUPPLEMENTARY PDF RESOURCE TO LECTURE 1.1 ---");
    const link2 = await linkAssetToLecture({
      assetId: pdfAsset.id,
      lectureId: lecture1.id,
      role: "ATTACHMENT_PDF",
      isDownloadable: true,
      studentVisibility: true,
      actorEmail: "tester@edclipse.local",
    });
    assert(Boolean(link2.id), "LectureAssociation record created for ATTACHMENT_PDF.");
    assert(link2.role === "ATTACHMENT_PDF", "Role verified as ATTACHMENT_PDF.");
    assert(link2.isDownloadable === true, "isDownloadable flag verified true.");

    // Verify Lecture 1.1 now has 2 distinct associations
    const associationsCount = await prisma.lectureAssociation.count({
      where: { lectureId: lecture1.id },
    });
    assert(associationsCount === 2, `Lecture 1.1 associations count is 2 (found: ${associationsCount}).`);

    // Verify primary video ID on lecture was NOT overwritten by PDF linking
    const recheckLecture1 = await prisma.lecture.findUnique({
      where: { id: lecture1.id },
    });
    assert(
      recheckLecture1.bunnyVideoId === testBunnyGuid,
      "Lecture bunnyVideoId preserved despite linking supplementary PDF."
    );

    console.log("\n--- 5. DECOUPLING INVARIANT: FOLDER ACTIONS PRESERVE CURRICULUM LINKS ---");
    // Create a new folder and move the folder or check placements
    const folder2 = await createFolder({
      workspaceId: ws.id,
      name: `Archived Assets ${timestamp}`,
    });
    
    // Unlink asset from initial folder
    await prisma.assetPlacement.deleteMany({
      where: { folderId: folder.id, assetId: videoAsset.id },
    });
    // Add placement to new folder
    await prisma.assetPlacement.create({
      data: { folderId: folder2.id, assetId: videoAsset.id },
    });

    // Check lecture association is completely untouched
    const preservedLink = await prisma.lectureAssociation.findUnique({
      where: {
        lectureId_assetId: { lectureId: lecture1.id, assetId: videoAsset.id },
      },
    });
    assert(
      Boolean(preservedLink),
      "Decoupling verified: changing asset folder placement did not modify or remove lecture syllabus linkage."
    );

    console.log("\n--- 6. MULTI-LECTURE LINKING (ONE ASSET -> MULTIPLE LECTURES) ---");
    // Link the same PDF to Lecture 1.2 as supplementary note
    const multiLink = await linkAssetToLecture({
      assetId: pdfAsset.id,
      lectureId: lecture2.id,
      role: "NOTE",
      isDownloadable: true,
      studentVisibility: true,
    });
    assert(Boolean(multiLink.id), "Asset successfully linked to a second distinct lecture.");

    const pdfTotalLinks = await prisma.lectureAssociation.count({
      where: { assetId: pdfAsset.id },
    });
    assert(pdfTotalLinks === 2, `PDF asset is linked to 2 syllabus lectures (verified: ${pdfTotalLinks}).`);

    console.log("\n--- 7. SAFE UNLINKING FROM LECTURE ---");
    // Unlink video from Lecture 1.1
    const unlinkRes = await unlinkAssetFromLecture(videoAsset.id, lecture1.id, "tester@edclipse.local");
    assert(unlinkRes.success === true, "unlinkAssetFromLecture returned success.");

    // Verify lectureAssociation was removed
    const remainingLink = await prisma.lectureAssociation.findUnique({
      where: {
        lectureId_assetId: { lectureId: lecture1.id, assetId: videoAsset.id },
      },
    });
    assert(remainingLink === null, "LectureAssociation deleted for unlinked video.");

    // Verify lecture bunnyVideoId was cleared
    const clearedLecture1 = await prisma.lecture.findUnique({
      where: { id: lecture1.id },
    });
    assert(clearedLecture1.bunnyVideoId === null, "Lecture bunnyVideoId cleared after unlinking primary video.");

    // Verify the video asset itself still exists in workspace
    const survivingAsset = await prisma.asset.findUnique({
      where: { id: videoAsset.id },
    });
    assert(Boolean(survivingAsset && !survivingAsset.isDeleted), "Underlying video asset safely preserved in workspace library.");

    // Verify PDF link to Lecture 1.1 still exists
    const survivingPdfLink1 = await prisma.lectureAssociation.findUnique({
      where: {
        lectureId_assetId: { lectureId: lecture1.id, assetId: pdfAsset.id },
      },
    });
    assert(Boolean(survivingPdfLink1), "PDF lecture link safely preserved on Lecture 1.1.");

    // Verify PDF link to Lecture 1.2 still exists
    const survivingPdfLink2 = await prisma.lectureAssociation.findUnique({
      where: {
        lectureId_assetId: { lectureId: lecture2.id, assetId: pdfAsset.id },
      },
    });
    assert(Boolean(survivingPdfLink2), "PDF lecture link safely preserved on Lecture 1.2.");

    console.log("\n--- 8. AUDIT LOGGING VERIFICATION ---");
    const auditLogs = await prisma.workspaceAuditEvent.findMany({
      where: {
        workspaceId: ws.id,
        entityId: videoAsset.id,
      },
      orderBy: { createdAt: "desc" },
    });
    const linkLog = auditLogs.find((a) => a.action === "LECTURE_LINK");
    const unlinkLog = auditLogs.find((a) => a.action === "LECTURE_UNLINK");
    assert(Boolean(linkLog), "Audit event LECTURE_LINK recorded in workspace audit trail.");
    assert(Boolean(unlinkLog), "Audit event LECTURE_UNLINK recorded in workspace audit trail.");

    // Clean up test course and hierarchy safely
    await prisma.lectureAssociation.deleteMany({
      where: {
        OR: [
          { lectureId: lecture1.id },
          { lectureId: lecture2.id },
          { assetId: videoAsset.id },
          { assetId: pdfAsset.id },
        ],
      },
    });
    await prisma.lecture.deleteMany({ where: { sectionId: section.id } });
    await prisma.section.deleteMany({ where: { courseId: course.id } });
    await prisma.course.delete({ where: { id: course.id } });

    console.log("\n===============================================================================");
    console.log(` ALL PHASE D3.4D CHECKS PASSED: ${passed}/${total} assertions successful!`);
    console.log("===============================================================================\n");
  } catch (err) {
    console.error("\nTEST SUITE FAILED:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runSuite();
