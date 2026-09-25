# Course Pricing & Paid Access System — VAULT LEARN

This document details course pricing, currency formatting, access duration settings, payment recording, and paid enrollment automation in **VAULT LEARN**.

---

## 1. Course Pricing Mechanics

### 1.1 Representation in Minor Currency Units
- Course prices are stored as integers representing cents (`priceMinor: Int @default(0)`).
  - Examples:
    - `$0.00` &rarr; `priceMinor: 0`
    - `$49.00` &rarr; `priceMinor: 4900`
    - `$129.50` &rarr; `priceMinor: 12950`
- Prevents floating-point rounding errors.
- Display helper: `(priceMinor / 100).toFixed(2)`

### 1.2 Access Duration Window
- Each course carries `accessDurationDays: Int @default(90)`.
- When a student enrolls (whether via free allowance or paid payment), the expiration date is set to:
  `expiresAt = now() + (accessDurationDays * 24 * 60 * 60 * 1000)`
- Administrators can customize this duration per course in `/admin/courses`.

---

## 2. Manual Payment Recording & Automatic Enrollment

In this private LMS, payments are verified manually by administrators (e.g., bank wire, cash, PayPal invoice, or external processor).

### 2.1 The `/api/admin/payments` Endpoint
When an administrator records a payment via `POST /api/admin/payments`:
```json
{
  "userId": "cmuf...",
  "courseId": "cmufdw65...",
  "amountMinor": 4900,
  "currency": "USD",
  "paymentMethod": "BANK_TRANSFER",
  "externalReference": "WIRE-948275",
  "notes": "Verified via banking portal",
  "grantAccess": true,
  "durationDays": 90
}
```

### 2.2 Automated Execution Steps:
1. **Create `Payment` Record**:
   - Status: `VERIFIED`
   - Verified by admin ID and timestamp.
2. **Auto-Create `Enrollment`**:
   - `enrollmentType: "PAID"`
   - `consumesFreeSlot: false` (**Free quota is NOT touched!**)
   - `status: "ACTIVE"`
   - `expiresAt: now() + 90 days`
   - `paymentId: payment.id`
3. **Audit Log Created**:
   - `PAYMENT_RECORD_AND_GRANT` action logged with transaction metadata.

---

## 3. Student Experience for Paid Courses

When a student views a course overview (`/courses/[slug]`):
- If `priceMinor > 0` and student has free allowance slots left:
  - Displays regular price `$49.00 (90 Days Access)`.
  - Prominent button: **"Enroll with Free Allowance (X slots left)"**.
- If `priceMinor > 0` and student has 0 free slots left:
  - Displays regular price `$49.00`.
  - Informative banner: **"Free course allowance exhausted (5/5 used). Please contact your administrator to purchase or unlock access."**
