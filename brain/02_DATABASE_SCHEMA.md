# Database Schema Specification — VAULT LEARN

This document details the relational data model for **VAULT LEARN**, implemented in Prisma ORM (`prisma/schema.prisma`) targeting PostgreSQL on Neon.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Enrollment : "has many"
    User ||--o{ Payment : "submits"
    User ||--o{ Progress : "records"
    User ||--o{ Note : "creates"
    User ||--o{ Bookmark : "saves"
    User ||--o{ AuditLog : "initiates/targets"

    Course ||--o{ Section : "contains"
    Course ||--o{ Enrollment : "enrolled in"
    Course ||--o{ Payment : "purchased via"
    Course ||--o{ Note : "notes taken on"
    Course ||--o{ Bookmark : "bookmarks within"

    Section ||--o{ Lecture : "contains"
    Lecture ||--o{ Attachment : "includes"
    Lecture ||--o{ Progress : "tracked by"
    Lecture ||--o{ Note : "annotated with"
    Lecture ||--o{ Bookmark : "saved as"
```

---

## 2. Models Specification

### 2.1 User
Represents a user account (Student or Administrator) in the private LMS.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique user identifier |
| `email` | `String` | `@unique` | User login email (case-insensitive) |
| `passwordHash`| `String` | `@default("")` | bcrypt salt and password hash |
| `name` | `String` | | Display name |
| `role` | `String` | `@default("STUDENT")` | `ADMIN` or `STUDENT` |
| `status` | `String` | `@default("PENDING")` | `PENDING`, `ACTIVE`, `SUSPENDED`, `REJECTED` |
| `sessionVersion` | `Int` | `@default(1)` | Incremented on login & force-logout to enforce single session |
| `mustChangePassword`| `Boolean` | `@default(false)` | Flag indicating password reset required |
| `lastLoginAt` | `DateTime?` | | Timestamp of last successful login |
| `membershipType` | `String` | `@default("NORMAL")` | `NORMAL` (time-limited) or `UNLIMITED` |
| `membershipStartedAt`| `DateTime?` | | Start of active membership |
| `membershipExpiresAt`| `DateTime?` | | Expiration timestamp (null for UNLIMITED) |
| `freeCourseAllowance`| `Int` | `@default(5)` | Number of free course slots (default 5) |
| `isUnlimitedFreeCourses` | `Boolean`| `@default(false)` | Flag bypassing free course slot consumption |
| `createdAt` | `DateTime` | `@default(now())` | Registration timestamp |
| `updatedAt` | `DateTime` | `@updatedAt` | Last modification timestamp |

### 2.2 Enrollment
Represents a user's entitlement to access a specific course.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique enrollment identifier |
| `userId` | `String` | | Foreign key to `User.id` |
| `courseId` | `String` | | Foreign key to `Course.id` |
| `enrollmentType` | `String` | `@default("FREE_ALLOWANCE")`| `FREE_COURSE`, `FREE_ALLOWANCE`, `ADMIN_COMPLIMENTARY`, `PAID`, `UNLIMITED` |
| `grantedAt` | `DateTime` | `@default(now())` | Timestamp access was granted |
| `expiresAt` | `DateTime?`| | Expiration date (null for unlimited/permanent) |
| `isUnlimited` | `Boolean` | `@default(false)` | True if access never expires |
| `status` | `String` | `@default("ACTIVE")` | `ACTIVE`, `EXPIRED`, `REVOKED` |
| `consumesFreeSlot` | `Boolean` | `@default(true)` | True if counted toward student's 5 free allowance |
| `paymentId` | `String?` | | Foreign key to `Payment.id` if paid |
| `grantedByAdminId`| `String?` | | Foreign key to admin `User.id` if manually granted |
| `notes` | `String?` | | Administrative notes / grant context |

*Unique constraint*: `@@unique([userId, courseId])` — exactly one enrollment record per user-course pair.

### 2.3 Course
Represents a structured learning course.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique course identifier |
| `title` | `String` | | Course title |
| `slug` | `String` | `@unique` | URL slug |
| `description` | `String?` | | Overview markdown description |
| `thumbnailUrl` | `String?` | | Cover image URL |
| `category` | `String?` | | Subject category tag |
| `tags` | `String?` | | Comma-separated search tags |
| `status` | `String` | `@default("DRAFT")` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `sortOrder` | `Int` | `@default(0)` | Catalog ordering index |
| `priceMinor` | `Int` | `@default(0)` | Price in cents (0 = free course) |
| `currency` | `String` | `@default("USD")` | ISO currency code |
| `accessDurationDays`| `Int`| `@default(90)` | Access window in days upon purchase/enrollment |

### 2.4 Payment
Represents an administrative or verified payment record for paid course access.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique payment identifier |
| `userId` | `String` | | User who made payment |
| `courseId` | `String?` | | Course purchased (optional) |
| `amountMinor` | `Int` | | Amount in cents |
| `currency` | `String` | `@default("USD")` | Currency code |
| `status` | `String` | `@default("VERIFIED")` | `PENDING`, `VERIFIED`, `FAILED`, `REFUNDED` |
| `paymentMethod`| `String` | `@default("MANUAL")` | `BANK_TRANSFER`, `CASH`, `PAYPAL`, `STRIPE`, etc. |
| `externalReference`| `String?`| | Wire / Transaction ID / Receipt number |
| `notes` | `String?` | | Verification notes |
| `verifiedAt` | `DateTime?`| | When payment was validated |
| `verifiedByAdminId`| `String?`| | Admin who verified payment |

### 2.5 Section, Lecture & Attachment
- **Section**: Curriculum unit containing lectures (`title`, `sortOrder`, `status`).
- **Lecture**: Individual learning session (`title`, `videoProvider`, `videoUrl`, `embedUrl`, `videoMetadata`, `duration`, `status`, `sortOrder`).
- **Attachment**: Lecture resources (`title`, `fileUrl`, `fileType`, `fileSize`, `storageType`).

### 2.6 Progress, Note, Bookmark & AuditLog
- **Progress**: `userId`, `lectureId`, `currentPosition`, `duration`, `completed`, `lastWatchedAt`. Unique on `[userId, lectureId]`.
- **Note**: `userId`, `lectureId`, `courseId`, `content`, `timestamp`.
- **Bookmark**: `userId`, `courseId`, `lectureId`. Unique on `[userId, lectureId]`.
- **AuditLog**: `action`, `userId`, `adminId`, `courseId`, `metadata`, `createdAt`.
