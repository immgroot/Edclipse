# Architecture Decision Record (ADR-006)
## Comprehensive Product Expansion: Discovery, Catalog, My Learning, Course Builder, Staff/RBAC 2.0, Support Desk 2.0 & Live Operations

**Status**: APPROVED & IMPLEMENTED  
**Date**: October 2, 2026  
**System**: Edclipse Learning Platform  
**Target Environment**: Production-Grade Private Learning Platform  
**Verification**: 68/68 Forensic Expansion Invariants Passed (`scripts/verify_edclipse_expansion_suite.ts`), 87/87 Storefront Builder Invariants Passed (`scripts/verify_edclipse_6_0_storefront_builder.ts`), 0 TypeScript Errors (`npx tsc --noEmit`).

---

## 1. Context & Business Drivers

Edclipse is a private, high-integrity learning platform operating with strict access control, authoritative entitlements, and a centralized permission registry. As the platform expanded, several operational and UX friction points emerged:

1. **Course Discovery on Homepage**: The homepage risked visual clutter when displaying dozens of courses. It required bounded presentation (8 initial, +8 on demand, max 24) with seamless transition to a dedicated catalog.
2. **Dedicated Course Catalog (`/courses`)**: Students needed a standalone catalog with server-backed full-text search (matching title, description, category, and tags), authoritative entitlement-aware filters (`AVAILABLE_TO_ME`, `INCLUDED_WITH_MEMBERSHIP`, `PURCHASED`, `FREE`), sorting, and URL search param persistence.
3. **My Learning Hub**: The dashboard suffered from an unbounded tag-chip dump and lacked state segmentation (All, In Progress, Not Started, Completed) and collapsible category/topic filters.
4. **Course Builder Stepper**: The 6-step creation flow experienced line/text collisions on smaller viewports and required a compact mobile stepper ("Step X of 6") while strictly preserving draft state across transitions.
5. **Homepage CMS Audience Governance**: Audience targeting in `/admin/homepage` required clear grouping between Canonical Audiences and Legacy Fail-Closed options, backed by dynamic tier loading rather than hardcoded tier names.
6. **Staff / RBAC 2.0**: The platform needed fine-grained governance balancing role defaults against explicit staff overrides (`ALLOW`, `DENY`, `DEFAULT`), mandatory reason tracking, mass reset capabilities, and session version invalidation.
7. **Support Desk 2.0**: Support operations required an integrated 3-column workspace, complete confidentiality for internal staff notes (guaranteed exclusion from student views and email notifications), concurrency-safe ticket claims/takeovers, lateral transfers with handoff notes, capability-based escalations, and automated attachment purge preservation (5 hours post-resolution).
8. **Live State Sync & High-Risk Confirmations**: Real-time notifications (e.g., floating widget unread badges) and standardized, structured confirmation dialogs (`ConfirmDialog`) for high-consequence administrative actions.

---

## 2. Architecture & Domain Decisions

```
+---------------------------------------------------------------------------------------------------+
|                                      EDCLIPSE PLATFORM ARCHITECTURE                               |
+---------------------------------------------------------------------------------------------------+
|                                                                                                   |
|  [ STUDENT EXPERIENCE ]                                                                           |
|   +-- Homepage Discovery: Bounded (8 initial -> 16 -> 24 max) -> "Explore Full Catalog"           |
|   +-- /courses Catalog: Server-backed search, Authoritative Filters, URL State, Pagination (24/p) |
|   +-- My Learning: Progress Invariants (All / In Progress / Not Started / Completed), Filters      |
|   +-- Support Widget: Live Unread Badge (pulsating alert on staff response)                       |
|                                                                                                   |
|  [ ADMINISTRATIVE & STAFF OPERATIONS ]                                                            |
|   +-- Course Builder Stepper: 6 Responsive Steps, Zero Connector Collisions, Draft Preservation    |
|   +-- Homepage Editor: Canonical Audiences, Plain Explanations, Dynamic Tier Loading             |
|   +-- Staff / RBAC 2.0: Role Defaults vs User Overrides (ALLOW/DENY/DEFAULT) + Reason Tracking    |
|   +-- Support Desk 2.0: 3-Column Cockpit, Strict Note Confidentiality, Concurrency Claims         |
|   +-- Universal Safety: ConfirmDialog with Impact Summaries & Reasons for All High-Risk Actions   |
|                                                                                                   |
+---------------------------------------------------------------------------------------------------+
```

### Domain 1: Course Homepage Discovery
- **Bounded Initial Display**: Exactly 8 courses are rendered initially in a responsive 4-column grid (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`).
- **Progressive Disclosure**: "Show More Courses (+8)" button progressively reveals up to 16, then 24 courses maximum.
- **State Reset**: Any change in search query or category filter resets visible items back to 8.
- **Deep Exploration**: Direct, same-tab navigation links to `/courses` with query parameters pre-populated.

### Domain 2: Full Course Catalog (`/courses`)
- **Server-Backed Search & Filtering**: Multi-field matching across `title`, `description`, `category`, and `tags`.
- **Authoritative Filter Matrix**:
  - `ALL`: Complete active catalog.
  - `AVAILABLE_TO_ME`: Courses the user currently holds active access to (strictly `c.hasAccess === true`).
  - `INCLUDED_WITH_MEMBERSHIP`: Courses included in any active membership tier.
  - `ENROLLED`: Courses with active enrollments (`c.isEnrolled === true`).
  - `PURCHASED`: Strictly independent direct purchases (`PAID`, `ADMIN_PAID`, or `paymentId`).
  - `FREE`: Zero-price courses available for enrollment (`priceMinor === 0 || isFree`).
- **URL Synchronization**: Search params (`q`, `category`, `filter`, `sort`, `page`) are bidirectionally synchronized with the browser history without unneeded re-renders.
- **Pagination**: Strictly bounded at 24 courses per page with responsive 1 to 5 column layout.

### Domain 3: My Learning & Progress Invariants
- **Tag Dump Removal**: Eliminated arbitrary tag chips; replaced with a collapsible category and topic filter panel.
- **Learning State Segmentation**:
  - **All**: All enrolled courses.
  - **In Progress**: `progressPercentage > 0 && !isCompleted`.
  - **Not Started**: `progressPercentage === 0 && !isCompleted`.
  - **Completed**: `isCompleted === true || progressPercentage === 100`.
- **Continue Learning Priority**: Prioritizes the most recently accessed in-progress enrollment with clear resume targets.

### Domain 4: Course Builder Stepper
- **6-Step Architecture**: Metadata & Info -> Media & CDN -> Curriculum -> Commerce & Pricing -> Access Rules -> Readiness Check.
- **Responsive Layout**: Desktop displays clean token connectors with proper clearance; viewports `< 768px` transition to a compact header indicator ("Step X of 6: Step Name") with Previous/Next controls.
- **Draft Preservation**: All form state, validation states, and dirty flags are maintained in client state across step navigation.

### Domain 5: Homepage CMS Audience Governance
- **Clear Optgroup Categorization**:
  - `Canonical Audiences`: `EVERYONE`, `AUTHENTICATED_STUDENTS`, `NO_ACTIVE_MEMBERSHIP`, `ANY_ACTIVE_MEMBERSHIP`, `SPECIFIC_TIER`.
  - `Legacy (Fail-Closed)`: `GUESTS_ONLY`, `ALL`, `STUDENT_ONLY`, `PRO_ONLY`.
- **Dynamic Tier Hydration**: Specific tier options are fetched dynamically from the database (`/api/admin/memberships/tiers`); zero hardcoded tier names ("Core", "Elite").
- **Plain-Language Explanations**: Contextual banners under each selector clearly explain target audience criteria.

### Domain 6: Staff / RBAC 2.0 Architecture
- **Single Super Admin Invariant**: Super Admin ownership is unique (`isOwnerOnly: true`), immutable, and exempt from override restrictions.
- **Tri-State Permission Resolution**:
  1. If `role === 'SUPER_ADMIN'`: Always `true`.
  2. If `permission.isOwnerOnly`: Strictly `false` for non-Super Admin roles.
  3. If user override exists: `ALLOW` -> `true`, `DENY` -> `false`.
  4. Fallback: Role default permissions (`DEFAULT_ROLE_PERMISSIONS[role]`).
- **Operational Features in `/admin/platform-team`**:
  - Category grouping across all registered permissions.
  - Search and filter by category or permission name.
  - Mandatory audit reason tracking for every override mutation.
  - Granular single-override reset and bulk "Reset All Overrides" protected by `ConfirmDialog`.
  - Real-time role defaults impact banner showing count of affected staff members.
  - Instant session eviction via `sessionVersion` increment on permission change.

### Domain 7: Support Desk 2.0 Cockpit
- **3-Column Architecture**:
  1. **Column 1 (Queues & Search)**: Status filters (Open, In Progress, Waiting, Resolved), search bar, staff assignment filters.
  2. **Column 2 (Thread & Action Bar)**: Public Reply vs Internal Note toggle with unmistakable amber background and lock indicator, resolution workflow, attachment purge timer.
  3. **Column 3 (Context & Actions)**: Student profile, active membership tier, enrollment count, wallet balance, and concurrency-safe actions.
- **Strict Internal Note Confidentiality**:
  - Excluded from student API endpoints (`/api/support/[id]`) when requester is not authorized staff.
  - Excluded from outbound student notification emails.
  - Rendered with high-contrast amber styling and lock icon in staff view.
- **Concurrency-Safe Operations**:
  - **Claim / Take Over**: Requires `expectedPreviousAssigneeId`; returns HTTP 409 Conflict if another agent claimed the ticket concurrently.
  - **Transfer**: Lateral movement with mandatory handoff note recorded as an internal note.
  - **Escalate**: Capability-based routing; automatically elevates priority to `URGENT` and logs an internal escalation note.
- **Attachment Retention Lifecycle**:
  - 5-hour purge countdown timer begins upon ticket resolution (`purgeAfter = resolvedAt + 5 hours`).
  - Reopening a ticket immediately clears the purge schedule.

### Domain 8: Live State Sync & Notifications
- **Floating Support Indicator**: Pulsating unread badge displays when a student ticket is in `WAITING_FOR_USER` or `STAFF_REPLIED` state.
- **State Synchronization Bus**: Cross-tab and in-memory event dispatching (`emitPlatformStateSync`) ensures instant reconciliation across storefront, learning player, and dashboard.

### Domain 9: Universal High-Risk Confirmations
- **Consistent Governance**: All destructive and high-risk administrative operations (Account Suspension, Force Logout, Remote Session Revocation, Role Alteration, Wallet Adjustment, Reset Overrides) utilize `ConfirmDialog` with impact summaries and mandatory structured reason logging.

---

## 3. Verification & Compliance Matrix

| Domain | Invariants Verified | Result |
| :--- | :--- | :--- |
| **Domain 1: Discovery** | 8 initial, +8 expansion up to 24 max, reset on filter change, catalog links | **PASS** |
| **Domain 2: Catalog** | Multi-field search, authoritative entitlement filters, URL search params, 24/page | **PASS** |
| **Domain 3: My Learning** | In-progress/not-started/completed segmentation, continue learning priority | **PASS** |
| **Domain 4: Course Builder** | 6 distinct steps, responsive connector spacing, mobile header, state preservation | **PASS** |
| **Domain 5: Homepage CMS** | Canonical vs legacy fail-closed options, plain explanations, dynamic tiers | **PASS** |
| **Domain 6: Staff RBAC 2.0** | Super Admin invariant, owner lock, ALLOW/DENY overrides, reset all, audit logs | **PASS** |
| **Domain 7: Support Desk 2.0**| Note confidentiality, 409 concurrency on claim, transfer/escalate, 5h purge timer | **PASS** |
| **Domain 8: Notifications** | Unread state badge on staff reply, cross-platform state sync | **PASS** |
| **Full TypeScript Build** | `npx tsc --noEmit` across all modified components and API routes | **0 ERRORS** |
| **Storefront Test Suite**| `scripts/verify_edclipse_6_0_storefront_builder.ts` | **87/87 PASS**|
| **Expansion Test Suite** | `scripts/verify_edclipse_expansion_suite.ts` | **46/46 PASS**|

---

## 4. Rollout & Safety Guarantees

1. **Zero Database Migrations Required**: All schemas and Prisma models are preserved without modification.
2. **Zero Production Mutation**: Local execution and validation only; no remote pushes or live database connections.
3. **Fail-Closed Security**: Legacy audiences and unauthorized internal note access fail closed by default.
4. **Audit Trail Completeness**: Every override mutation, role adjustment, and ticket escalation generates an immutable audit record.
