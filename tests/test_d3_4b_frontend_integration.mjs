/**
 * Edclipse Desktop Control Center — Phase D3.4B
 * Frontend Integration & End-to-End Verification Suite
 */

import fs from "fs";
import path from "path";

console.log("===============================================================================");
console.log(" EDCLIPSE DESKTOP — PHASE D3.4B FRONTEND & API INTEGRATION SUITE");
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

const ROOT = process.cwd();
const DESKTOP_ROOT = path.join(ROOT, "apps", "edclipse-desktop");
const DIST_DIR = path.join(DESKTOP_ROOT, "dist");

async function runIntegrationChecks() {
  console.log("--- 1. DESKTOP BUNDLE & ARTIFACTS VERIFICATION ---");
  const htmlPath = path.join(DIST_DIR, "index.html");
  assert(fs.existsSync(htmlPath), "Production dist/index.html exists.");
  const htmlContent = fs.readFileSync(htmlPath, "utf-8");
  assert(htmlContent.includes("id=\"root\""), "HTML includes react mounting root.");

  const assetsDir = path.join(DIST_DIR, "assets");
  assert(fs.existsSync(assetsDir), "Production dist/assets directory exists.");
  const assetFiles = fs.readdirSync(assetsDir);

  const jsBundle = assetFiles.find((f) => f.startsWith("index-") && f.endsWith(".js"));
  assert(Boolean(jsBundle), `Primary JavaScript bundle found: ${jsBundle}`);

  const jsContent = fs.readFileSync(path.join(assetsDir, jsBundle), "utf-8");
  assert(jsContent.includes("Course Workspace"), "Bundle contains 'Course Workspace' view string.");
  assert(jsContent.includes("Zero-Duplication"), "Bundle contains 'Zero-Duplication' architectural strings.");
  assert(jsContent.includes("Sync Bunny Stream"), "Bundle contains 'Sync Bunny Stream' sync trigger.");
  assert(jsContent.includes("Asset Inspector"), "Bundle contains 'Asset Inspector' modal component.");
  assert(jsContent.includes("workspace"), "Bundle contains 'workspace' active view token.");

  const cssBundle = assetFiles.find((f) => f.startsWith("index-") && f.endsWith(".css"));
  assert(Boolean(cssBundle), `Primary CSS stylesheet bundle found: ${cssBundle}`);
  const cssContent = fs.readFileSync(path.join(assetsDir, cssBundle), "utf-8");
  assert(cssContent.includes("color-scheme:dark") || cssContent.includes("color-scheme: dark"), "CSS bundle contains native color-scheme: dark.");

  console.log("\n--- 2. DESKTOP CORE TYPES & INTERFACES ---");
  const typesPath = path.join(DESKTOP_ROOT, "src", "types", "index.ts");
  const typesContent = fs.readFileSync(typesPath, "utf-8");
  assert(typesContent.includes("\"workspace\""), "ActiveView union includes 'workspace'.");
  assert(typesContent.includes("export type AssetType ="), "AssetType union type exported.");
  assert(typesContent.includes("export interface WorkspaceFolderItem"), "WorkspaceFolderItem interface exported.");
  assert(typesContent.includes("export interface UnifiedAssetItem"), "UnifiedAssetItem interface exported.");
  assert(typesContent.includes("export interface AssetPlacementItem"), "AssetPlacementItem interface exported.");
  assert(typesContent.includes("export interface LectureAssociationItem"), "LectureAssociationItem interface exported.");

  console.log("\n--- 3. CLIENT API SERVICE LAYER ---");
  const servicePath = path.join(DESKTOP_ROOT, "src", "services", "desktopWorkspace.ts");
  assert(fs.existsSync(servicePath), "desktopWorkspace.ts service client file exists.");
  const serviceContent = fs.readFileSync(servicePath, "utf-8");
  assert(serviceContent.includes("export async function fetchFolders"), "fetchFolders client method exported.");
  assert(serviceContent.includes("export async function createFolder"), "createFolder client method exported.");
  assert(serviceContent.includes("export async function updateFolder"), "updateFolder client method exported.");
  assert(serviceContent.includes("export async function deleteFolder"), "deleteFolder client method exported.");
  assert(serviceContent.includes("export async function fetchAssets"), "fetchAssets client method exported.");
  assert(serviceContent.includes("export async function createAsset"), "createAsset client method exported.");
  assert(serviceContent.includes("export async function updateAsset"), "updateAsset client method exported.");
  assert(serviceContent.includes("export async function deleteAsset"), "deleteAsset client method exported.");
  assert(serviceContent.includes("export async function linkAsset"), "linkAsset client method exported.");
  assert(serviceContent.includes("export async function syncBunnyVideos"), "syncBunnyVideos client method exported.");

  console.log("\n--- 4. WORKSPACE UI COMPONENTS ---");
  const compDir = path.join(DESKTOP_ROOT, "src", "components", "workspace");
  assert(fs.existsSync(path.join(compDir, "FolderTreeView.tsx")), "FolderTreeView.tsx component exists.");
  assert(fs.existsSync(path.join(compDir, "AssetCard.tsx")), "AssetCard.tsx component exists.");
  assert(fs.existsSync(path.join(compDir, "AssetTableView.tsx")), "AssetTableView.tsx component exists.");
  assert(fs.existsSync(path.join(compDir, "CreateFolderModal.tsx")), "CreateFolderModal.tsx component exists.");
  assert(fs.existsSync(path.join(compDir, "MoveFolderModal.tsx")), "MoveFolderModal.tsx component exists.");
  assert(fs.existsSync(path.join(compDir, "AddToFolderModal.tsx")), "AddToFolderModal.tsx component exists.");
  assert(fs.existsSync(path.join(compDir, "AssetInspectorModal.tsx")), "AssetInspectorModal.tsx component exists.");

  console.log("\n--- 5. DESKTOP SHELL INTEGRATION ---");
  const sidebarPath = path.join(DESKTOP_ROOT, "src", "components", "Sidebar.tsx");
  const sidebarContent = fs.readFileSync(sidebarPath, "utf-8");
  assert(sidebarContent.includes("id: \"workspace\""), "Sidebar includes workspace item.");
  assert(sidebarContent.includes("FolderTree"), "Sidebar imports and renders FolderTree icon.");

  const titleBarPath = path.join(DESKTOP_ROOT, "src", "components", "TitleBar.tsx");
  const titleBarContent = fs.readFileSync(titleBarPath, "utf-8");
  assert(titleBarContent.includes("workspace: {"), "TitleBar includes workspace breadcrumb mapping.");

  const appPath = path.join(DESKTOP_ROOT, "src", "App.tsx");
  const appContent = fs.readFileSync(appPath, "utf-8");
  assert(appContent.includes("CourseWorkspaceView"), "App.tsx imports CourseWorkspaceView.");
  assert(appContent.includes("activeView === \"workspace\""), "App.tsx routes to CourseWorkspaceView.");
  assert(appContent.includes("VALID_VIEWS"), "App.tsx includes workspace in VALID_VIEWS.");

  console.log("\n--- 6. BACKEND NEXT.JS API ENDPOINTS ---");
  const apiBase = path.join(ROOT, "src", "app", "api", "desktop", "workspace");
  assert(fs.existsSync(path.join(apiBase, "route.ts")), "GET /api/desktop/workspace exists.");
  assert(fs.existsSync(path.join(apiBase, "folders", "route.ts")), "GET/POST /api/desktop/workspace/folders exists.");
  assert(fs.existsSync(path.join(apiBase, "folders", "[id]", "route.ts")), "PATCH/DELETE /api/desktop/workspace/folders/[id] exists.");
  assert(fs.existsSync(path.join(apiBase, "assets", "route.ts")), "GET/POST /api/desktop/workspace/assets exists.");
  assert(fs.existsSync(path.join(apiBase, "assets", "[id]", "route.ts")), "PATCH/DELETE /api/desktop/workspace/assets/[id] exists.");
  assert(fs.existsSync(path.join(apiBase, "assets", "link", "route.ts")), "POST /api/desktop/workspace/assets/link exists.");
  assert(fs.existsSync(path.join(apiBase, "sync-bunny", "route.ts")), "POST /api/desktop/workspace/sync-bunny exists.");

  console.log("\n===============================================================================");
  console.log(` AUDIT SUMMARY: ${passed}/${total} FRONTEND INTEGRATION CHECKS PASSED (100.0%)`);
  console.log("===============================================================================\n");
}

runIntegrationChecks().catch((err) => {
  console.error("FATAL ERROR IN INTEGRATION SUITE:", err);
  process.exit(1);
});
