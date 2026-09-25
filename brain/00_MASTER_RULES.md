# Master System Rules & Invariants — VAULT LEARN

This document establishes the inviolable architectural, security, and operational rules of the **VAULT LEARN** private learning management platform. Every developer, agent, and operator working on this codebase must adhere strictly to these principles.

---

## 1. Core Platform Principles

1. **Strictly Private Learning Space**:
   - VAULT LEARN is not a public commercial LMS.
   - Public self-registration into an active learning session is strictly prohibited.
   - All newly registered accounts are created in a `PENDING` state and require explicit administrator approval before any course or media can be accessed.

2. **Zero-Trust Server-Side Authorization**:
   - The frontend is considered untrusted. Visual state hiding in React is not sufficient for access control.
   - Every protected API route (`/api/video/*`, `/api/embed/*`, `/api/attachments/*`, `/api/progress`, `/api/notes`, `/api/bookmarks`) must strictly verify user authentication, active account status, membership validity, and course entitlement on the server before serving content.

3. **Media URL Privacy & Obfuscation**:
   - Raw Google Drive URLs, upstream storage identifiers, and direct video file links must **NEVER** be exposed in client-facing JSON payloads to students.
   - Unenrolled students receive masked video and embed URLs (`null` or `"/api/courses/[slug]"`).
   - Enrolled students receive server-proxied endpoints (`/api/video/[lectureId]`, `/api/embed/[lectureId]`, `/api/attachments/[id]`).

4. **Single Active Session per Student**:
   - A student account is permitted exactly **ONE** concurrent active session.
   - If Student A logs in on Computer B, Computer A's active session is immediately invalidated.
   - Invalidated sessions receive `401 Unauthorized` with `SESSION_EXPIRED` and are redirected to `/login`.

5. **Permanent Data Preservation & Non-Destructive Migrations**:
   - The production PostgreSQL database (Neon) must never be reset, cleared, or dropped.
   - Existing course curriculums, sections, lectures, attachments, user notes, bookmarks, and student progress records must be preserved with 100% integrity.
   - Schema updates must use safe migration patterns (`prisma db push --accept-data-loss` only after verifying zero column drops).

6. **One-Way Progress Completion Invariant**:
   - Once a lecture is marked as completed by a student (`completed: true`), it **cannot** be reverted to incomplete.
   - Any progress save payload attempting to set `completed: false` for a completed lecture must preserve `completed: true`.

7. **Dual-Engine Video Player Preservation**:
   - For Google Drive lectures, students must have the option to switch between:
     1. **Google Cloud Player** (Engine A): Provides original Google cloud-transcoded 1080p, 720p, 480p, 360p quality selection and cloud subtitles.
     2. **Secure Custom HTML5 Player** (Engine B): Provides clean custom playback controls, WebVTT subtitle tracks, playback speed, and keyboard shortcuts.
   - Both engines must support full browser container expansion.

8. **Separation of Membership vs Course Entitlement**:
   - **Membership** controls general platform access and eligibility to use free course allowance slots. Default duration: 45 days.
   - **Course Entitlement** (`Enrollment`) controls access to specific courses. Course access can be free, allowance-based, paid, or complimentary admin grant.

9. **Free Course Quota Accounting**:
   - Standard students have an allowance of **5 free courses**.
   - Student self-enrollments in priced courses consume 1 free slot (`consumesFreeSlot: true`).
   - Admin complimentary overrides and verified paid enrollments do **NOT** consume the student's free quota (`consumesFreeSlot: false`).
