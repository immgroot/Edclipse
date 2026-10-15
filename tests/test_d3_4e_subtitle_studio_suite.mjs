/**
 * Edclipse Desktop Control Center — Phase D3.4E
 * Comprehensive Subtitle Studio & Workspace Integration Test Suite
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
} from "../src/lib/workspace-service.ts";
import {
  RESOURCE_TYPE_RULES,
  validateResourceUpload,
  uploadResourceBuffer,
} from "../src/lib/bunny-storage-service.ts";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:postgres_qa_password@localhost:5433/edclipse_staging?schema=public",
    },
  },
});

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4E SUBTITLE STUDIO & WORKSPACE SUITE");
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

    console.log("--- 1. SUBTITLE FILE TYPE & MIME VALIDATION ---");
    assert(
      RESOURCE_TYPE_RULES.NOTE.extensions.includes(".vtt"),
      "WebVTT extension (.vtt) registered in NOTE resource rules."
    );
    assert(
      RESOURCE_TYPE_RULES.NOTE.extensions.includes(".srt"),
      "SubRip extension (.srt) registered in NOTE resource rules."
    );
    assert(
      RESOURCE_TYPE_RULES.NOTE.mimeTypes.includes("text/vtt"),
      "MIME type 'text/vtt' registered in NOTE rules."
    );
    assert(
      RESOURCE_TYPE_RULES.NOTE.mimeTypes.includes("application/x-subrip"),
      "MIME type 'application/x-subrip' registered in NOTE rules."
    );

    const vttValidation = validateResourceUpload({
      filename: "lecture_intro_captions.vtt",
      byteSize: 14200,
      mimeType: "text/vtt",
    });
    assert(vttValidation.isValid === true, "Valid WebVTT file passes validation.");
    assert(vttValidation.assetType === "NOTE", "WebVTT classified as NOTE asset type.");

    const srtValidation = validateResourceUpload({
      filename: "lecture_intro_captions.srt",
      byteSize: 18500,
      mimeType: "application/x-subrip",
    });
    assert(srtValidation.isValid === true, "Valid SRT file passes validation.");
    assert(srtValidation.assetType === "NOTE", "SRT classified as NOTE asset type.");

    console.log("\n--- 2. WEBVTT CONTENT STORAGE ROUND-TRIP ---");
    const sampleVttContent = `WEBVTT

1
00:00:00.000 --> 00:00:04.200
Welcome to this lecture on system architecture and decoupled course design.

2
00:00:04.250 --> 00:00:08.500
In this session, we will explore independent asset management.
`;
    const vttBuffer = Buffer.from(sampleVttContent, "utf8");
    const storageRes = await uploadResourceBuffer(vttBuffer, `test_${timestamp}_captions.vtt`, "subtitles");
    assert(Boolean(storageRes.storagePath), `WebVTT stored successfully: ${storageRes.storagePath}`);

    console.log("\n--- 3. WORKSPACE CANONICAL REGISTRATION & FOLDER PLACEMENT ---");
    const ws = await getOrCreateDefaultWorkspace();
    const folder = await createFolder({
      workspaceId: ws.id,
      name: `AI Subtitles Module ${timestamp}`,
    });

    // Create primary video asset
    const videoAsset = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: "System Decoupling Masterclass",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: `bunny-guid-${timestamp}`,
      providerLibraryId: "763761",
      mimeType: "video/mp4",
      fileSize: 85_000_000,
      durationSeconds: 940,
      folderId: folder.id,
      actorEmail: "tester@edclipse.local",
    });
    assert(Boolean(videoAsset.id), `Video asset registered in folder: ${videoAsset.id}`);

    // Register generated subtitle asset into same folder
    const subtitleAsset = await getOrCreateAssetAndPlace({
      workspaceId: ws.id,
      title: `${videoAsset.title} Subtitles (en)`,
      fileName: `test_${timestamp}_captions.vtt`,
      type: "NOTE",
      provider: "bunny_storage",
      providerRef: storageRes.storagePath,
      mimeType: "text/vtt",
      fileSize: vttBuffer.length,
      folderId: folder.id,
      actorEmail: "whisper_ai@edclipse.local",
    });
    assert(Boolean(subtitleAsset.id), `Subtitle asset registered in folder: ${subtitleAsset.id}`);
    assert(subtitleAsset.type === "NOTE", "Subtitle asset type confirmed as NOTE.");
    assert(subtitleAsset.fileSize === vttBuffer.length, "Subtitle asset size matches generated content.");

    console.log("\n--- 4. LINK SUBTITLES TO LECTURE & INVARIANT VERIFICATION ---");
    // Create test Course, Section, and Lecture
    const course = await prisma.course.create({
      data: {
        title: `QA Course D3.4E - ${timestamp}`,
        slug: `qa-course-d3-4e-${timestamp}`,
        description: "Test Course for D3.4E Subtitle Studio Integration",
      },
    });
    const section = await prisma.section.create({
      data: {
        title: "Section 1: AI Integration",
        courseId: course.id,
        sortOrder: 1,
      },
    });
    const lecture = await prisma.lecture.create({
      data: {
        title: "Lecture 1: Full System Overview",
        sectionId: section.id,
        sortOrder: 1,
        videoUrl: "",
      },
    });

    // Link video as PRIMARY_VIDEO
    await linkAssetToLecture({
      assetId: videoAsset.id,
      lectureId: lecture.id,
      role: "PRIMARY_VIDEO",
    });

    const lectureAfterVideo = await prisma.lecture.findUnique({ where: { id: lecture.id } });
    assert(
      lectureAfterVideo.bunnyVideoId === `bunny-guid-${timestamp}`,
      "Lecture primary bunnyVideoId established."
    );

    // Link subtitle asset as NOTE
    const subLink = await linkAssetToLecture({
      assetId: subtitleAsset.id,
      lectureId: lecture.id,
      role: "NOTE",
      isDownloadable: true,
      studentVisibility: true,
    });
    assert(Boolean(subLink.id), "Subtitle asset linked to lecture as NOTE role.");
    assert(subLink.role === "NOTE", "Role verified as NOTE.");
    assert(subLink.isDownloadable === true, "Subtitle isDownloadable verified true.");

    // Verify primary video ID was NOT altered by subtitle link
    const lectureAfterSub = await prisma.lecture.findUnique({ where: { id: lecture.id } });
    assert(
      lectureAfterSub.bunnyVideoId === `bunny-guid-${timestamp}`,
      "Lecture primary bunnyVideoId invariant preserved after subtitle link."
    );

    // Verify 2 distinct associations on lecture
    const assocCount = await prisma.lectureAssociation.count({ where: { lectureId: lecture.id } });
    assert(assocCount === 2, `Lecture has 2 associations (1 Video + 1 Subtitle Note). Found: ${assocCount}`);

    console.log("\n--- 5. FRONTEND DESKTOP BUNDLE INSPECTION ---");
    const distAssetsDir = path.resolve("apps/edclipse-desktop/dist/assets");
    assert(fs.existsSync(distAssetsDir), "Vite production bundle directory exists.");

    const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith(".js"));
    assert(jsFiles.length > 0, "Production JS chunk found.");

    const mainJsFile = jsFiles.find((f) => f.startsWith("index-")) || jsFiles[0];
    const bundleContent = fs.readFileSync(path.join(distAssetsDir, mainJsFile), "utf8");
    assert(
      bundleContent.includes("Save to Course Workspace") || bundleContent.includes("Save to Workspace"),
      "UI bundle includes 'Save to Course Workspace' action."
    );
    assert(
      bundleContent.includes("Workspace Video:") || bundleContent.includes("Course Workspace Linked"),
      "UI bundle includes workspace video context badge/banner."
    );
    assert(
      bundleContent.includes("Subtitle Studio") || bundleContent.includes("AI Subtitle Studio"),
      "UI bundle includes Subtitle Studio launcher triggers."
    );

    // Clean up test course safely
    await prisma.lectureAssociation.deleteMany({
      where: {
        OR: [
          { lectureId: lecture.id },
          { assetId: videoAsset.id },
          { assetId: subtitleAsset.id },
        ],
      },
    });
    await prisma.lecture.deleteMany({ where: { sectionId: section.id } });
    await prisma.section.deleteMany({ where: { courseId: course.id } });
    await prisma.course.delete({ where: { id: course.id } });

    console.log("\n===============================================================================");
    console.log(` ALL PHASE D3.4E CHECKS PASSED: ${passed}/${total} assertions successful!`);
    console.log("===============================================================================\n");
  } catch (err) {
    console.error("\nTEST SUITE FAILED:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runSuite();
