# EDCLIPSE SMART COURSE IMPORTER — ARCHITECTURE SPECIFICATION (PHASE D3.5)

**Document Version:** 1.0.0  
**Date:** 2026-10-15  
**Author:** Edclipse Desktop Engineering Team  
**Branch:** `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer`  

---

## 1. Objective & Architectural Scope

The **Smart Course Importer** is a native desktop capability designed to transform existing Windows course folders (containing nested sections, video files, subtitles, and supplementary documents) into structured, production-ready Edclipse courses with minimal manual effort.

Key requirements:
1. **Zero Unnecessary Cloud Re-uploads:** Deduplicate local videos against Bunny Stream Library 763761 (143 live production videos).
2. **Safe Local Standby for Non-Video Resources:** Keep non-video assets in local standby mode without attempting unapproved cloud storage uploads.
3. **Draft-Only Safety:** Always import courses into `DRAFT` status to prevent unintended publishing.
4. **Natural Alphanumeric Ordering:** Correctly sequence numbered chapters and lectures (e.g. Section 2 before Section 10).
5. **Mirrored Course Workspace:** Automatically create corresponding workspace folders, assets, and curriculum links in an ACID transaction.

---

## 2. Component Architecture

```mermaid
flowchart TD
    User["Staff User (Desktop)"] -->|Selects Folder| FolderPicker["Native Folder Picker (Rust/PowerShell)"]
    FolderPicker -->|Directory Path| RustScanner["scan_course_directory (Rust Tauri)"]
    RustScanner -->|Natural Sorting & Normalization| RawTree["Scanned Course Tree (JSON)"]
    RawTree -->|Load Preview| DesktopUI["SmartCourseImporterView (React)"]
    DesktopUI -->|Fetch 143 Videos| BunnyAPI["Bunny Stream Library 763761"]
    BunnyAPI -->|Video Catalog| Deduplicator["Fuzzy Title Matcher (TypeScript)"]
    Deduplicator -->|Matched GUIDs & Durations| PreviewGrid["Importer Preview & Review Table"]
    User -->|Approve & Import| BackendAPI["POST /api/desktop/courses/import (Next.js)"]
    BackendAPI -->|RBAC 4.0 Check| RBAC["requireDesktopStaff (content.curriculum.manage)"]
    RBAC -->|ACID Transaction| DB[("PostgreSQL Database (Prisma)")]
    DB --> CourseDraft["Course (DRAFT)"]
    DB --> SectionsLectures["Sections & Lectures"]
    DB --> WorkspaceHierarchy["Folders & Asset Placements"]
    DB --> CurriculumLinks["Lecture & Course Associations"]
    DB --> AuditTrail["Staff Desktop Audit Log"]
```

---

## 3. Directory Scanner & Natural Ordering Algorithm

### Problem Statement: The Lexical Sort Pitfall
Standard lexical sorting alphabetically places `10` before `2` because ASCII `'1'` < `'2'`. In an instructional curriculum, this breaks educational continuity (e.g., Section 10 appears before Section 2).

### Implementation (`natural_cmp` in Rust)
The native scanner tokenizes directory and file names into contiguous numeric and non-numeric chunks. Numeric chunks are parsed as unsigned 64-bit integers (`u64`) and compared numerically, while text segments are compared case-insensitively:

```rust
fn natural_cmp(a: &str, b: &str) -> Ordering {
    let a_chunks = tokenize_natural(a);
    let b_chunks = tokenize_natural(b);
    for (ca, cb) in a_chunks.iter().zip(b_chunks.iter()) {
        match (ca, cb) {
            (NaturalToken::Number(na), NaturalToken::Number(nb)) => match na.cmp(nb) {
                Ordering::Equal => continue,
                other => return other,
            },
            (NaturalToken::Text(ta), NaturalToken::Text(tb)) => {
                match ta.to_lowercase().cmp(&tb.to_lowercase()) {
                    Ordering::Equal => continue,
                    other => return other,
                }
            }
            (NaturalToken::Number(_), NaturalToken::Text(_)) => return Ordering::Less,
            (NaturalToken::Text(_), NaturalToken::Number(_)) => return Ordering::Greater,
        }
    }
    a_chunks.len().cmp(&b_chunks.len())
}
```

This guarantees correct ordering across patterns such as:
- `1-01 - Course Introduction`
- `1-02 - Setting up a Hacking Lab`
- `...`
- `1-10 - Network Hacking`
- `1-24 - Discovering Vulnerabilities`

### Display Title Cleaning (`clean_display_title`)
Raw folder and file names often contain numbering prefixes, delimiters, and file extensions. The scanner strips these artifacts for student-facing titles:
- `1-01 - Course Introduction` $\rightarrow$ `Course Introduction`
- `001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4` $\rightarrow$ `Teaser - Hacking Windows 11 & Accessing the Webcam`
- `02_Setting_Up_Kali.mkv` $\rightarrow$ `Setting Up Kali`

---

## 4. Deduplication Against Bunny Stream Library 763761

### Existing Production Assets
Bunny Stream Library `763761` currently contains 143 production video assets. Re-uploading videos that already exist wastes cloud bandwidth, incurs unnecessary transcoding costs, and duplicates media GUIDs.

### Deduplication Pipeline
1. When a scan finishes, the desktop client requests the existing video catalog from `/api/desktop/videos`.
2. For each local video file:
   - A normalized search token is generated: lowercase alphanumeric characters with common filler words removed.
   - Exact title match is checked first.
   - If not exact, normalized substring inclusion and word-overlap similarity are computed.
   - If a confident match ($\ge 85\%$ token overlap) is detected, the video is linked to the existing `bunnyVideoId` and existing duration.
3. The UI highlights matched videos with a green "Matched Bunny Video" badge, displaying the remote GUID and duration.
4. Staff can manually unlink, search, or override matches before committing the import.

---

## 5. Non-Video Safe Local Standby Mode

### Policy Compliance
Per Master Architectural Directive:
- **Zero Unconfigured Cloud Uploads:** No external storage provider or bucket is provisioned without explicit authorization.
- When non-video files (`.pdf`, `.srt`, `.txt`, `.zip`, `.docx`, images) are discovered, they are marked with provider `"local"` and reference `local://standby/<resource-name>`.
- The UI explicitly renders a **Standby Notice**:
  > *"Non-video files (PDFs, ZIPs, Docs) will be registered in Safe Local Standby mode. They will not be uploaded to cloud storage until an approved storage zone is configured."*

---

## 6. Mirrored Course Workspace & Atomic Transaction

When the user confirms the import:
1. **Course Record:** Created in `DRAFT` status with a unique, SEO-friendly slug.
2. **Sections & Lectures:** Created with deterministic `sortOrder` values mirroring the scanner order.
3. **Workspace Hierarchy:**
   - Course root folder: `Folder` with `depth = 1` and `path = "/{courseId}"`.
   - Section subfolders: `Folder` with `parentId = courseFolder.id`, `depth = 2`.
4. **Unified Asset Registrations:**
   - Linked Bunny videos: `Asset` (`type = "VIDEO"`, `provider = "bunny_stream"`).
   - Standby resources: `Asset` (`type = assetType`, `provider = "local"`).
5. **Asset Placements & Curriculum Links:**
   - `AssetPlacement`: Places each asset in its corresponding section folder.
   - `LectureAssociation`: Links video assets as `PRIMARY_VIDEO` and documents as `ATTACHMENT_PDF`.
   - `CourseAssociation`: Registers assets under the parent course.
6. **Audit Event:** Emits `STAFF_DESKTOP_COURSE_IMPORTED` with complete counts and device ID.

All operations execute inside a single Prisma `$transaction`. If any step fails, the entire import rolls back cleanly.
