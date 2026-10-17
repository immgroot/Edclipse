# Database Schema Specification — EDCLIPSE

This document details the relational data model for **EDCLIPSE** ("Premium learning. Within reach.") and the **Edclipse Desktop Control Center**, implemented in Prisma ORM (`prisma/schema.prisma`) targeting PostgreSQL 16 on Contabo Cloud VPS (`169.58.74.10`).

---

## 1. Relational Architecture & Model Domains (78 Total Models)

The schema comprises **78 relational models** organized into 8 functional domains:

```mermaid
mindmap
  root((EDCLIPSE 78 Models))
    Identity & Security (8)
      User
      UserSession
      TrustedDevice
      DesktopDevice
      DesktopAuthCode
      EmailVerificationToken
      AccountAction
      MfaEmailCode
    Learning & Curriculum (11)
      Course
      Section
      Lecture
      Progress
      Note
      Bookmark
      Attachment
      Tag
      CourseTag
      LearningTrack
      TrackCourse
    Course Workspace & Assets (9)
      Workspace
      Folder
      Asset
      AssetPlacement
      AssetVersion
      CourseAssociation
      LectureAssociation
      WorkspaceUploadJob
      WorkspaceAuditEvent
    Payments & Billing 5.0 (9)
      Order
      PaymentAttempt
      BankAccount
      PaymentMethodAvailability
      PaymentWebhookEvent
      WalletTransaction
      WalletEra
      FxRateHistory
      Payment
    Memberships & Subscriptions (8)
      MembershipTier
      CourseAccessRule
      Offer
      SubscriptionPeriod
      LoyaltyTransaction
      LoyaltySetting
      Reward
      RewardRedemption
    Staff Operations & RBAC 4.0 (12)
      RolePermission
      StaffPermissionOverride
      PlatformInvitation
      StaffBranch
      StaffRole
      StaffTeam
      StaffTeamMembership
      TemporaryPermissionGrant
      PermissionRequest
      StaffDelegation
      BreakGlassSession
      SensitiveActionApproval
    Support Desk (6)
      SupportConversation
      SupportMessage
      SupportAttachment
      SlaPolicy
      StaffAvailability
      SavedSupportView
    Platform & Discovery (15)
      SiteSetting
      FeatureDefinition
      FeatureOverride
      ContactSubmission
      CourseCategory
      HomepageRow
      HomepageRowCourse
      CourseReview
      RecentlyViewedCourse
      CourseWishlist
      FAQ
      Notification
      AuditLog
```

---

## 2. Complete Model Catalog by Domain

### 2.1 Identity, Sessions & Security (8 Models)
1. **`User`**: Core user record. Stores authentication credentials, password hash, status (`UNVERIFIED`, `PENDING`, `ACTIVE`, `SUSPENDED`, `REJECTED`), roles (`STUDENT`, `FOUNDER`, `PLATFORM_ADMIN`, `SUPPORT_AGENT`, etc.), dual MFA status (`mfaTotpEnabled`, `mfaEmailEnabled`, `mfaPreferredMethod`), AES-256-GCM envelope-encrypted secrets, 64-bit recovery codes, 14-day enrollment grace period deadline (`mfaEnforcementDeadline`), multi-currency wallet balance, and device policy (`SINGLE_DEVICE` vs `TWO_DEVICES`).
2. **`UserSession`**: Real-time server-side session registry. Tracks session tokens, active status, IP address, user agent, browser/OS family, device category, expiration, and eviction reasons (`REPLACED_BY_NEW_LOGIN`, `USER_SIGNED_OUT_EVERYWHERE`, `ADMIN_REVOCATION`).
3. **`TrustedDevice`**: 30-day trusted machine tokens (256-bit entropy, SHA-256 hashed at rest). Strictly disabled for staff and founder accounts (staff must always verify MFA).
4. **`DesktopDevice`**: Registered staff Desktop Control Center installations. Stores machine client ID, hostname, OS details, authorized timestamp, and revocation watchdog status (`ACTIVE`, `REVOKED`).
5. **`DesktopAuthCode`**: Short-lived (60s) PKCE authorization codes used during desktop loopback authentication handshakes.
6. **`EmailVerificationToken`**: Single-use 24-hour tokens for prospective student email confirmation.
7. **`AccountAction`**: Administrative moderation log (approvals, rejections, suspensions, reactivations, password resets).
8. **`MfaEmailCode`**: 6-digit Email OTP challenges with HMAC-SHA256 digests, 5-minute expiration, and attempt counters.

### 2.2 Learning Catalog & Curriculum (11 Models)
9. **`Course`**: Course catalog record with title, slug, publication status (`DRAFT`, `PUBLISHED`, `ARCHIVED`), pricing, Bunny Stream library binding, and section hierarchy.
10. **`Section`**: Curriculum module container with natural sorting order index.
11. **`Lecture`**: Individual lesson. References Bunny video GUID, duration, free preview flag, resources, and subtitles.
12. **`Progress`**: Student lecture completion record. Enforces the one-way completion invariant (`completed: true` is irreversible).
13. **`Note`**: Timestamped student annotations created during video playback.
14. **`Bookmark`**: Saved lectures for quick recall from the student dashboard.
15. **`Attachment`**: File resources (PDF, code, zip) attached directly to lectures.
16. **`Tag`**: Search and taxonomy discovery tags with unique lowercase slugs.
17. **`CourseTag`**: Join table linking courses to tags with composite primary key `@@id([courseId, tagId])`.
18. **`LearningTrack`**: Career roadmap or certification curriculum bundling multiple courses.
19. **`TrackCourse`**: Ordered course sequence inside a learning track.

### 2.3 Course Workspace & Asset Management (9 Models)
20. **`Workspace`**: Staff course workspace container for managing pre-publication collateral.
21. **`Folder`**: Virtual hierarchical folder structure within course workspaces.
22. **`Asset`**: Educational collateral files (slide decks, exercise archives, transcripts).
23. **`AssetPlacement`**: Mapping of workspace assets into specific course sections or lectures.
24. **`AssetVersion`**: File version history with SHA-256 checksums and storage metadata.
25. **`CourseAssociation`**: Direct linkage between workspace folders and published courses.
26. **`LectureAssociation`**: Direct linkage between workspace assets and curriculum lectures.
27. **`WorkspaceUploadJob`**: Asynchronous tracking for multi-file bulk asset uploads.
28. **`WorkspaceAuditEvent`**: Audit trail for asset creations, updates, moves, and deletions.

### 2.4 Payments, Banking & Multi-Currency (9 Models)
29. **`Order`**: Canonical Payments 5.0 order. Governed by a strict state machine (`PENDING`, `PROCESSING`, `PAID`, `FULFILLED`, `CANCELLED`, `FAILED`, `REFUNDED`), regional pricing snapshots, and FX quote expiration.
30. **`PaymentAttempt`**: Gateway-specific attempt record (Safepay, NOWPayments, Bank Wire) storing transaction references and raw gateway logs.
31. **`BankAccount`**: Platform bank accounts for receiving manual wire transfers in PKR, USD, or EUR.
32. **`PaymentMethodAvailability`**: Granular toggles configuring gateway availability by country and currency.
33. **`PaymentWebhookEvent`**: Raw incoming webhook event store with cryptographic HMAC signatures.
34. **`WalletTransaction`**: Financial ledger entries tracking student wallet credits, debits, and adjustments.
35. **`WalletEra`**: Financial era boundaries for regional currency changes, preventing cross-currency balance arbitrage.
36. **`FxRateHistory`**: Historical record of currency exchange rate ticks for PKR, INR, and USD.
37. **`Payment`**: Legacy payment records preserved for historical financial reporting.

### 2.5 Memberships, Credits & Gamification (8 Models)
38. **`MembershipTier`**: Tier definition (e.g. Pro, VIP), billing intervals, and course redemption allowances.
39. **`CourseAccessRule`**: Granular rules determining which courses are unlocked by specific tiers.
40. **`Offer`**: Promotional discount packages, bundle deals, and wallet-credit subscriptions.
41. **`SubscriptionPeriod`**: Active student subscription billing cycles and expiration timestamps.
42. **`LoyaltyTransaction`**: Points awarded or deducted for lecture completions, streaks, and redemptions.
43. **`LoyaltySetting`**: Global multipliers and rules governing the gamification point engine.
44. **`Reward`**: Catalog of redeemable rewards (discounts, bonus courses, merchandise).
45. **`RewardRedemption`**: Record of a student redeeming points for a platform reward.

### 2.6 Staff Operations & RBAC 4.0 (12 Models)
46. **`RolePermission`**: Base capabilities assigned to system roles.
47. **`StaffPermissionOverride`**: Explicit allow/deny capability overrides for individual staff members.
48. **`PlatformInvitation`**: Cryptographic onboarding tokens for inviting new staff members.
49. **`StaffBranch`**: Operational organizational units (Curriculum, Support, Engineering).
50. **`StaffRole`**: Custom staff roles within branches.
51. **`StaffTeam`**: Functional teams inside staff branches.
52. **`StaffTeamMembership`**: Staff membership assignments to teams.
53. **`TemporaryPermissionGrant`**: Time-limited elevated capabilities with automatic expiration.
54. **`PermissionRequest`**: Formal staff workflow requesting elevated capabilities with Founder review.
55. **`StaffDelegation`**: Delegation of staff authority to a peer during leave or absence.
56. **`BreakGlassSession`**: High-urgency emergency access sessions with mandatory audit justifications.
57. **`SensitiveActionApproval`**: Two-person rule approvals required for destructive or financial operations.

### 2.7 Support Operations & SLA (6 Models)
58. **`SupportConversation`**: Customer support tickets with human reference `#XXXXXX`, status, and priority. Enforces maximum 1 active unresolved ticket per student via row-level locks.
59. **`SupportMessage`**: Messages, replies, and internal staff notes inside a ticket thread.
60. **`SupportAttachment`**: Image attachments with magic bytes validation and 5-hour post-resolution purge.
61. **`SlaPolicy`**: Response time target thresholds based on ticket priority and student membership tier.
62. **`StaffAvailability`**: Shift schedules, availability toggles, and ticket routing rules for support agents.
63. **`SavedSupportView`**: Custom filter and queue presets for support staff.

### 2.8 Platform Configuration & Discovery (15 Models)
64. **`SiteSetting`**: Key-value settings store for site-wide contacts, Discord links, and device policies.
65. **`FeatureDefinition`**: Platform feature flags (`feature.wallet`, `feature.support`).
66. **`FeatureOverride`**: Role or user-specific overrides for feature flags.
67. **`ContactSubmission`**: Inquiries from the public `/contact` form with 24-hour rate limiting.
68. **`CourseCategory`**: High-level taxonomy categories for catalog discovery.
69. **`HomepageRow`**: Dynamic rows on the home page (Hero, Course Carousel, Category Grid).
70. **`HomepageRowCourse`**: Ordered course assignments to dynamic homepage rows.
71. **`CourseReview`**: Student star ratings and text reviews for courses.
72. **`RecentlyViewedCourse`**: Recently viewed course history per student.
73. **`CourseWishlist`**: Saved wishlist courses for learners.
74. **`FAQ`**: Public frequently asked questions categorized by topic.
75. **`Notification`**: System announcements, course updates, and security notifications.
76. **`AuditLog`**: Immutable security log for auth events, role changes, and transactions.
77. **`Enrollment`**: Student course entitlement record, access expiration, and allowance cost.
78. **`_prisma_migrations`**: Internal PostgreSQL table tracking applied Prisma migrations (13 recorded, 14th Stage 3A migration applied via direct DDL).

---

## 3. Database Indexes & Performance Optimization

As established in ADR-042 and migration `20261013120000_edclipse_7_0_phase_2_performance_indexes`:
- **100% Foreign Key Coverage**: Every foreign key in the schema is backed by an explicit B-Tree index.
- **Composite Selectivity Indexes**: Optimized indexes on `(userId, status)`, `(courseId, sortOrder)`, and `(createdAt, status)` eliminate sequential table scans across all high-frequency API endpoints.
- **Row-Level Locking**: Pessimistic concurrency control (`SELECT ... FOR UPDATE`) is utilized in `fulfillment-service-5-0.ts`, `wallet.ts`, and `support/route.ts` to guarantee zero race conditions.
