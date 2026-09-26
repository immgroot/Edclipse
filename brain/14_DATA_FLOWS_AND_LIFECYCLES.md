# Data Flows & System Lifecycles — EDCLIPSE

This document illustrates the end-to-end data flows, sequence lifecycles, and state transitions across **EDCLIPSE** ("Premium learning. Within reach.").

---

## 1. Student Registration, Verification & Free Tier Approval Flow

Approval transitions an applicant into the **Free Tier**. It does **not** grant a paid subscription or course allowance.

```mermaid
sequenceDiagram
    autonumber
    actor Student
    actor Admin
    participant Frontend as Edclipse UI
    participant AuthAPI as /api/auth/register
    participant VerifyAPI as /api/auth/verify-email
    participant UsersAPI as /api/admin/users/[id]
    participant DB as PostgreSQL (Neon)

    Student->>Frontend: Registers on /register
    Frontend->>AuthAPI: POST /api/auth/register
    AuthAPI->>DB: Create User (status: PENDING_VERIFICATION, membershipType: NONE, freeCourseAllowance: 0)
    AuthAPI->>DB: Create EmailVerificationToken (SHA-256 hashed)
    AuthAPI-->>Frontend: 200 OK + set edclipse_account_status_token
    Frontend-->>Student: Directs to /account-status

    Student->>Frontend: Clicks verification link in email
    Frontend->>VerifyAPI: GET /api/auth/verify-email?token=...
    VerifyAPI->>DB: Match hash, mark emailVerified=now(), status=PENDING
    VerifyAPI-->>Frontend: Redirect to /account-status?verified=true

    Admin->>Frontend: Reviews applicant in Admin Console (/admin/users)
    Admin->>UsersAPI: PATCH /api/admin/users/[id] { status: "ACTIVE" }
    UsersAPI->>DB: Update status=ACTIVE (Preserves Free Tier: membershipType=NONE, freeCourseAllowance=0)
    UsersAPI->>DB: Create AccountAction (APPROVE) & Notification
    UsersAPI-->>Frontend: 200 OK

    Student->>Frontend: Signs in on /login
    Frontend->>DB: Validates credentials, increments sessionVersion
    DB-->>Frontend: Issues edclipse_session cookie
    Frontend-->>Student: Redirects to / (Free Tier Dashboard)
```

---

## 2. One-Time 24-Hour Course Trial Flow

Every student is entitled to exactly **one lifetime 24-hour course trial**. The countdown begins on activation and cannot be reset or transferred.

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant CoursePage as /courses/[slug]
    participant TrialAPI as /api/courses/[slug]/trial
    participant AuthEngine as authorizeLessonAccess()
    participant DB as PostgreSQL (Neon)

    Student->>CoursePage: Views course details (Free Tier)
    CoursePage->>TrialAPI: POST /api/courses/[slug]/trial
    TrialAPI->>DB: Check user.trialUsed == false
    alt First-time trial eligible
        TrialAPI->>DB: Update user (trialUsed: true, trialCourseId: course.id, trialStartedAt: now(), trialExpiresAt: now() + 24h)
        TrialAPI->>DB: Create Enrollment (type: TRIAL, active: true)
        TrialAPI->>DB: Create AuditLog (COURSE_TRIAL_START) & Notification
        TrialAPI-->>CoursePage: 200 OK (Trial active, expires in 24h)
        CoursePage-->>Student: Access granted! "24-Hour Trial Active" badge displayed
    else Trial already used or expired
        TrialAPI-->>CoursePage: 400 Bad Request ("Trial already used")
    end

    Note over Student, AuthEngine: During 24 hours
    Student->>CoursePage: Streams lectures
    AuthEngine->>DB: Check now() < user.trialExpiresAt
    AuthEngine-->>Student: 206 Partial Content (Authorized)

    Note over Student, AuthEngine: After 24 hours expire
    Student->>CoursePage: Attempts streaming lecture
    AuthEngine->>DB: Checks trialExpiresAt (Expired)
    AuthEngine-->>Student: 403 Forbidden ("Trial expired - Enroll or Subscribe")
    Note over Student, DB: Student progress, notes, and bookmarks are 100% preserved
```

---

## 3. Single Active Session Collision Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant DeviceA as Work Computer
    participant DeviceB as Home Laptop
    participant Server as Next.js Server
    participant DB as PostgreSQL (Neon)

    Note over Student, DeviceA: Student logs in at Work
    Student->>DeviceA: Signs in on /login
    DeviceA->>Server: POST /api/auth/login
    Server->>DB: User sessionVersion increments (1 -> 2)
    Server-->>DeviceA: Cookie issued (sessionVersion: 2)

    Note over Student, DeviceB: Later, student logs in at Home
    Student->>DeviceB: Signs in on /login
    DeviceB->>Server: POST /api/auth/login
    Server->>DB: User sessionVersion increments (2 -> 3)
    Server-->>DeviceB: Cookie issued (sessionVersion: 3)

    Note over DeviceA: Device A checks session status
    DeviceA->>Server: GET /api/auth/session-status (Cookie v=2)
    Server->>DB: Look up user sessionVersion
    DB-->>Server: DB sessionVersion is 3
    Server-->>DeviceA: { valid: false, reason: "session_expired" }
    DeviceA-->>Student: Redirects to /login?reason=session_expired

    Note over DeviceB: Device B continues smoothly
    DeviceB->>Server: GET /api/video/[lectureId] (Cookie v=3)
    Server->>DB: Look up user sessionVersion
    DB-->>Server: DB sessionVersion is 3 (MATCH)
    Server-->>DeviceB: 206 Partial Content (Authorized Stream)
```

---

## 4. Paid Subscription, Allowance & Course Selection Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant Checkout as /checkout or /admin
    participant SubAPI as /api/subscriptions/purchase
    participant CoursePage as /courses/[slug]
    participant EnrollAPI as /api/courses/[slug]/enroll
    participant DB as PostgreSQL (Neon)

    Student->>Checkout: Purchases Welcome Offer ($5.99) with Wallet / Gateway
    Checkout->>SubAPI: POST /api/subscriptions/purchase
    SubAPI->>DB: Verify no active subscription (Anti-Stacking)
    SubAPI->>DB: Deduct wallet cents or record Payment (PURPOSE: SUBSCRIPTION_PURCHASE)
    SubAPI->>DB: Create SubscriptionPeriod (startedAt: now(), expiresAt: now()+45d, allowanceGranted: 5, allowanceRemaining: 5)
    SubAPI->>DB: Update User (membershipType: "SUBSCRIPTION", membershipExpiresAt: now()+45d, freeCourseAllowance: 5)
    SubAPI-->>Checkout: 200 OK (Subscription Activated)

    Student->>CoursePage: Clicks "Select Course with Subscription Allowance"
    CoursePage->>EnrollAPI: POST /api/courses/[slug]/enroll
    EnrollAPI->>DB: Check SubscriptionPeriod.allowanceRemaining > 0
    EnrollAPI->>DB: Create Enrollment (type: SUBSCRIPTION_ALLOWANCE, active: true)
    EnrollAPI->>DB: Decrement SubscriptionPeriod.allowanceRemaining (5 -> 4)
    EnrollAPI->>DB: Decrement User.freeCourseAllowance (5 -> 4)
    EnrollAPI-->>CoursePage: 200 OK (Course Enrolled)
```

---

## 5. Video Streaming Proxy & Dynamic Forensic Watermark Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant Player as VideoPlayer.tsx Wrapper
    participant Watermark as VideoWatermark.tsx
    participant Proxy as /api/video/[lectureId]
    participant Auth as authorizeLessonAccess()
    participant Storage as Google Drive / Cloud Provider

    Student->>Player: Opens lecture video (HTML5 custom player)
    Player->>Watermark: Mounts inside player wrapper container
    Watermark-->>Player: Displays "EDCLIPSE usr***@email.com • USR-8F21"
    Note over Watermark: Watermark randomly drifts position every 20-30s
    Student->>Player: Enters Fullscreen (containerRef.requestFullscreen)
    Note over Player, Watermark: Fullscreen covers wrapper; watermark & controls remain visible

    Player->>Proxy: GET /api/video/[id] (Range: bytes=0-1048576)
    Proxy->>Auth: Verify user session & entitlement (TRIAL, SUBSCRIPTION, PAID)
    Auth-->>Proxy: Authorized
    Proxy->>Storage: Upstream stream fetch with Range headers
    Storage-->>Proxy: 206 Partial Content binary chunks
    Proxy-->>Player: 206 Partial Content (Masked direct video URL)
```
