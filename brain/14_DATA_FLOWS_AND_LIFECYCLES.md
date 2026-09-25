# Data Flows & System Lifecycles — VAULT LEARN

This document illustrates the end-to-end data flows, sequence lifecycles, and state transitions across **VAULT LEARN**.

---

## 1. Student Registration & Admin Approval Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student
    actor Admin
    participant Frontend
    participant AuthAPI as /api/auth/register
    participant UsersAPI as /api/admin/users
    participant DB as PostgreSQL (Neon)

    Student->>Frontend: Enters Name, Email, Password on /register
    Frontend->>AuthAPI: POST /api/auth/register
    AuthAPI->>DB: bcrypt.hash(password) & create User (status: PENDING)
    AuthAPI-->>Frontend: 200 OK (Registration received)
    Frontend-->>Student: Redirects to /pending-approval

    Note over Student: Student attempts login prematurely
    Student->>Frontend: Signs in on /login
    Frontend->>DB: Checks credentials
    DB-->>Frontend: Status == PENDING
    Frontend-->>Student: 403 Forbidden ("Pending approval")

    Note over Admin: Admin reviews pending requests
    Admin->>Frontend: Navigates to /admin/users (Pending tab)
    Frontend->>UsersAPI: GET /api/admin/users?status=PENDING
    UsersAPI-->>Frontend: Returns pending learners list
    Admin->>Frontend: Clicks "Approve"
    Frontend->>UsersAPI: PATCH /api/admin/users/[id] (status: ACTIVE)
    UsersAPI->>DB: Updates status=ACTIVE, membershipExpiresAt=now()+45d
    UsersAPI-->>Frontend: 200 OK

    Note over Student: Student can now sign in
    Student->>Frontend: Signs in on /login
    Frontend->>DB: Validates password, increments sessionVersion
    DB-->>Frontend: Cookie issued (vault_session)
    Frontend-->>Student: Redirects to / (My Learning)
```

---

## 2. Single Active Session Collision Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant ComputerA as Computer A (Work)
    participant ComputerB as Computer B (Home)
    participant Server as Next.js Server
    participant DB as PostgreSQL (Neon)

    Note over Student, ComputerA: Student logs in at Work
    Student->>ComputerA: Signs in on /login
    ComputerA->>Server: POST /api/auth/login
    Server->>DB: User sessionVersion increments (1 -> 2)
    Server-->>ComputerA: Cookie issued (sessionVersion: 2)

    Note over Student, ComputerB: Later, student logs in at Home
    Student->>ComputerB: Signs in on /login
    ComputerB->>Server: POST /api/auth/login
    Server->>DB: User sessionVersion increments (2 -> 3)
    Server-->>ComputerB: Cookie issued (sessionVersion: 3)

    Note over ComputerA: Computer A attempts a request
    ComputerA->>Server: GET /api/video/[lectureId] (Cookie v=2)
    Server->>DB: Look up user sessionVersion
    DB-->>Server: DB sessionVersion is 3
    Server-->>ComputerA: 401 Unauthorized (SESSION_EXPIRED)
    ComputerA-->>Student: Session expired. Redirect to /login.

    Note over ComputerB: Computer B continues learning smoothly
    ComputerB->>Server: GET /api/video/[lectureId] (Cookie v=3)
    Server->>DB: Look up user sessionVersion
    DB-->>Server: DB sessionVersion is 3 (MATCH)
    Server-->>ComputerB: 206 Partial Content (Video Stream)
```

---

## 3. Course Enrollment & Quota Flow

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant Frontend as /courses/[slug]
    participant EnrollAPI as /api/courses/[slug]/enroll
    participant DB as PostgreSQL (Neon)

    Student->>Frontend: Clicks "Enroll with Free Allowance"
    Frontend->>EnrollAPI: POST /api/courses/[slug]/enroll
    EnrollAPI->>DB: Count active enrollments where consumesFreeSlot == true
    DB-->>EnrollAPI: Count is 4 (out of 5 allowed)
    
    alt Free slots available (< 5)
        EnrollAPI->>DB: Create Enrollment (type: FREE_ALLOWANCE, consumesFreeSlot: true, expiresAt: now()+90d)
        EnrollAPI->>DB: Create AuditLog (COURSE_ENROLL_FREE)
        EnrollAPI-->>Frontend: 200 OK (Enrolled)
        Frontend-->>Student: Enrolled successfully! Redirects to course.
    else Free slots exhausted (>= 5)
        EnrollAPI-->>Frontend: 403 Forbidden (Quota reached)
        Frontend-->>Student: "5 of 5 free courses used. Paid enrollment required."
    end
```

---

## 4. Video Streaming Proxy Flow (HTTP Range Seeking)

```mermaid
sequenceDiagram
    autonumber
    actor Student
    participant Browser as HTML5 Video Element
    participant Proxy as /api/video/[lectureId]
    participant Auth as Auth Server Engine
    participant GDrive as Google Drive Storage

    Browser->>Proxy: GET /api/video/[id] (Range: bytes=0-1048576)
    Proxy->>Auth: requireActiveUser() & checkLectureEntitlement()
    Auth-->>Proxy: Authorized (User is enrolled)
    Proxy->>GDrive: GET /download?id=FILE_ID (Range: bytes=0-1048576)
    GDrive-->>Proxy: 206 Partial Content (Binary chunks)
    Proxy-->>Browser: 206 Partial Content (Stream chunks)
```
