# EDCLIPSE 7.0 — PHASE 3.1E-1
# SECURE SUBTITLE MANAGEMENT IMPLEMENTATION REPORT

**Author:** Antigravity AI  
**Date:** October 14, 2026  
**Development Branch:** `feat/edclipse-7-0-phase-3-1-bunny-video-management`  
**Base Checkpoint:** `bc8bc8069878d54812ffe7b6bb06dac1cc79be0a`  
**Status:** Completed & Fully Verified (Production Build Clean, 55/55 Tests Passing)  

---

## 1. Executive Summary

Phase 3.1E-1 delivers a secure, production-grade WebVTT and SRT subtitle management system natively integrated into the Edclipse 7.0 Curriculum Manager. Authorized instructors and administrators can inspect, upload, edit, preview, and delete multi-language subtitle tracks directly for any Bunny Stream-backed lecture.

### Core Achievements:
1. **Direct Bunny Stream Caption Integration:**  
   Subtitles are managed authoritatively on Bunny Stream CDN (`POST /library/{libId}/videos/{videoId}/captions/{srclang}` and `DELETE /library/{libId}/videos/{videoId}/captions/{srclang}`). No redundant database tables were created for published tracks, eliminating database synchronization drift.
2. **Dual-Format Ingestion with Auto-Sanitization:**  
   Supports both standard WebVTT (`.vtt`) and SubRip (`.srt`) files up to 2 MB (10,000 cues). SRT files are seamlessly converted to valid WebVTT, timestamps normalized, BOM markers stripped, and all malicious HTML/script vectors sanitized while preserving semantic styling tags (`<b>`, `<i>`, `<u>`, `<c>`).
3. **Shared Bunny Video GUID Protection with HMAC-SHA256 Tokens:**  
   Bunny video assets can be linked across multiple course lectures. To prevent unintentional cross-lecture subtitle modifications, write and delete operations on shared GUIDs require explicit confirmation with an HMAC-SHA256 token that detects stale lecture states.
4. **RBAC 4.0 & Audit Trail Compliance:**  
   Restricted to staff holding `content.curriculum.subtitles.manage` (Founders, Co-Founders, Lead Instructors, Content Staff). All mutations and security violations trigger immutable audit events (`BUNNY_SUBTITLE_UPLOAD`, `BUNNY_SUBTITLE_DELETE`, `UNAUTHORIZED_ACCESS`).
5. **Interactive In-Browser Cue Editor:**  
   Staff can edit cue text and millisecond timestamps, search cues, add new cues, and preview changes with zero desktop software required.
6. **Strict Production Safety:**  
   Zero Git commits, pushes, merges, or production deployments. The production Bunny library (`763761`) was preserved completely untouched.

---

## 2. System Architecture & Data Flow

```
   ┌────────────────────────────────────────────────────────────┐
   │                    Curriculum Manager UI                   │
   │               (src/app/admin/content/page.tsx)             │
   └─────────────────────────────┬──────────────────────────────┘
                                 │ Opens Subtitles Modal
                                 ▼
   ┌────────────────────────────────────────────────────────────┐
   │                 LectureSubtitlesModal.tsx                  │
   │  - Track list & language selector                          │
   │  - SRT/VTT file drag-and-drop ingestion                    │
   │  - Interactive timestamp and cue text editor               │
   └───────────────┬────────────────────────────┬───────────────┘
                   │ (GET / POST / DELETE)      │ Shared GUID Warning
                   ▼                            ▼
   ┌───────────────────────────────┐ ┌──────────────────────────┐
   │ /api/admin/curriculum/        │ │ SharedBunnyGuidModal.tsx │
   │ lectures/[id]/subtitles       │ │ - Lists affected lectures│
   │                               │ │ - Requires explicit token│
   └───────────────┬───────────────┘ └──────────────────────────┘
                   │
         ┌─────────┴─────────┐
         ▼                   ▼
┌──────────────────┐ ┌──────────────────────────────────────────┐
│ src/lib/         │ │ src/lib/bunny.ts                         │
│ subtitles.ts     │ │ - listBunnyCaptions(videoId)             │
│ - Parse VTT/SRT  │ │ - uploadBunnyCaption(videoId, lang, ...) │
│ - Sanitize XSS   │ │ - deleteBunnyCaption(videoId, lang)      │
│ - Validate ISO   │ └────────────────────┬─────────────────────┘
└──────────────────┘                      │
                                          ▼
                             ┌──────────────────────────┐
                             │  Bunny Stream CDN REST   │
                             │  - Video Captions Store  │
                             └──────────────────────────┘
```

---

## 3. Files Created and Modified

| File | Type | Description |
| :--- | :--- | :--- |
| `src/lib/subtitles.ts` | **New** | Subtitle parsing (VTT/SRT), timestamp math, HTML sanitizer, ISO 639 validation, label constraints, Base64 encoder. |
| `src/lib/bunny.ts` | **Modified** | Added Bunny Stream captions client functions (`listBunnyCaptions`, `uploadBunnyCaption`, `deleteBunnyCaption`, `fetchBunnyCaptionFile`). |
| `src/app/api/admin/curriculum/lectures/[id]/subtitles/route.ts` | **New** | Primary REST handler for GET (list/fetch), POST (upload/update), and DELETE (remove track). Enforces Next.js 15 route typing, RBAC 4.0, shared GUID checks, and audit logging. |
| `src/app/api/admin/curriculum/lectures/[id]/subtitles/[srclang]/route.ts` | **New** | Direct language route delegation wrapper (`/subtitles/[srclang]`). |
| `src/app/api/admin/lectures/[id]/subtitles/route.ts` | **New** | Compatibility alias route for legacy lecture API structure. |
| `src/components/admin/LectureSubtitlesModal.tsx` | **New** | Full-featured modal providing track management, drag-and-drop file upload, language dropdown, and full cue editor. |
| `src/components/admin/SharedBunnyGuidModal.tsx` | **New** | High-visibility warning dialog rendering all linked lectures sharing the Bunny GUID with HMAC confirmation workflow. |
| `src/app/admin/content/page.tsx` | **Modified** | Integrated Subtitle action buttons into the curriculum tree lecture rows and edit lecture dialog. |
| `scripts/test_edclipse_7_0_phase_3_1e1.ts` | **New** | Comprehensive 55-assertion automated integration test suite. |

---

## 4. Key Security Invariants & Protections

### 4.1 Subtitle Parsing & XSS Sanitization
- **Strict Content-Length & Cue Limits:** Subtitle files exceeding 2 MB or 10,000 cues are rejected before parsing to prevent regex denial of service (ReDoS) or memory exhaustion.
- **Markup Sanitization:** Removes `<script>`, `<iframe>`, `object`, `embed`, `on*` attributes, while permitting standard subtitle styling tags (`<b>`, `<i>`, `<u>`, `<c.color>`).
- **BOM Normalization:** Strips UTF-8 Byte Order Marks (`\uFEFF`) that cause player parsing failures in certain browsers.
- **SRT Timestamp Conversion:** Normalizes comma delimiters (`00:01:23,456`) to WebVTT dots (`00:01:23.456`).
- **Timestamp Ordering:** Validates that `startTime < endTime` for every cue and enforces non-negative timestamps.

### 4.2 Shared Bunny GUID Protection Token
Because lectures can reuse the same Bunny Video GUID, mutating a caption track on one lecture alters playback on all sibling lectures sharing that video.
- When an operation is attempted on a shared GUID without confirmation, the API halts with `409 Conflict` and error code `SHARED_BUNNY_GUID_CONFIRMATION_REQUIRED`.
- The server responds with the list of affected lecture IDs, lecture titles, course names, and a signed confirmation token:
  $$\text{HMAC-SHA256}(\text{appSecret}, \text{bunnyVideoId} + ":" + \text{sortedLectureIds})$$
- When the client resubmits with `confirmationToken`, the server re-queries the database. If the lecture associations changed in the interim, the token is rejected as `STALE_SHARED_CONFIRMATION` (409), requiring the operator to review the current affected list.

### 4.3 Asset Deletion Isolation
- The deletion API calls Bunny's caption deletion endpoint (`DELETE /videos/{id}/captions/{srclang}`).
- It **never** invokes Bunny's video asset deletion endpoint (`DELETE /videos/{id}`), preventing catastrophic media loss.

### 4.4 Next.js 15 Route Invariant Compliance
In Next.js 15, route handler parameters are provided asynchronously:
```typescript
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // ...
}
```
All Phase 3.1E-1 routes adhere strictly to this pattern, ensuring clean compilation without runtime exceptions.

---

## 5. Verification & Test Results

### 5.1 Automated Integration Test Suite (`scripts/test_edclipse_7_0_phase_3_1e1.ts`)
Executed with command:
```bash
cmd /c "npx tsx scripts/test_edclipse_7_0_phase_3_1e1.ts"
```
**Results:** **55 passed / 0 failed (100% success)**

- **Section 1: Subtitle Format Parsing & Sanitization (26 tests)**
  - WebVTT parsing, cue extraction, timestamp calculations
  - SRT parsing & automatic comma-to-dot conversion
  - Arabic (RTL) and Chinese (CJK) UTF-8 preservation
  - XSS payload stripping (`<script>`, `<iframe>`) with legitimate tag preservation
  - UTF-8 BOM (`\uFEFF`) normalization
  - Malformed and negative timestamp detection
  - 2 MB payload boundary enforcement
  - ISO 639-1 / 639-2 / BCP-47 language validation
  - 50-character track label constraints
  - Base64 encoding/decoding parity
- **Section 2: Bunny Client Invariants (5 tests)**
  - GUID validation and malformed GUID rejection for list/upload/delete
- **Section 3: API Route Integration & Security Controls (24 tests)**
  - Student role rejection (`403 Forbidden`)
  - Founder & Lead Instructor authorization (`200 OK`)
  - Shared GUID multi-lecture detection
  - Single lecture bypass without confirmation token
  - Unconfirmed shared GUID upload rejection (`409 Conflict`)
  - Shared GUID HMAC confirmation token verification
  - Stale confirmation token rejection (`409 Conflict`)
  - Confirmed shared GUID upload and deletion
  - AuditLog recording for `BUNNY_SUBTITLE_UPLOAD`, `BUNNY_SUBTITLE_DELETE`, and unauthorized attempts

### 5.2 TypeScript Compilation
Executed with command:
```bash
cmd /c "npx tsc --noEmit"
```
**Result:** **0 errors.**

### 5.3 Next.js Production Build
Executed with command:
```bash
cmd /c "npm run build"
```
**Result:** **Exit code 0.** All routes, middleware, and pages compiled and bundled successfully.

---

## 6. Scope Boundaries & Out of Scope Elements

In strict adherence to the Phase 3.1E-1 directives:
- **Windows Desktop AI Worker:** Out of scope for Phase 3.1E-1 (deferred to Phase 3.1E-2 / 3.1E-3).
- **Faster-Whisper / PyTorch / CUDA:** Zero external Python dependencies introduced.
- **Distributed Job Queue:** Background queue tables (`SubtitleJob`) deferred to Phase 3.1E-2.
- **Production Git Mutations:** Zero commits, pushes, merges, or production deployments executed.

---

## 7. Conclusion & Next Steps

Phase 3.1E-1 is complete, hardened, and verified against all functional and security requirements. Edclipse 7.0 now possesses an enterprise-grade subtitle management subsystem ready for production use and ready to receive local AI worker transcripts in Phase 3.1E-2.
