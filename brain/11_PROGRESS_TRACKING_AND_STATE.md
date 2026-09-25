# Progress Tracking & Learning State — EDCLIPSE

This document details student progress tracking, one-way completion invariants, position persistence, notes, bookmarking, and scalable administrative progress analytics in **EDCLIPSE** ("Premium learning. Within reach.").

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

---

## 5. Scalable Administrative Progress Console (`/admin/progress`)

To accommodate hundreds or thousands of active learners without vertical sprawl or client memory crashes, the administrative progress system features a paginated architecture:

### 5.1 Server-Side Pagination & Filtering (`GET /api/admin/progress`)
- Query parameters:
  - `page`: 1-indexed page number (default 1)
  - `limit`: items per page (default 15, max 100)
  - `search`: case-insensitive substring search matching student name or email
  - `courseId`: filter by specific course
- Response structure:
  - `data`: Paginated list of student progress rows (student info, course title, total lectures, completed lectures, completion percentage, last activity).
  - `pagination`: `{ total, page, limit, totalPages }`.
  - `summary`: High-level aggregate metrics:
    - `totalStudents`: Total enrolled student population
    - `activeLearners7d`: Students with study activity in the last 7 days
    - `avgCompletionRate`: Platform-wide average progress percentage
    - `totalCompletedLectures`: Cumulative count of completed lectures

### 5.2 Lecture-by-Lecture Drill-Down Modal
- Clicking **"View Drilldown"** on any progress row invokes `/api/admin/progress?drillDownUserId=X&drillDownCourseId=Y`.
- The modal renders a detailed, section-by-section breakdown:
  - Section title and lecture order
  - Lecture completion status (`✓ Completed` badge or pending)
  - Watch time and total duration (`MM:SS / MM:SS`)
  - Notes count and bookmark flag
  - Exact `lastWatchedAt` timestamp
