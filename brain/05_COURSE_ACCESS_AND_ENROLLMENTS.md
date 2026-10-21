# Course Access & Enrollment System — EDCLIPSE

This document details the course enrollment architecture, authoritative entitlement engine, the 5-course free allowance quota, slot consumption mechanics, and cross-application synchronization in **EDCLIPSE** ("Premium learning. Within reach.").

---

> [!IMPORTANT]
> **AUTHORITATIVE RECONCILIATION NOTICE (October 20, 2026; Reconciled October 21, 2026)**:
> Per founder decisions `DEC-002`, `DEC-003`, `DEC-004`, `DEC-028`, and `DEC-029` in [`brain/EDCLIPSE_DECISION_REGISTER.md`](EDCLIPSE_DECISION_REGISTER.md) and [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md):
> 1. **Legacy 5-Course Free Allowance Superseded**: The historical 5-free-course allowance (`freeCourseAllowance: 5`) described in Section 3 is **SUPERSEDED** by the **Starter Free Tier** (1 credit upon email verification, 1 credit per rolling 30-day cycle, strictly non-stacking).
> 2. **Fixed 1-Credit Cost Invariant**: Every credit-eligible course redemption costs **EXACTLY 1 CREDIT**. Variable course credit prices (e.g. 2, 3, 5 credits) are strictly prohibited.
> 3. **Manual Redemption Only**: Credit-based course unlocking is 100% manual. Automatic debiting or rollover into course access is strictly prohibited.
> 4. **Five Course Access Modes**: The platform supports `FREE`, `PAID`, `CREDIT_ONLY`, `PAID_OR_CREDITS`, and independent `MEMBERSHIP_INCLUDED`.
> 5. **30-Day Course Access on Credit Redemption (`DEC-028` / `OPEN-DEC-03`)**: Each course unlocked via credit redemption grants strictly **30 full days** from the redemption timestamp (`Enrollment.expiresAt = now + 30 days`), completely independent of when the learner's active membership cycle or subscription period ends. Learning progress, notes, and bookmarks remain 100% preserved post-expiry.
> 6. **Cash Purchases 100% Ad-Free (`DEC-029` / `OPEN-DEC-04`)**: Courses purchased directly via monetary payment (`enrollmentType: "PAID"`) are 100% ad-free during their valid access period, even on Starter accounts.
> 7. The historical mechanics below are preserved for architectural auditability. New engineering must conform to [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md).

---

## 1. Centralized Entitlement Engine (`getUserCourseEntitlements`)

To prevent inconsistencies across student catalog listings, user profile counters, and admin dashboards, all course access is derived from a canonical server helper:

```typescript
// src/lib/auth-server.ts
export async function getUserCourseEntitlements(userId: string): Promise<CourseEntitlementMap>
```

### 1.1 Entitlement Evaluation Rules
For any course `courseId`, an entitlement is considered **VALID & ACTIVE** if:
1. The user has an `Enrollment` record for that course where:
   - `status === "ACTIVE"`
   - AND (`isUnlimited === true` OR `expiresAt > now()`)
2. OR the user is an **ADMIN** (`user.role === "ADMIN"`), granting universal bypass access across all courses.

### 1.2 Cross-Endpoint Synchronization Matrix

| Endpoint / View | Entitlement Source | Attributes Exposed |
| :--- | :--- | :--- |
| **`/api/courses`** | `getUserCourseEntitlements(user.id)` | `isEnrolled: boolean`, `enrollmentType: string`, `expiresAt: Date \| null`, `isExpired: boolean` |
| **`/api/courses/[slug]`** | `authorizeCourseAccess(user.id, course.id)` | Masked vs unmasked video/embed URLs and attachments |
| **`/api/auth/me`** | `getUserCourseEntitlements(user.id)` | `enrolledCoursesCount`, `freeCoursesUsed`, `membershipStatus` |
| **`/account`** | `getUserCourseEntitlements(user.id)` | Detailed "My Courses" listing: course title, enrollment type, status badge, granted/expiration dates, real progress bar |
| **`/admin/users/[id]`** | Direct relation query + `Progress` | Enrollment type, grant date, expiration, `consumesFreeSlot`, live progress %, and revocation controls |

---

## 2. Enrollment Types & Quota Accounting

| `enrollmentType` | Initiated By | Consumes Free Slot | Default Duration |
| :--- | :--- | :--- | :--- |
| `FREE_COURSE` | Student self-enrollment | `false` | Course `accessDurationDays` (default 90) |
| `FREE_ALLOWANCE`| Student self-enrollment | `true` (1 Credit) | Strictly **30 full days** from redemption (`now + 30d`, `DEC-028`) |
| `PAID` | Payment verification | `false` | Course `accessDurationDays` (default 90; 100% ad-free, `DEC-029`) |
| `ADMIN_COMPLIMENTARY`| Admin manual grant | `false` | Custom days or Unlimited |
| `UNLIMITED` | Admin VIP grant | `false` | Unlimited (No expiry) |

> [!NOTE]
> **Implementation Note on `FREE_ALLOWANCE` (`DEC-028`)**: In the existing codebase, `src/app/api/courses/[slug]/enroll/route.ts` lines 266 and 279 currently set `expiresAt: activeSub.expiresAt`. During the upcoming business logic implementation phase, this must be updated to `expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)` so that credit-redeemed courses grant 30 full days regardless of membership cycle boundaries.

---

## 3. The 5-Free-Course Allowance System (SUPERSEDED HISTORICAL SPECIFICATION)

> [!WARNING]
> **SUPERSEDED**: This 5-free-course allowance model was the initial platform prototype design. It has been formally **SUPERSEDED** by the Starter Tier 30-day 1-credit non-stacking model in [`brain/EDCLIPSE_MASTER_PRODUCT_PLAN.md`](EDCLIPSE_MASTER_PRODUCT_PLAN.md). It is preserved here strictly for historical and database migration auditability.

Every active student account originally received an allowance of **5 free courses** (`freeCourseAllowance: 5`).

### 3.1 Slot Consumption Accounting
Free slot utilization is calculated dynamically by counting active enrollments where `consumesFreeSlot === true`:
```typescript
const freeUsed = await prisma.enrollment.count({
  where: {
    userId: user.id,
    consumesFreeSlot: true,
    status: "ACTIVE",
  },
});

const remainingSlots = user.isUnlimitedFreeCourses
  ? Infinity
  : Math.max(0, user.freeCourseAllowance - freeUsed);
```

### 3.2 Enrollment Eligibility Rules
When a student attempts to enroll in a course via `POST /api/courses/[slug]/enroll`:
1. **Course Status**: Course must be `PUBLISHED`.
2. **Existing Enrollment**: If already enrolled with an active, unexpired enrollment, return `400 Bad Request` (`"Already enrolled"`).
3. **Globally Free Courses (`priceMinor === 0`)**:
   - Enrolls immediately under `FREE_COURSE`.
   - `consumesFreeSlot: false` (does **not** decrement the student's 5-slot quota).
4. **Priced Courses (`priceMinor > 0`)**:
   - If `freeUsed < user.freeCourseAllowance` (or `user.isUnlimitedFreeCourses === true`):
     - Enrolls under `FREE_ALLOWANCE`.
     - `consumesFreeSlot: true`.
     - Decrements available slots by 1.
   - If `freeUsed >= user.freeCourseAllowance`:
     - Enrollment is rejected with `403 Forbidden`:
       `{ error: "Free enrollment allowance reached (5 of 5 used). This course requires payment or administrator grant.", requiresPayment: true }`.

---

## 4. Administrator Complimentary Grants (No Quota Deduction)

When an administrator manually grants a student access to a course from `/admin/users/[id]`:
- The checkbox **"Consumes Free Slot"** is **unchecked by default**.
- The enrollment is created with `enrollmentType: "ADMIN_COMPLIMENTARY"` and `consumesFreeSlot: false`.
- The student gains full access to the course without losing any of their 5 free course slots.
- The action is logged to `AccountAction` with grant duration and metadata.

---

## 5. Revocation & Expiration

- When an enrollment expires:
  - Direct video streams (`/api/video/[lectureId]`), embeds (`/api/embed/[lectureId]`), and attachments (`/api/attachments/[id]`) return `403 Forbidden`.
  - The student's historical completed lecture progress, notes, and bookmarks remain preserved in the database.
- When an administrator revokes an enrollment:
  - Status is updated to `REVOKED`.
  - `consumesFreeSlot` is freed if previously consumed.
  - An `AccountAction` event is recorded.
