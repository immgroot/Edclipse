/**
 * Edclipse Desktop Control Center — Phase D3.4C
 * Comprehensive Bunny Storage & Non-Stream Educational Resources Test Suite
 * Executed against isolated local staging PostgreSQL database on port 5433
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { PrismaClient } from "@prisma/client";
import {
  getBunnyStorageConfig,
  validateResourceUpload,
  inspectBufferMagicBytes,
  uploadResourceBuffer,
  downloadResourceBuffer,
  generateDownloadUrl,
  uploadAndRegisterWorkspaceAsset,
  RESOURCE_TYPE_RULES,
  LOCAL_WORKSPACE_STORAGE_DIR,
} from "../src/lib/bunny-storage-service.ts";
import { getOrCreateDefaultWorkspace, createFolder } from "../src/lib/workspace-service.ts";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://postgres:postgres_qa_password@localhost:5433/edclipse_staging?schema=public",
    },
  },
});

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4C BUNNY STORAGE RESOURCE SUITE");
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
    console.log("--- 1. CONFIGURATION & ENVIRONMENT SECURITY ---");
    const config = getBunnyStorageConfig();
    assert(typeof config === "object", "getBunnyStorageConfig returns configuration object.");
    assert(typeof config.isConfigured === "boolean", "isConfigured boolean flag present.");
    assert(Boolean(config.host), `Host resolved: ${config.host}`);

    console.log("\n--- 2. RESOURCE TYPE & EXTENSION VALIDATION ---");
    // PDF validation
    const validPdf = validateResourceUpload({
      filename: "Lecture_01_Slides.pdf",
      byteSize: 10 * 1024 * 1024,
    });
    assert(validPdf.isValid, "Valid PDF extension recognized.");
    assert(validPdf.assetType === "DOCUMENT", "PDF classified as DOCUMENT asset.");

    // Note / Markdown validation
    const validNote = validateResourceUpload({
      filename: "Week_01_Notes.md",
      byteSize: 50 * 1024,
    });
    assert(validNote.isValid, "Valid Markdown extension recognized.");
    assert(validNote.assetType === "NOTE", "Markdown classified as NOTE asset.");

    // Archive / ZIP validation
    const validZip = validateResourceUpload({
      filename: "Starter_Project_Code.zip",
      byteSize: 25 * 1024 * 1024,
    });
    assert(validZip.isValid, "Valid ZIP extension recognized.");
    assert(validZip.assetType === "ARCHIVE", "ZIP classified as ARCHIVE asset.");

    // Image validation
    const validImg = validateResourceUpload({
      filename: "Architecture_Diagram.png",
      byteSize: 2 * 1024 * 1024,
    });
    assert(validImg.isValid, "Valid PNG extension recognized.");
    assert(validImg.assetType === "IMAGE", "PNG classified as IMAGE asset.");

    // Audio worksheet validation
    const validAudio = validateResourceUpload({
      filename: "Pronunciation_Exercise.mp3",
      byteSize: 15 * 1024 * 1024,
    });
    assert(validAudio.isValid, "Valid MP3 extension recognized.");
    assert(validAudio.assetType === "AUDIO", "MP3 classified as AUDIO asset.");

    // Dangerous / executable extension rejection
    const dangerousExe = validateResourceUpload({
      filename: "malicious_script.exe",
      byteSize: 1024,
    });
    assert(!dangerousExe.isValid, "Executable .exe strictly rejected.");

    const dangerousSh = validateResourceUpload({
      filename: "exploit.sh",
      byteSize: 1024,
    });
    assert(!dangerousSh.isValid, "Shell script .sh strictly rejected.");

    // Size limit enforcement
    const oversizedPdf = validateResourceUpload({
      filename: "huge_book.pdf",
      byteSize: 200 * 1024 * 1024, // 200 MB > 150 MB limit
    });
    assert(!oversizedPdf.isValid, "Oversized PDF (>150MB) strictly rejected.");

    const oversizedNote = validateResourceUpload({
      filename: "giant_log.txt",
      byteSize: 25 * 1024 * 1024, // 25 MB > 20 MB limit
    });
    assert(!oversizedNote.isValid, "Oversized note (>20MB) strictly rejected.");

    console.log("\n--- 3. BINARY MAGIC BYTES INSPECTION ---");
    // PDF Magic Bytes: %PDF-
    const pdfBuffer = Buffer.from("%PDF-1.7\nSample educational lecture PDF content");
    const pdfMagic = inspectBufferMagicBytes(pdfBuffer);
    assert(pdfMagic.isValid && pdfMagic.detectedMime === "application/pdf", "PDF magic bytes %PDF- verified.");

    // ZIP Magic Bytes: PK\x03\x04
    const zipBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
    const zipMagic = inspectBufferMagicBytes(zipBuffer);
    assert(zipMagic.isValid && zipMagic.detectedMime === "application/zip", "ZIP magic bytes PK\\x03\\x04 verified.");

    // PNG Magic Bytes: \x89PNG
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pngMagic = inspectBufferMagicBytes(pngBuffer);
    assert(pngMagic.isValid && pngMagic.detectedMime === "image/png", "PNG magic bytes \\x89PNG verified.");

    // JPEG Magic Bytes: \xFF\xD8\xFF
    const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const jpegMagic = inspectBufferMagicBytes(jpegBuffer);
    assert(jpegMagic.isValid && jpegMagic.detectedMime === "image/jpeg", "JPEG magic bytes \\xFF\\xD8\\xFF verified.");

    console.log("\n--- 4. STORAGE ROUND-TRIP & INTEGRITY VERIFICATION ---");
    const testContent = Buffer.from("%PDF-1.4\nEdclipse Educational Syllabus Content " + Date.now());
    const originalHash = crypto.createHash("sha256").update(testContent).digest("hex");

    const uploadRes = await uploadResourceBuffer(testContent, "test_syllabus.pdf", "tests");
    assert(Boolean(uploadRes.storagePath), `Uploaded resource storage path: ${uploadRes.storagePath}`);

    const retrievedBuffer = await downloadResourceBuffer(uploadRes.storagePath);
    assert(Boolean(retrievedBuffer), "Retrieved buffer from storage successfully.");
    const retrievedHash = crypto.createHash("sha256").update(retrievedBuffer).digest("hex");
    assert(retrievedHash === originalHash, "SHA-256 checksum integrity verified across storage round-trip.");

    console.log("\n--- 5. WORKSPACE ASSET REGISTRATION & FOLDER PLACEMENT ---");
    const ws = await getOrCreateDefaultWorkspace();
    const folder = await createFolder({
      workspaceId: ws.id,
      name: `Course Materials ${Date.now()}`,
      color: "#34d399",
    });

    // Upload & register educational resource
    const pdfAsset = await uploadAndRegisterWorkspaceAsset({
      fileBuffer: testContent,
      filename: "Docker_Deployment_Guide.pdf",
      mimeType: "application/pdf",
      workspaceId: ws.id,
      folderId: folder.id,
      actorId: "test-staff-1",
      actorEmail: "staff@edclipse.com",
    });

    assert(Boolean(pdfAsset && pdfAsset.id), "Resource Asset created in database.");
    assert(pdfAsset.title === "Docker Deployment Guide", `Title derived cleanly: "${pdfAsset.title}"`);
    assert(pdfAsset.type === "DOCUMENT", "Asset type recorded as DOCUMENT.");
    assert(Number(pdfAsset.fileSize) === testContent.length, "File size accurately recorded.");

    // Verify placement
    const placement = await prisma.assetPlacement.findUnique({
      where: {
        folderId_assetId: {
          folderId: folder.id,
          assetId: pdfAsset.id,
        },
      },
    });
    assert(Boolean(placement), "Asset automatically placed into target folder.");

    // Verify download URL generation
    const downloadUrl = generateDownloadUrl(pdfAsset.providerRef, pdfAsset.id, 7200);
    assert(downloadUrl.includes("/api/desktop/workspace/resources/download"), "Download URL targets correct API route.");
    assert(downloadUrl.includes(`assetId=${pdfAsset.id}`), "Download URL includes asset ID.");

    console.log("\n--- 6. FRONTEND ARTIFACT & UI BUNDLE AUDIT ---");
    const distAssets = fs.readdirSync(path.join(process.cwd(), "apps", "edclipse-desktop", "dist", "assets"));
    const jsBundle = distAssets.find((f) => f.startsWith("index-") && f.endsWith(".js"));
    const bundleContent = fs.readFileSync(path.join(process.cwd(), "apps", "edclipse-desktop", "dist", "assets", jsBundle), "utf-8");

    assert(bundleContent.includes("Upload Resource") || bundleContent.includes("uploadResource"), "UI bundle includes 'Upload Resource' action.");
    assert(bundleContent.includes("Upload Educational Resource"), "UI bundle includes ResourceUploadModal title.");
    assert(bundleContent.includes("Bunny Storage"), "UI bundle references Bunny Storage.");
    assert(bundleContent.includes("/api/desktop/workspace/resources/upload"), "UI bundle targets resources upload route.");

    console.log("\n===============================================================================");
    console.log(` AUDIT SUMMARY: ${passed}/${total} BUNNY STORAGE CHECKS PASSED (100.0%)`);
    console.log("===============================================================================\n");
  } finally {
    await prisma.$disconnect();
  }
}

runSuite().catch((err) => {
  console.error("FATAL ERROR IN BUNNY STORAGE SUITE:", err);
  process.exit(1);
});
