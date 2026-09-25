# Architecture Decision Records (ADRs) — VAULT LEARN

This document details the key architectural and design decisions, their rationale, trade-offs, and alternatives considered during the development of **VAULT LEARN**.

---

## ADR-001: Session Versioning over Redis for Single Active Session

- **Status**: Accepted
- **Context**: The platform requires strict enforcement of exactly one active login session per student. If a student logs in on a new device, previous devices must be immediately cut off.
- **Decision**: Introduce `sessionVersion: Int @default(1)` on the `User` model and embed `sessionVersion` inside the signed JWT cookie. When a new login occurs, `sessionVersion` is incremented. On every request, `user.sessionVersion === session.sessionVersion` is verified.
- **Rationale**:
  - Eliminates the need for an external Redis cache, reducing infrastructure complexity, operational failure points, and hosting costs.
  - 100% serverless compatible with Next.js on Vercel and Neon PostgreSQL.
  - Allows instantaneous administrator "Force Logout" by merely incrementing the integer.
- **Trade-offs**: Requires a single database lookup per authenticated request, which is already required to verify the user's active status and role.

---

## ADR-002: Separation of Platform Membership and Course Entitlements

- **Status**: Accepted
- **Context**: The platform has two distinct access concepts: general platform membership (time-limited or unlimited) and individual course enrollments (free, allowance, paid, complimentary).
- **Decision**: Maintain distinct models and fields:
  - `User.membershipType`, `membershipStartedAt`, `membershipExpiresAt` for platform-wide membership.
  - `Enrollment` model with `courseId`, `userId`, `enrollmentType`, `expiresAt`, `consumesFreeSlot` for course-specific entitlements.
- **Rationale**:
  - Allows an account to have platform access (e.g. 45 days) while individual courses can have their own 90-day access windows or permanent VIP status.
  - Enables administrators to grant complimentary course access without changing the user's membership tier.

---

## ADR-003: Dynamic Free Slot Accounting via `consumesFreeSlot`

- **Status**: Accepted
- **Context**: Students have a 5-free-course allowance. However, administrators need to grant complimentary courses or record paid courses without consuming the student's 5 free slots.
- **Decision**: Add `consumesFreeSlot: Boolean @default(true)` on `Enrollment`. Free slot usage is calculated dynamically via `count({ where: { userId, consumesFreeSlot: true, status: 'ACTIVE' } })`.
- **Rationale**:
  - Prevents state de-synchronization between counters and actual enrollment records.
  - Student self-enrollment sets `consumesFreeSlot: true`.
  - Admin complimentary grants and paid enrollments set `consumesFreeSlot: false`.

---

## ADR-004: Dual-Engine Video Player Preservation

- **Status**: Accepted
- **Context**: Google Drive video streams benefit from Google's cloud transcoding (1080p, 720p, 480p, 360p) and cloud subtitles, while custom HTML5 players provide custom WebVTT subtitle attachments, playback speed, and keyboard controls.
- **Decision**: Implement both engines in `VideoPlayer.tsx` (Google Cloud Player vs Secure Custom HTML5 Player) with a toggle button and container-level fullscreen expansion.
- **Rationale**:
  - Guarantees 100% video playback compatibility regardless of student network bandwidth or browser capabilities.
  - Preserves the original 1080p/720p/480p quality selection without running expensive real-time transcoders on the Next.js server.

---

## ADR-005: Neon PostgreSQL Zero-Destruction Migration Pattern

- **Status**: Accepted
- **Context**: The production database contains live courses, 142 lectures, and student progress records that must not be lost or reset.
- **Decision**: Avoid destructive resets (`prisma migrate reset`). Apply schema additions using non-destructive column defaults (`@default(...)`, optional relations) and safe migration scripts.
- **Rationale**:
  - 100% data preservation across schema evolutions.
  - Preserved existing users (`Administrator`, `Student Learner`, `Student 2`) and migrated them cleanly to the new email/password and membership model.

---

## ADR-006: Server-Side URL Masking over Client-Side Hiding

- **Status**: Accepted
- **Context**: Unenrolled students must not be able to inspect network requests or React state to discover direct video streams or attachments.
- **Decision**: In `/api/courses/[slug]`, the server evaluates entitlement and sets `videoUrl: null`, `embedUrl: "/courses/[slug]"`, and strips attachment URLs when `isEnrolled` is false.
- **Rationale**:
  - Prevents tech-savvy users from extracting video links via browser developer tools.
  - Forces all video streaming through authenticated, entitlement-checked proxy endpoints.

---

## ADR-007: Permanent One-Way Progress Completion Invariant

- **Status**: Accepted
- **Context**: Accidental clicks or client desynchronization should never erase a student's completed lecture status or reduce their course completion percentage.
- **Decision**: In `/api/progress`, once a lecture has `completed: true`, any incoming payload with `completed: false` is overridden to preserve `completed: true`.
- **Rationale**:
  - Protects student learning history and prevents accidental progress regression.
  - The UI visually switches the "Mark as Done" button to a permanent `✓ Completed` badge.

---

## ADR-008: Canonical Platform Membership State Machine and Transition Semantics

- **Status**: Accepted
- **Context**: The administrator user management view previously exhibited visual contradictions (e.g. badge showing `EXPIRED` while expiration date displayed `No expiry (Unlimited)`) and "Expire Now" failed when operating on unlimited accounts due to action mismatch (`EXPIRE` vs `EXPIRE_NOW`).
- **Decision**:
  1. Define a strict canonical state contract:
     - `UNLIMITED` + `null`: status `Permanent / Unlimited`, badge `UNLIMITED`, expiry `No expiry (Unlimited)`.
     - `NORMAL` + future date: status `Active`, badge `X DAYS LEFT`, expiry `MM/DD/YYYY`.
     - `NORMAL` + elapsed date: status `Expired / Inactive`, badge `EXPIRED`, expiry `MM/DD/YYYY`.
     - `NORMAL` + `null`: status `Expired / Inactive`, badge `EXPIRED`, expiry `Not set / Expired`.
  2. Implement atomic transition semantics in `/api/admin/users/[id]/membership`:
     - Both `EXPIRE` and `EXPIRE_NOW` are accepted and set `membershipType = "NORMAL"`, `membershipExpiresAt = now - 60s`.
     - Extending an unlimited or expired user computes base time from `now` and transitions them to `NORMAL` with the specified duration.
     - Setting a custom date converts `UNLIMITED` &rarr; `NORMAL` with end-of-day boundary handling.
  3. Ensure `/api/admin/users/[id]` returns both `membership` and `membershipDetails` containing `{ isActive, isUnlimited, daysRemaining }` calculated via the central authorization engine.
- **Rationale**:
  - Completely eliminates UI contradictions across all administrator and student views.
  - Eliminates unhandled action failures when administrators click "Expire Now".
  - Preserves platform stability and database integrity without schema changes.
