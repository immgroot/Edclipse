# Database Schema Specification — EDCLIPSE

This document details the relational data model for **EDCLIPSE** ("Premium learning. Within reach."), implemented in Prisma ORM (`prisma/schema.prisma`) targeting PostgreSQL on Neon.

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
    User ||--o{ EmailVerificationToken : "issued to"
    User ||--o{ AccountAction : "subject of"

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
| `status` | `String` | `@default("PENDING")` | `UNVERIFIED`, `PENDING`, `ACTIVE`, `SUSPENDED`, `REJECTED` |
| `emailVerifiedAt` | `DateTime?`| | Timestamp of email verification confirmation |
| `sessionVersion` | `Int` | `@default(1)` | Incremented on login & force-logout to enforce single session |
| `mustChangePassword`| `Boolean` | `@default(false)` | Flag indicating password reset required |
| `lastLoginAt` | `DateTime?` | | Timestamp of last successful login |
| `membershipType` | `String` | `@default("NORMAL")` | `NORMAL` (time-limited) or `UNLIMITED` |
| `membershipStartedAt`| `DateTime?` | | Start of active membership (starts strictly upon admin approval) |
| `membershipExpiresAt`| `DateTime?` | | Expiration timestamp (null for UNLIMITED) |
| `freeCourseAllowance`| `Int` | `@default(5)` | Number of free course slots (default 5) |
| `isUnlimitedFreeCourses` | `Boolean`| `@default(false)` | Flag bypassing free course slot consumption |
| `rejectionReason`| `String?` | | Mandatory reason logged upon rejection |
| `rejectedAt` | `DateTime?`| | Timestamp when application was rejected |
| `rejectedByAdminId` | `String?`| | Admin user ID who rejected the account |
| `suspensionReason`| `String?`| | Mandatory reason logged upon suspension |
| `suspendedAt` | `DateTime?`| | Timestamp when account was suspended |
| `suspendedByAdminId` | `String?`| | Admin user ID who suspended the account |
| `mfaEnabled` | `Boolean` | `@default(false)` | Two-factor authentication active flag |
| `mfaSecret` | `String?` | | RFC 6238 Base32-encoded TOTP secret |
| `mfaType` | `String?` | | Type of MFA (`TOTP`) |
| `createdAt` | `DateTime` | `@default(now())` | Registration timestamp |
| `updatedAt` | `DateTime` | `@updatedAt` | Last modification timestamp |

---

### 2.2 EmailVerificationToken
Secure, expiring single-use tokens for email confirmation.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique token identifier |
| `tokenHash` | `String` | `@unique` | SHA-256 hash of the 256-bit cryptographically secure random token |
| `userId` | `String` | | Foreign key to `User.id` |
| `email` | `String` | | Associated email address |
| `expiresAt` | `DateTime` | | Expiration timestamp (24 hours from creation) |
| `usedAt` | `DateTime?`| | Timestamp when consumed (single-use enforcement) |
| `createdAt` | `DateTime` | `@default(now())` | Issuance timestamp |

---

### 2.3 AccountAction
Comprehensive audit trail recording administrative and critical lifecycle mutations.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique action log identifier |
| `userId` | `String` | | Subject user ID |
| `adminId` | `String?` | | Admin user ID who performed action (null for system/user self-actions) |
| `action` | `String` | | `REGISTER`, `VERIFY_EMAIL`, `LOGIN`, `APPROVE`, `REJECT`, `RE_APPROVE`, `SUSPEND`, `REACTIVATE`, `MEMBERSHIP_EXTEND`, `PASSWORD_RESET`, etc. |
| `reason` | `String?` | | Structured reason for the action |
| `metadata` | `String?` | | JSON stringified metadata object |
| `ipAddress` | `String?` | | Client IP address |
| `userAgent` | `String?` | | Client user-agent string |
| `createdAt` | `DateTime` | `@default(now())` | Timestamp of action |

---

### 2.4 Enrollment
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

---

### 2.5 SiteSetting
Key-value store for global platform settings and feature toggles.

| Field | Type | Attributes | Description |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(cuid())` | Unique setting identifier |
| `key` | `String` | `@unique` | Unique configuration key (e.g. `videoWatermarkEnabled`) |
| `value` | `String` | | Configuration value as string/JSON |
| `description` | `String?` | | Human-readable setting description |
| `updatedAt` | `DateTime` | `@updatedAt` | Timestamp of last modification |

---

### 2.6 Course, Section, Lecture & Attachment
- **Course**: `id`, `title`, `slug`, `description`, `thumbnailUrl`, `category`, `tags`, `status`, `sortOrder`, `priceMinor`, `currency`, `accessDurationDays`.
- **Section**: `id`, `courseId`, `title`, `sortOrder`, `status`.
- **Lecture**: `id`, `sectionId`, `title`, `videoProvider`, `videoUrl`, `embedUrl`, `videoMetadata`, `duration`, `status`, `sortOrder`.
- **Attachment**: `id`, `lectureId`, `title`, `fileUrl`, `fileType`, `fileSize`, `storageType`.

---

### 2.7 Payment, Progress, Note, Bookmark & AuditLog
- **Payment**: `id`, `userId` (`String?`, nullable with `onDelete: SetNull` to safely preserve financial ledgers upon account deletion), `courseId` (`String?` with `onDelete: SetNull`), `amountMinor`, `currency`, `status`, `paymentMethod`, `externalReference`, `notes`, `verifiedAt`, `verifiedByAdminId`.
- **Progress**: `userId`, `lectureId`, `currentPosition`, `duration`, `completed`, `lastWatchedAt`. Unique on `[userId, lectureId]`. Deleted on account deletion.
- **Note**: `userId`, `lectureId`, `courseId`, `content`, `timestamp`. Deleted on account deletion.
- **Bookmark**: `userId`, `courseId`, `lectureId`. Unique on `[userId, lectureId]`. Deleted on account deletion.
- **AuditLog**: `action`, `userId` (`String?`), `adminId` (`String?`), `courseId`, `metadata` (JSON), `createdAt`. Preserved permanently with action `USER_DELETED_PERMANENTLY`.

---

### 2.8 Permanent Deletion Data Retention Matrix

| Model | On Account Deletion | Rationale |
| :--- | :--- | :--- |
| `User` | **Permanently Deleted** | Complete removal of student record. Frees email for fresh re-registration. |
| `Payment` | **Anonymized & Retained** (`userId: null`, notes set to `[Account Deleted - Anonymized Financial Record]`) | Preserves accounting integrity, platform revenue reconciliation, and historical financial logs without retaining personal identifying information (PII). |
| `AuditLog` | **Retained Permanently** (`userId: null`, metadata stores snapshot of deletion event) | Legal and administrative traceability of admin mutation. |
| `Progress` | **Permanently Deleted** | Student-owned learning state wiped. Re-registration starts with 0 progress. |
| `Note` | **Permanently Deleted** | Student-owned annotations wiped. |
| `Bookmark` | **Permanently Deleted** | Student-owned bookmarks wiped. |
| `Enrollment` | **Permanently Deleted** | Course access wiped. Re-registration starts with 0 enrollments. |
| `EmailVerificationToken` | **Permanently Deleted** | Authentication tokens wiped. |
| `AccountAction` | **Permanently Deleted** | Student lifecycle logs wiped. |

---

### 2.9 Subscriptions, Offers, Loyalty & Referrals

#### 2.9.1 Offer
Catalog-level subscription plans and promotions.
- `id`, `name`, `internalDescription`, `studentDescription`, `badge`, `status` (`ACTIVE`, `PAUSED`, `ARCHIVED`), `durationDays`, `baseAllowance`, `bonusAllowance`, `priceMinor`, `currency`, `bonusLoyaltyPoints`, `eligibility` (`ALL`, `FIRST_TIME_ONLY`, `RETURNING_ONLY`), `startDate`, `endDate`, `maxRedemptions`, `perUserLimit`, `redemptionCount`, timestamps.

#### 2.9.2 SubscriptionPeriod
Student-level active or past subscription instances capturing immutable benefit snapshots.
- `id`, `userId`, `offerId`, `status` (`ACTIVE`, `EXPIRED`, `CANCELLED`), `startedAt`, `expiresAt`, `cancelledAt`.
- **Immutable Snapshots**: `offerNameSnapshot`, `durationDaysSnapshot`, `baseAllowanceSnapshot`, `bonusAllowanceSnapshot`, `totalAllowanceSnapshot`, `priceSnapshot`, `currencySnapshot`.

#### 2.9.3 LoyaltyTransaction
Append-only points transaction ledger.
- `id`, `userId`, `pointsDelta`, `type` (`WELCOME_BONUS`, `REFERRAL_QUALIFIED`, `REWARD_REDEMPTION`, `SUBSCRIPTION_BONUS`, `ADMIN_ADJUSTMENT`), `source`, `sourceReferenceId`, `adminActorId`, `description`, `createdAt`.

#### 2.9.4 Referral
Tracks referral attribution and anti-abuse qualification status.
- `id`, `referrerId`, `referredUserId`, `referralCode`, `status` (`PENDING`, `QUALIFIED`, `REJECTED`), `pointsAwarded`, `qualifiedAt`, `qualificationReason`, `createdAt`.

#### 2.9.5 Reward
Redeemable reward items in the student loyalty catalog.
- `id`, `name`, `description`, `badge`, `costPoints`, `rewardType` (`FREE_SUBSCRIPTION`, `BONUS_COURSE_ALLOWANCE`), `value`, `status` (`ACTIVE`, `INACTIVE`), timestamps.

---

### 2.10 Platform Staff, Permissions, Support & Feature Control

#### 2.10.1 Super Admin Invariant & User Security Fields
- **Partial Unique Index**: `CREATE UNIQUE INDEX "unique_super_admin_idx" ON "User"("role") WHERE "role" = 'SUPER_ADMIN';` guarantees exactly one root owner at the database engine level.
- **User Extended Security Fields**:
  - `mfaRecoveryCodes`: JSON array of bcrypt-hashed single-use recovery codes.
  - `superAdminClaimedAt`: Timestamp of root owner claim completion.
  - `ownerClaimPendingEmail`: Unconfirmed real owner email during one-time migration.
  - `ownerClaimTokenHash`: Bcrypt hash of 6-digit email confirmation code.
  - `ownerClaimExpiresAt`: 15-minute expiration timestamp for claim OTP.

#### 2.10.2 RolePermission
Dynamic defaults per platform role (`PLATFORM_ADMIN`, `BILLING_ADMIN`, `SUPPORT_AGENT`).
- `id`, `role`, `permission`, `enabled`, `updatedAt`.
- Unique constraint: `@@unique([role, permission])`.

#### 2.10.3 StaffPermissionOverride
Staff-specific overrides with 3-state resolution (`ALLOW`, `DENY`, or row deletion for `DEFAULT`).
- `id`, `userId`, `permission`, `effect` (`ALLOW`, `DENY`), `reason`, `createdByAdminId`, `updatedAt`.
- Unique constraint: `@@unique([userId, permission])`.
- Invariant: Owner-only permissions can never be granted via overrides.

#### 2.10.4 PlatformInvitation
Cryptographic single-use invitations for lower staff tiers.
- `id`, `email`, `role` (NEVER `SUPER_ADMIN`), `tokenHash` (`@unique`), `note`, `invitedByAdminId`, `status` (`PENDING`, `ACCEPTED`, `REVOKED`), `expiresAt` (48 hours), `acceptedAt`, `acceptedByUserId`, timestamps.

#### 2.10.5 SupportConversation & SupportMessage
First-party support ticketing desk.
- **SupportConversation**: `id`, `userId`, `subject`, `category` (`ACCOUNT`, `COURSE_VIDEO`, `PAYMENT`, `WALLET`, `SUBSCRIPTION`, `TECHNICAL`, `OTHER`), `status` (`OPEN`, `WAITING_FOR_USER`, `WAITING_FOR_SUPPORT`, `RESOLVED`, `CLOSED`), `priority` (`LOW`, `NORMAL`, `HIGH`, `URGENT`), `assignedToStaffId`, `relatedOrderId`, `relatedPaymentId`, `relatedCourseId`, `resolvedAt`, `resolvedByStaffId`, timestamps.
- **SupportMessage**: `id`, `conversationId`, `senderId`, `senderType` (`USER`, `STAFF`), `body`, `isInternalNote`, `createdAt`.

#### 2.10.6 FeatureDefinition & FeatureOverride
Server-authoritative runtime feature flags and emergency circuit breakers.
- **FeatureDefinition**: `key` (`@id`), `name`, `description`, `enabled`, `isKillSwitch` (emergency circuit breaker), `killReason`, `updatedByAdminId`, `updatedAt`.
- **FeatureOverride**: `id`, `featureKey`, `userId`, `enabled`, `reason`, `expiresAt`, timestamps.
- Unique constraint: `@@unique([featureKey, userId])`.

---

### 2.11 Trusted Devices (30-Day MFA Trust)

#### 2.11.1 TrustedDevice
Represents a browser profile that has completed primary password + secondary TOTP verification and has been explicitly marked as trusted for 30 days.
- `id` (`cuid`, `@id`): Unique identifier for the trusted device record.
- `userId` (`String`): Foreign key referencing `User.id` (cascading delete).
- `tokenHash` (`String`, `@unique`): Deterministic SHA-256 hash of the 256-bit raw random token stored in the client's `edclipse_trusted_device` HttpOnly cookie.
- `deviceLabel` (`String`): Human-readable device string (e.g. "Chrome 122 on Windows 11").
- `browser` (`String?`): Detected client browser family and version.
- `operatingSystem` (`String?`): Detected client OS.
- `ipAddress` (`String?`): Client IP address recorded at creation/last verification.
- `userAgent` (`String?`): Raw User-Agent string.
- `createdAt` (`DateTime`, `@default(now())`): Creation timestamp.
- `expiresAt` (`DateTime`): Expiration timestamp (30 days from creation, non-sliding to prevent eternal bypass).
- `lastUsedAt` (`DateTime`, `@default(now())`): Timestamp of the most recent login where MFA was skipped using this trust token.
- `revokedAt` (`DateTime?`): Timestamp when trust was invalidated (user action or automated security event).
- `revokeReason` (`String?`): Reason code for invalidation (`USER_REVOKED`, `SECURITY_RESET`, `MFA_DISABLED`, `EXPIRED`).
- **Indexes**: `@@index([userId])`, `@@index([tokenHash])`, `@@index([userId, revokedAt, expiresAt])`.


