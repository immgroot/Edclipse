# Student Experience & Frontend Pages — VAULT LEARN

This document details the student-facing user interface, page routes, client components, and UX behaviors in **VAULT LEARN**.

---

## 1. Student Page Sitemap

| Route | Component | Purpose |
| :--- | :--- | :--- |
| `/login` | `src/app/login/page.tsx` | Email & password authentication with pending approval handling |
| `/register` | `src/app/register/page.tsx` | Account registration request form |
| `/pending-approval`| `src/app/pending-approval/page.tsx`| Explanatory waiting room with real-time status check |
| `/account` | `src/app/account/page.tsx` | Membership countdown, free quota stats, enrolled courses, password change |
| `/` | `src/app/page.tsx` | "My Learning" dashboard, hero resume banner, course catalog |
| `/courses/[slug]` | `src/app/courses/[slug]/page.tsx` | Course overview, syllabus, pricing, and free allowance enrollment |
| `/learn/[slug]/[id]`| `src/app/learn/[slug]/[lectureId]/page.tsx`| Dual-engine video player, notes tab, attachments, curriculum sidebar |
| `/bookmarks` | `src/app/bookmarks/page.tsx` | Saved lectures across all courses |
| `/notes` | `src/app/notes/page.tsx` | Timestamped personal study notes |

---

## 2. Key Pages & Features

### 2.1 Login (`/login`)
- Clean email and password inputs with password visibility toggle (`Eye`/`EyeOff`).
- Distinguishes between incorrect credentials, pending approval, and suspended accounts.
- Link to register request: `"Don't have an account? Request Access"`.

### 2.2 Pending Approval (`/pending-approval`)
- Amber-themed card with step-by-step explanation:
  1. Administrator receives request.
  2. Membership duration (45 days) and quota (5 courses) configured.
  3. Activation allows immediate login.
- **"Check Status"** button queries `/api/auth/me` and redirects automatically if approved.

### 2.3 Account Management (`/account`)
- Displays user name, email, account status (`ACTIVE`), and role.
- **Platform Membership Card**:
  - Days remaining countdown (e.g. `44 days remaining` or `Unlimited Access`).
  - Access expiration date.
- **Free Course Allowance Card**:
  - Slots used vs allowance (e.g. `1 / 5 used`).
  - Remaining slots indicator.
- **Enrolled Courses Grid**:
  - Cards for each enrolled course with expiration date and quick study link.
- **Security & Password Form**:
  - Input current password, new password, and confirm new password.
  - Submits to `POST /api/auth/change-password`.

### 2.4 My Learning Dashboard (`/`)
- Top membership notification banner with days remaining and quota summary.
- **"Continue Learning" Hero Card**:
  - Highlights most recently accessed course.
  - Shows progress bar, completed lectures count, and "Resume from MM:SS" button.
- **Course Catalog**:
  - Shows course thumbnail, title, category, lectures count, and duration.
  - If enrolled: green **"Enrolled"** badge and **"Continue"** button.
  - If unenrolled: pricing tag (e.g. `$49.00` or `Free`) and **"Enroll"** button.

### 2.5 Course Overview & Syllabus (`/courses/[slug]`)
- Expandable curriculum sections with duration and lecture counts.
- **If Enrolled**:
  - Top CTA displays **"Enrolled"** and **"Start Course"** / **"Continue Course"**.
  - All lectures link directly to the player.
- **If Unenrolled**:
  - CTA displays pricing and access duration (e.g. `$49.00 • 90 Days Access`).
  - Button: **"Enroll with Free Allowance (X slots left)"** or **"Enroll Free"**.
  - Lectures display **Locked** status with lock icon.
