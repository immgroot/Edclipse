# Course Access & Enrollment System — VAULT LEARN

This document details the course enrollment architecture, entitlement rules, the 5-course free allowance quota, slot consumption mechanics, and enrollment lifecycles in **VAULT LEARN**.

---

## 1. Enrollment Overview

Course access is managed through the `Enrollment` database model. An active enrollment record establishes that a user has authorized access to view lectures, stream videos, download attachments, and record progress for that course.

### 1.1 Enrollment Types

| `enrollmentType` | Initiated By | Consumes Free Slot | Default Duration |
| :--- | :--- | :--- | :--- |
| `FREE_COURSE` | Student self-enrollment | `false` | Course `accessDurationDays` (default 90) |
| `FREE_ALLOWANCE`| Student self-enrollment | `true` | Course `accessDurationDays` (default 90) |
| `PAID` | Payment verification | `false` | Course `accessDurationDays` (default 90) |
| `ADMIN_COMPLIMENTARY`| Admin manual grant | `false` | Custom days or Unlimited |
| `UNLIMITED` | Admin VIP grant | `false` | Unlimited (No expiry) |

---

## 2. The 5-Free-Course Allowance System

Every active student account receives an allowance of **5 free courses** (`freeCourseAllowance: 5`).

### 2.1 Slot Consumption Accounting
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

### 2.2 Enrollment Eligibility Rules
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

## 3. Administrator Complimentary Grants (No Quota Deduction)

When an administrator manually grants a student access to a course from `/admin/users/[id]`:
- The checkbox **"Consumes Free Slot"** is **unchecked by default**.
- The enrollment is created with `enrollmentType: "ADMIN_COMPLIMENTARY"` and `consumesFreeSlot: false`.
- The student gains full access to the course without losing any of their 5 free course slots.

---

## 4. Revocation & Expiration

- An enrollment is considered valid if:
  - `status === "ACTIVE"`
  - `isUnlimited === true` OR `expiresAt > now()`
- If an enrollment expires, the student can no longer stream videos or access attachments, but their historical completed lecture progress, notes, and bookmarks remain preserved in the database.
