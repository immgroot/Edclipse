# EDCLIPSE SMART COURSE IMPORTER — SECURITY & GOVERNANCE AUDIT (PHASE D3.5)

**Document Version:** 1.0.0  
**Date:** 2026-10-15  
**Author:** Edclipse Security & Architecture Team  
**Branch:** `feat/edclipse-desktop-d3-4-hotfix-d3-5-importer`  

---

## 1. Threat Model & Security Boundaries

The Smart Course Importer bridges untrusted local file systems on staff workstations with the production Edclipse course database and media infrastructure.

### Boundary Principles
1. **Zero-Secret Client:** The native desktop client never holds Bunny master API keys, Bunny Storage keys, or PostgreSQL database credentials. All mutations are performed via authenticated backend endpoints.
2. **Server-Authoritative RBAC 4.0:** The desktop frontend cannot authorize course creation. All permission evaluation is performed server-side by `requireDesktopStaff`.
3. **No Unapproved Cloud Uploads:** No external storage buckets or storage zones are created or billed. Non-video resources are kept in safe local standby mode.
4. **Draft-First Isolation:** All imported courses default to `DRAFT` status and zero price (`priceMinor = 0`). They cannot be purchased, enrolled in, or viewed by students until explicitly published through official curriculum management channels.

---

## 2. Server-Side RBAC 4.0 Authorization

### Endpoint Specification
`POST /api/desktop/courses/import`

### Capability Enforcement
```typescript
const auth = await requireDesktopStaff(req, "content.curriculum.manage");
if (!auth.authorized || !auth.user) {
  return NextResponse.json(
    { success: false, error: auth.error || "UNAUTHORIZED" },
    { status: auth.status || 401 }
  );
}
```

### Authorization Gates Checked
1. **Staff Session Validity:** Validates the bearer token signature, expiration, and user account status (`isStaff: true`).
2. **Device State:** Confirms the requesting device is registered and not revoked (`DeviceRegistration`).
3. **Canonical Capability:** Confirms the caller possesses `content.curriculum.manage` (or role ceiling override). If the caller is assigned a read-only role or has personal DENY overrides, the request is immediately aborted with `HTTP 403 FORBIDDEN`.
4. **Rate Limiting:** Protects the endpoint against brute-force payload floods using IP and token-based sliding-window rate limiters.

---

## 3. Data Integrity & Validation Rules

### Input Sanitization
- **Title Validation:** Course title must be non-empty, string-typed, and trimmed to $\le 200$ characters.
- **Slug Generation:** Generated via deterministic `slugify()`. If a slug collision occurs, sequential numerical suffixes are appended (`-1`, `-2`) to prevent duplicate key constraint violations.
- **Section & Lecture Structure:** Must contain at least one section. Each section must contain an array of lectures. All titles are sanitized.
- **Bunny Video ID Validation:** Video GUIDs are checked against format patterns (canonical UUID/GUID format) and validated to prevent arbitrary string injection.

### Transactional Atomicity
Course, sections, lectures, workspace folders, assets, and curriculum links are committed inside a single database transaction (`prisma.$transaction`). If any constraint fails (e.g. invalid parent folder ID or database connection timeout), the entire import is rolled back immediately, leaving zero orphaned records.

---

## 4. Local Standby Storage Governance

### Policy
Because no Bunny Storage zone has been provisioned for Phase D3.4/D3.5:
- Non-video resources (PDF, DOCX, ZIP, SRT) must **not** attempt network uploads to non-existent cloud endpoints.
- Assets are registered with `provider: "local"` and `providerRef: "local://standby/<resource-name>"`.
- The UI explicitly informs staff that resources remain local and require an approved cloud storage configuration before student delivery.
- No third-party network egress or cloud billing occurs.

---

## 5. Audit Logging & Non-Repudiation

Every successful course import automatically emits a tamper-evident audit log record:

```typescript
await createAuditLog({
  action: "STAFF_DESKTOP_COURSE_IMPORTED",
  userId: auth.user.id,
  adminId: auth.user.id,
  metadata: {
    courseId: result.course.id,
    courseTitle: result.course.title,
    slug: result.course.slug,
    sectionsCount: result.createdSectionsCount,
    lecturesCount: result.createdLecturesCount,
    videosLinked: result.linkedVideosCount,
    deviceId: auth.device?.id || null,
  },
});
```

This ensures complete traceability of which staff member and workstation generated course structures.

---

## 6. Verification Summary

| Security Gate | Status | Evidence |
|---|---|---|
| Server-Authoritative RBAC | **PASSED** | Enforces `content.curriculum.manage` via `requireDesktopStaff` |
| Zero Client Secrets | **PASSED** | Client only uses ephemeral session tokens; no master keys |
| Non-Video Standby Policy | **PASSED** | Local standby URI format enforced; 0 cloud storage calls |
| Transactional Rollback | **PASSED** | Wrapped in Prisma `$transaction` with zero orphan leak |
| Audit Trail Emitted | **PASSED** | Emits `STAFF_DESKTOP_COURSE_IMPORTED` with device telemetry |
| Draft-Only Isolation | **PASSED** | Hardcoded `status: "DRAFT"` preventing accidental student exposure |
