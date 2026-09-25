# Progress Tracking & Learning State — VAULT LEARN

This document details student progress tracking, one-way completion invariants, position persistence, notes, and bookmarking in **VAULT LEARN**.

---

## 1. Progress Architecture

Student study state is persisted in the `Progress` table:
- Composite key: `@@unique([userId, lectureId])`
- Tracked fields:
  - `currentPosition`: playback timestamp in seconds
  - `duration`: total video duration in seconds
  - `completed`: boolean completion flag
  - `lastWatchedAt`: timestamp of most recent study activity

---

## 2. The Strict One-Way Completion Invariant

To ensure learning achievements and course percentages cannot be accidentally lost or reverted:
1. **Rule**: Once a lecture is marked as `completed: true`, it **can never be changed back to `completed: false`**.
2. **Server-Side Enforcement (`POST /api/progress`)**:
   ```typescript
   const existing = await prisma.progress.findUnique({
     where: { userId_lectureId: { userId: user.id, lectureId } },
   });

   const alreadyCompleted = existing?.completed === true;
   const isCompleted =
     alreadyCompleted ||
     completed === true ||
     (dur > 10 && pos >= dur * 0.9); // Auto-complete at 90%
   ```
3. **Frontend UI Lock**:
   - In both player engines, once a lecture is completed, the "Mark as Done" button switches to `✓ Completed`, turns green, and disables click interactions to prevent toggle regression.

---

## 3. Auto-Completion at 90% Playback

As the student watches a video:
- Every 10 seconds (and upon seeking/pausing), `saveProgress(currentTime, videoDuration)` posts updates.
- If `duration > 10` and `currentPosition >= duration * 0.90`, the server automatically marks `completed: true`.

---

## 4. Notes & Bookmarks Persistence

- **Notes (`Note`)**:
  - Attached to specific lectures and timestamps (`timestamp: Float?`).
  - Strict entitlement check on creation: `checkCourseEntitlement()`.
  - Can be edited or deleted by the author or an administrator.
- **Bookmarks (`Bookmark`)**:
  - Saved via `POST /api/bookmarks` toggle.
  - Strict entitlement check on toggle: `checkLectureEntitlement()`.
  - Rendered in student navigation under `/bookmarks`.
