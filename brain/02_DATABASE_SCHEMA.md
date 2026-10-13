# Database Schema Specification — EDCLIPSE

This document details the relational data model for **EDCLIPSE** ("Premium learning. Within reach."), implemented in Prisma ORM (`prisma/schema.prisma`) targeting PostgreSQL 16 on Contabo Cloud VPS (Docker Compose).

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

---

### 2.12 Site Settings & Single Source of Truth

#### 2.12.1 SiteSetting
Global platform configuration managed via `/admin/settings` and consumed platform-wide.
- `id` (`String`, `@id`, `@default("default")`): Singleton configuration record identifier.
- `siteName` (`String`, `@default("Edclipse")`): Platform name.
- `siteDescription` (`String`): Platform description.
- `tagline` (`String`, `@default("Premium learning. Within reach.")`): Official branding tagline.
- `defaultPlaybackSpeed` (`Float`, `@default(1.0)`): Default video playback speed.
- `autoplayNext` (`Boolean`, `@default(true)`): Automatic lecture progression.
- `videoWatermarkEnabled` (`Boolean`, `@default(true)`): Global forensic watermark toggle.
- `discordSupportUrl` (`String?`): Support channel URL.
- `discordInviteUrl` (`String?`, `@default("https://discord.gg/edclipse")`): Official Discord invite link.
- `discordButtonLabel` (`String`, `@default("Join Discord")`): Action button label.
- `discordEnabled` (`Boolean`, `@default(true)`): Discord link visibility toggle.
- `supportEnabled` (`Boolean`, `@default(true)`): Support subsystem toggle.
- `supportDisplayName` (`String`, `@default("Edclipse Support")`): Official support team name.
- `supportEmail` (`String?`, `@default("support@edclipse.com")`): Primary support inbox.
- `supportOfflineMessage` (`String?`, `@default("Our support team will reply when available.")`): Honest availability notice.
- `footerEnabled` (`Boolean`, `@default(true)`): Universal footer visibility.
- `copyrightText` (`String?`, `@default("© 2026 Edclipse. All rights reserved.")`): Dynamic copyright line.
- `contactEmail` (`String?`, `@default("support@edclipse.com")`): Contact page recipient email.
- `contactMessage` (`String?`): Contact page introductory instructions.
- `paymentInstructions` (`String?`): Payment flow instructions.
- `paymentTicketInstructions` (`String?`): Discord ticket payment guidance.
- `updatedAt` (`DateTime`, `@updatedAt`): Last update timestamp.

---

### 2.13 Normalized Course Tags

#### 2.13.1 Tag
Categorization and topic taxonomy for courses.
- `id` (`String`, `@id`, `@default(cuid())`): Unique tag identifier.
- `name` (`String`): Human-readable display label (e.g. "Cybersecurity", "Ethical Hacking").
- `slug` (`String`, `@unique`): Normalized lowercase URL-safe slug (e.g. "cybersecurity").
- `color` (`String?`): Aesthetic accent color (e.g. "violet", "emerald", "amber", "cyan", "rose").
- `createdAt` (`DateTime`, `@default(now())`): Creation timestamp.
- `updatedAt` (`DateTime`, `@updatedAt`): Update timestamp.
- **Relations**: `courses CourseTag[]`.
- **Indexes**: `@@index([slug])`.

#### 2.13.2 CourseTag
Explicit join table creating many-to-many relationship between courses and tags.
- `courseId` (`String`): Foreign key referencing `Course.id` (cascading delete).
- `tagId` (`String`): Foreign key referencing `Tag.id` (cascading delete).
- `assignedAt` (`DateTime`, `@default(now())`): Assignment timestamp.
- **Constraints**: `@@id([courseId, tagId])` (composite primary key enforcing zero duplicate assignments).
- **Indexes**: `@@index([courseId])`, `@@index([tagId])`.

---

### 2.14 Edclipse 7.0 Phase 1 & Phase 2 Engine Constraints & Index Architecture

#### 2.14.1 Non-Negative Wallet Balance Check Constraint (`20261013000000_payments_wallet_non_negative_balance_constraint`)
- Enforces at the PostgreSQL 16 storage engine level that no user wallet balance can ever drop below zero:
  ```sql
  ALTER TABLE "User" ADD CONSTRAINT "user_wallet_balance_non_negative" CHECK ("walletBalanceMinor" >= 0);
  ```

#### 2.14.2 100% Foreign Key & Composite B-Tree Index Coverage (`20261013120000_edclipse_7_0_phase_2_performance_indexes`)
Migration `20261013120000_edclipse_7_0_phase_2_performance_indexes` defines **45 B-Tree indexes** (29 single-column FK indexes + 16 multi-column composite query indexes, covering 32 previously unindexed foreign keys and achieving 100% FK index coverage: 93/93).
- **Execution & Locks**: Executes under `SET lock_timeout = '5s';` and `SET statement_timeout = '30s';`.
- **Zero-Write-Lock Online Rollout**: High-traffic production deployments may pre-run `scripts/deploy_phase2_indexes_concurrently.ts` outside a transaction block. The script actively cleans up invalid indexes (`indisvalid = false`), creates missing indexes via `CREATE INDEX CONCURRENTLY IF NOT EXISTS`, and asserts `indisvalid = true` before running `prisma migrate deploy`.
- **Stand-Alone Verification**: Post-deployment verification is automated via `scripts/verify_phase2_indexes.ts`.

| Model | Added Indexes (`prisma/schema.prisma`) | Query Path / Operational Purpose |
| :--- | :--- | :--- |
| `User` | `@@index([status, createdAt])`, `@@index([role, status])`, `@@index([staffBranchId])`, `@@index([staffDepartmentId])`, `@@index([staffRoleId])`, `@@index([managerId])` | Admin user filtering/sorting (`status`, `role`) & staff hierarchy FK joins |
| `Course` | `@@index([status, sortOrder])`, `@@index([category, status, sortOrder])` | Database-level catalog pagination & category filtering (`WHERE status = 'PUBLISHED' ORDER BY sortOrder ASC, id ASC`) |
| `Section` | `@@index([courseId, status, sortOrder])` | Ordered curriculum section loading per course |
| `Lecture` | `@@index([sectionId, status, sortOrder])` | Ordered curriculum lecture loading per section |
| `Attachment` | `@@index([lectureId])` | Lecture attachment lookup & cascade delete |
| `Enrollment` | `@@index([userId, status, expiresAt])`, `@@index([courseId, status])`, `@@index([paymentId])`, `@@index([subscriptionPeriodId])` | Active student entitlement checks, course enrollment counts, & FK joins |
| `Progress` | `@@index([userId, lastWatchedAt])`, `@@index([userId, completed])`, `@@index([lectureId])` | Resume-learning lookup, completion counting, & lecture cascade delete |
| `Bookmark` | `@@index([userId, courseId])`, `@@index([courseId])`, `@@index([lectureId])` | Course-scoped student bookmark lookup & FK joins |
| `Note` | `@@index([userId, courseId])`, `@@index([userId, lectureId])`, `@@index([courseId])`, `@@index([lectureId])` | Course/lecture student notes lookup & FK joins |
| `Payment` | `@@index([userId, status, createdAt])`, `@@index([courseId])`, `@@index([offerId])`, `@@index([tierId])`, `@@index([verifiedByAdminId])` | Student payment history, verification joins, & account deletion `ON DELETE SET NULL` |
| `SubscriptionPeriod` | `@@index([offerId])`, `@@index([tierId])`, `@@index([paymentId])` | Subscription offer/tier/payment FK joins |
| `PaymentAttempt` | `@@index([bankAccountId])`, `@@index([reviewedByAdminId])` | Bank settlement & staff verification FK joins |
| `ManualPaymentSubmission` | `@@index([reviewedByAdminId])` | Manual payment review FK join |
| `AuditLog` | `@@index([userId, createdAt])`, `@@index([courseId])` | User audit timeline & course audit lookup |
| `PlatformInvitation` | `@@index([invitedByAdminId])`, `@@index([acceptedByUserId])`, `@@index([staffRoleId])`, `@@index([branchId])`, `@@index([departmentId])` | Staff invitation lifecycle FK joins |
| `SupportConversation` | `@@index([relatedOrderId])`, `@@index([relatedPaymentId])`, `@@index([relatedCourseId])`, `@@index([resolvedByStaffId])` | Support ticket commerce/course context FK joins |
| `SupportMessage` | `@@index([senderId])` | Staff/user message sender FK join |
| `SupportAttachment` | `@@index([uploadedByUserId])` | Attachment uploader FK join |
| `FeatureDefinition` | `@@index([updatedByAdminId])` | Feature flag audit FK join |
| `FeatureOverride` | `@@index([createdByAdminId])` | Beta override creator FK join |
| `ContactSubmission` | `@@index([userId])` | Student contact submission history & FK join |
| `CourseReview` | `@@index([userId])` | Student review lookup & cascade delete |
| `CourseRequest` | `@@index([reviewedByAdminId])` | Course request moderation FK join |
| `StaffDepartment` | `@@index([headUserId])` | Department head FK join |
| `StaffTeam` | `@@index([leadUserId])` | Team lead FK join |
| `StaffPermissionOverride` | `@@index([createdByAdminId])` | Permission override audit FK join |
| `TemporaryPermissionGrant` | `@@index([grantedByAdminId])`, `@@index([revokedByAdminId])` | Temporary permission lifecycle FK joins |
| `StaffActivityLog` | `@@index([targetUserId])` | Staff activity target user lookup |
| `OrderStatusHistory` | `@@index([actorUserId])` | Order transition actor lookup |
| `PaymentStatusHistory` | `@@index([actorUserId])` | Payment transition actor lookup |
