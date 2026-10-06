/**
 * Centralized Permission Registry for Edclipse Platform Staff & Permissions 3.0
 *
 * Rules:
 * - FOUNDER / SUPER_ADMIN is the unique protected platform owner and holds all permissions implicitly.
 * - Exactly 7 canonical user-facing roles: SUPPORT, MODERATOR, HEAD_MODERATOR, ADMINISTRATOR, HEAD_ADMINISTRATOR, CO_FOUNDER, FOUNDER.
 * - Granular permissions (71 canonical capabilities) categorized by Module and human Type: VIEW, MANAGE, ACTIONS.
 * - Sensitivity levels: NORMAL, SENSITIVE, CRITICAL, plus protected OWNER_ONLY.
 * - Role defaults define what each job normally gets.
 * - Individual staff overrides (ALLOW / DENY / DEFAULT) customize access for specific individuals.
 * - Effective access = Role Defaults + Personal Overrides (evaluated with prerequisite dependencies).
 * - Team membership NEVER grants security permissions.
 * - Owner-only capabilities are locked (`isOwnerOnly: true`) and cannot be granted or delegated to lower roles.
 */

export type RiskLevel = "STANDARD" | "SENSITIVE" | "HIGH_RISK" | "OWNER_ONLY";
export type PermissionType = "VIEW" | "MANAGE" | "ACTIONS";
export type PermissionSensitivity = "NORMAL" | "SENSITIVE" | "CRITICAL";

export interface PermissionDefinition {
  id: string;
  module: string;
  category: string;
  type: PermissionType;
  sensitivity: PermissionSensitivity;
  label: string;
  description: string;
  riskLevel: RiskLevel;
  dependencies?: string[];
  isOwnerOnly?: boolean;
  isDelegatable?: boolean;
}

export const PERMISSION_REGISTRY: PermissionDefinition[] = [
  // =========================================================================
  // 1. SUPPORT DESK
  // =========================================================================
  {
    id: "support.ticket.view",
    module: "Support Desk",
    category: "Support",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Support Tickets",
    description: "Access the staff support queue and read student conversation threads.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "support.ticket.reply",
    module: "Support Desk",
    category: "Support",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Reply to Support Tickets",
    description: "Post student-visible messages to support conversations.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.assign",
    module: "Support Desk",
    category: "Support",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Assign Support Tickets",
    description: "Assign tickets to self or delegate across support team members.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.internal_note",
    module: "Support Desk",
    category: "Support",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Post Internal Notes",
    description: "Add private, staff-only notes to support conversation threads.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.resolve",
    module: "Support Desk",
    category: "Support",
    type: "ACTIONS",
    sensitivity: "NORMAL",
    label: "Resolve & Close Tickets",
    description: "Mark student inquiries as resolved or closed with resolution notes.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.reopen",
    module: "Support Desk",
    category: "Support",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Reopen Resolved Tickets",
    description: "Reopen tickets that were previously resolved or closed.",
    riskLevel: "SENSITIVE",
    dependencies: ["support.ticket.resolve"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.escalate",
    module: "Support Desk",
    category: "Support",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Escalate Support Tickets",
    description: "Escalate tickets requiring higher-tier specialist or administrative authority.",
    riskLevel: "SENSITIVE",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.view_payment_context",
    module: "Support Desk",
    category: "Support",
    type: "VIEW",
    sensitivity: "SENSITIVE",
    label: "View Payment Context in Support",
    description: "Access linked order, deposit slip, and payment summaries inside support tickets.",
    riskLevel: "SENSITIVE",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },

  // =========================================================================
  // 2. USERS & ACCOUNTS
  // =========================================================================
  {
    id: "users.view",
    module: "Users & Accounts",
    category: "Users",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View User Accounts",
    description: "Browse the full user directory and view account verification states.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "student.view",
    module: "Users & Accounts",
    category: "Students",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Student Directory",
    description: "Search learners, inspect progress profiles, and view account statuses.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "student.basic_view",
    module: "Users & Accounts",
    category: "Students",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Basic Student Info",
    description: "Inspect student basic identity, email, name, and regional pricing tier.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "student.sensitive_view",
    module: "Users & Accounts",
    category: "Students",
    type: "VIEW",
    sensitivity: "SENSITIVE",
    label: "View Sensitive Student Details",
    description: "Inspect student security details, session history, and administrative audit trails.",
    riskLevel: "HIGH_RISK",
    dependencies: ["student.view"],
    isDelegatable: false,
  },
  {
    id: "student.membership.view",
    module: "Users & Accounts",
    category: "Students",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Student Memberships",
    description: "Inspect student subscription periods, active quotas, and tier expirations.",
    riskLevel: "STANDARD",
    dependencies: ["student.view"],
    isDelegatable: true,
  },
  {
    id: "student.membership.edit",
    module: "Users & Accounts",
    category: "Students",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Modify Student Memberships",
    description: "Manually extend, grant, or revoke student subscription tiers.",
    riskLevel: "SENSITIVE",
    dependencies: ["student.membership.view"],
    isDelegatable: true,
  },
  {
    id: "student.region.view",
    module: "Users & Accounts",
    category: "Students",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Student Pricing Region",
    description: "See the student's authoritative pricing region and country. Does not allow changes.",
    riskLevel: "STANDARD",
    dependencies: ["student.basic_view"],
    isDelegatable: true,
  },
  {
    id: "student.region.manage",
    module: "Users & Accounts",
    category: "Students",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Student Pricing Region",
    description: "Update student home country and regional pricing tier.",
    riskLevel: "SENSITIVE",
    dependencies: ["student.region.view"],
    isDelegatable: true,
  },
  {
    id: "users.approve",
    module: "Users & Accounts",
    category: "Users",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Approve User Accounts",
    description: "Review pending applicants and approve accounts into active membership.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.reject",
    module: "Users & Accounts",
    category: "Users",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Reject User Accounts",
    description: "Decline pending access requests with mandatory structured reason.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.suspend",
    module: "Users & Accounts",
    category: "Users",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Suspend User Accounts",
    description: "Suspend learner accounts with reason and evict active sessions.",
    riskLevel: "HIGH_RISK",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.reactivate",
    module: "Users & Accounts",
    category: "Users",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Reactivate User Accounts",
    description: "Restore access to suspended or rejected learner accounts.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.delete",
    module: "Users & Accounts",
    category: "Users",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Permanently Delete Users",
    description: "Permanently purge user accounts and associated records from the platform.",
    riskLevel: "HIGH_RISK",
    dependencies: ["users.view"],
    isDelegatable: false,
  },
  {
    id: "users.sessions.view",
    module: "Users & Accounts",
    category: "Users",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View User Sessions",
    description: "Inspect active learner login sessions, client devices, and IP records.",
    riskLevel: "STANDARD",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.sessions.revoke",
    module: "Users & Accounts",
    category: "Users",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Revoke User Sessions",
    description: "Terminate remote student login sessions and enforce session logout.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.sessions.view"],
    isDelegatable: true,
  },

  // =========================================================================
  // 3. COURSES & CURRICULUM
  // =========================================================================
  {
    id: "courses.view",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Courses",
    description: "Browse course curriculum, sections, and lecture video details.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "courses.create",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Create Courses",
    description: "Author new course titles, slugs, and preliminary syllabi.",
    riskLevel: "STANDARD",
    dependencies: ["courses.view"],
    isDelegatable: true,
  },
  {
    id: "courses.edit",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Edit Course Metadata & Content",
    description: "Modify course details, descriptions, learning tags, and section ordering.",
    riskLevel: "STANDARD",
    dependencies: ["courses.view"],
    isDelegatable: true,
  },
  {
    id: "courses.manage",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Full Curriculum",
    description: "Create, reorder, and configure lectures, videos, and attachments.",
    riskLevel: "SENSITIVE",
    dependencies: ["courses.view", "courses.edit"],
    isDelegatable: true,
  },
  {
    id: "courses.structure.manage",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Manage Course Structure & Sections",
    description: "Create, reorder, and configure course sections and syllabi.",
    riskLevel: "STANDARD",
    dependencies: ["courses.view", "courses.edit"],
    isDelegatable: true,
  },
  {
    id: "courses.lecture.manage",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Manage Lectures & Assets",
    description: "Create, edit, and reorder lectures, video streaming assets, and attachments.",
    riskLevel: "STANDARD",
    dependencies: ["courses.view", "courses.edit"],
    isDelegatable: true,
  },
  {
    id: "courses.publish",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Publish & Unpublish Courses",
    description: "Transition course states between DRAFT, PUBLISHED, and ARCHIVED.",
    riskLevel: "SENSITIVE",
    dependencies: ["courses.view"],
    isDelegatable: true,
  },
  {
    id: "courses.delete",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Delete Courses",
    description: "Permanently delete courses and associated lecture records.",
    riskLevel: "HIGH_RISK",
    dependencies: ["courses.view", "courses.manage"],
    isDelegatable: false,
  },
  {
    id: "content.view",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Curriculum Content",
    description: "Access curriculum tree, video providers, and lecture assets.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "content.manage",
    module: "Courses & Curriculum",
    category: "Courses",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Curriculum Content",
    description: "Upload videos, configure Bunny Stream IDs, and update attachments.",
    riskLevel: "SENSITIVE",
    dependencies: ["content.view"],
    isDelegatable: true,
  },

  // =========================================================================
  // 4. HOMEPAGE & CONTENT
  // =========================================================================
  {
    id: "homepage.view",
    module: "Homepage & Content",
    category: "Content",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Homepage Layouts",
    description: "Preview homepage layouts, modular rows, and banner configurations.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "homepage.manage",
    module: "Homepage & Content",
    category: "Content",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Homepage CMS",
    description: "Edit dynamic storefront sections, promotional carousels, and announcements.",
    riskLevel: "SENSITIVE",
    dependencies: ["homepage.view"],
    isDelegatable: true,
  },
  {
    id: "faq.view",
    module: "Homepage & Content",
    category: "Content",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Help Center FAQs",
    description: "Browse support knowledge base and FAQ entries.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "faq.manage",
    module: "Homepage & Content",
    category: "Content",
    type: "MANAGE",
    sensitivity: "NORMAL",
    label: "Manage Help Center FAQs",
    description: "Create, edit, and reorder public FAQ articles and categories.",
    riskLevel: "STANDARD",
    dependencies: ["faq.view"],
    isDelegatable: true,
  },

  // =========================================================================
  // 5. PAYMENTS & FINANCIAL OPERATIONS
  // =========================================================================
  {
    id: "payments.view",
    module: "Orders & Payments",
    category: "Payments",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Payments Ledger",
    description: "Inspect incoming payment transactions, receipts, and order histories.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "payments.verify",
    module: "Orders & Payments",
    category: "Payments",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Verify Payments & Bank Deposits",
    description: "Approve manual payments, match bank slips, and credit entitlements.",
    riskLevel: "HIGH_RISK",
    dependencies: ["payments.view"],
    isDelegatable: true,
  },
  {
    id: "payments.reject",
    module: "Orders & Payments",
    category: "Payments",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Reject Payments",
    description: "Decline pending payment requests with a structured reason.",
    riskLevel: "SENSITIVE",
    dependencies: ["payments.view"],
    isDelegatable: true,
  },
  {
    id: "payments.void",
    module: "Orders & Payments",
    category: "Payments",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Void Payments",
    description: "Void previously verified payments and roll back credited entitlements.",
    riskLevel: "HIGH_RISK",
    dependencies: ["payments.view"],
    isDelegatable: false,
  },
  {
    id: "payments.refund",
    module: "Orders & Payments",
    category: "Payments",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Refund Payments",
    description: "Authorize payment refunds and reconcile ledger balances.",
    riskLevel: "HIGH_RISK",
    dependencies: ["payments.view"],
    isDelegatable: false,
  },

  // =========================================================================
  // 6. WALLET & BALANCES
  // =========================================================================
  {
    id: "wallet.view",
    module: "Wallet & Balances",
    category: "Wallet",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Student Wallets",
    description: "Inspect student wallet balances, currencies, and WalletEra history.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "wallet.verify_topup",
    module: "Wallet & Balances",
    category: "Wallet",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Verify Wallet Top-Ups",
    description: "Approve wallet top-up transactions and credit ledger balances.",
    riskLevel: "HIGH_RISK",
    dependencies: ["wallet.view"],
    isDelegatable: true,
  },
  {
    id: "wallet.adjust",
    module: "Wallet & Balances",
    category: "Wallet",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Adjust Wallet Balances",
    description: "Manually credit or debit student wallet balances with mandatory reason.",
    riskLevel: "HIGH_RISK",
    dependencies: ["wallet.view"],
    isDelegatable: false,
  },

  // =========================================================================
  // 7. ORDERS & SUBSCRIPTIONS
  // =========================================================================
  {
    id: "orders.view",
    module: "Orders & Payments",
    category: "Orders",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Orders",
    description: "Inspect student purchase orders and subscription records.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "orders.manage",
    module: "Orders & Payments",
    category: "Orders",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Orders",
    description: "Cancel, reprocess, or adjust student order records.",
    riskLevel: "SENSITIVE",
    dependencies: ["orders.view"],
    isDelegatable: true,
  },
  {
    id: "subscriptions.view",
    module: "Orders & Payments",
    category: "Subscriptions",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Subscriptions",
    description: "View active subscription periods, allowances, and expiration dates.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "subscriptions.manage",
    module: "Orders & Payments",
    category: "Subscriptions",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Subscriptions",
    description: "Extend, expire, or adjust subscription periods and free course quotas.",
    riskLevel: "SENSITIVE",
    dependencies: ["subscriptions.view"],
    isDelegatable: true,
  },
  {
    id: "subscriptions.grant",
    module: "Orders & Payments",
    category: "Subscriptions",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Grant Complimentary Subscriptions",
    description: "Manually grant free memberships or complimentary courses to learners.",
    riskLevel: "SENSITIVE",
    dependencies: ["subscriptions.view"],
    isDelegatable: true,
  },
  {
    id: "membership.tiers.view",
    module: "Memberships & Commerce",
    category: "Memberships",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Membership Tiers",
    description: "Inspect membership plan configuration and comparison charts. Does not allow edits.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "membership.tiers.manage",
    module: "Memberships & Commerce",
    category: "Memberships",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Membership Tiers",
    description: "Create, modify, or archive membership tiers and pricing configurations.",
    riskLevel: "SENSITIVE",
    dependencies: ["membership.tiers.view"],
    isDelegatable: true,
  },
  {
    id: "membership.access_matrix.view",
    module: "Memberships & Commerce",
    category: "Memberships",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Access Matrix",
    description: "Inspect the course-to-tier entitlement access matrix. Does not allow edits.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "membership.access_matrix.manage",
    module: "Memberships & Commerce",
    category: "Memberships",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Access Matrix",
    description: "Configure and update course-tier entitlement mappings and access rules.",
    riskLevel: "SENSITIVE",
    dependencies: ["membership.access_matrix.view"],
    isDelegatable: true,
  },

  // =========================================================================
  // 8. STAFF & PERMISSIONS
  // =========================================================================
  {
    id: "staff.view",
    module: "Staff & Permissions",
    category: "Staff",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Staff Roster",
    description: "Browse platform staff directory, active roles, and access assignments.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "staff.invite",
    module: "Staff & Permissions",
    category: "Staff",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Invite Staff Members",
    description: "Dispatch invitations for approved staff roles.",
    riskLevel: "SENSITIVE",
    dependencies: ["staff.view"],
    isDelegatable: true,
  },
  {
    id: "staff.suspend",
    module: "Staff & Permissions",
    category: "Staff",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Suspend Staff Access",
    description: "Temporarily freeze staff privileged console access without deleting account.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.restore",
    module: "Staff & Permissions",
    category: "Staff",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Restore Suspended Staff",
    description: "Re-enable privileged console access for suspended staff accounts.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.remove",
    module: "Staff & Permissions",
    category: "Staff",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Remove From Staff",
    description: "Revoke staff privileges and revert user to standard student account safely.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.transfer",
    module: "Staff & Permissions",
    category: "Staff",
    type: "ACTIONS",
    sensitivity: "SENSITIVE",
    label: "Transfer Staff Branch / Team",
    description: "Transfer staff members across teams or update operational assignments.",
    riskLevel: "SENSITIVE",
    dependencies: ["staff.view"],
    isDelegatable: true,
  },
  {
    id: "staff.permission.edit",
    module: "Staff & Permissions",
    category: "Staff",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Edit Personal Permissions & Overrides",
    description: "Configure individual ALLOW/DENY staff overrides.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.role.manage",
    module: "Staff & Permissions",
    category: "Staff",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Manage Roles & Defaults",
    description: "Configure role defaults and permission presets.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.team.manage",
    module: "Staff & Permissions",
    category: "Staff",
    type: "MANAGE",
    sensitivity: "SENSITIVE",
    label: "Manage Operational Teams",
    description: "Create operational routing teams and assign leads.",
    riskLevel: "SENSITIVE",
    dependencies: ["staff.view"],
    isDelegatable: true,
  },
  {
    id: "staff.branch.manage",
    module: "Staff & Permissions",
    category: "Staff",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Manage Administrative Workspaces",
    description: "Inspect administrative workspaces and leadership assignments.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },

  // =========================================================================
  // 9. FEATURE CONTROLS
  // =========================================================================
  {
    id: "features.view",
    module: "Feature Controls",
    category: "Features",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Feature Controls",
    description: "Inspect active feature flags, rollout percentages, and kill switch statuses.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "features.manage",
    module: "Feature Controls",
    category: "Features",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Toggle Platform Features",
    description: "Modify feature flags and configure user beta test overrides.",
    riskLevel: "HIGH_RISK",
    dependencies: ["features.view"],
    isDelegatable: false,
  },
  {
    id: "features.killswitch",
    module: "Feature Controls",
    category: "Features",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Emergency Kill Switch",
    description: "Instantly disable critical platform components during security incidents.",
    riskLevel: "HIGH_RISK",
    dependencies: ["features.view", "features.manage"],
    isDelegatable: false,
  },

  // =========================================================================
  // 10. APPROVALS & REQUESTS
  // =========================================================================
  {
    id: "approvals.view",
    module: "Approvals & Requests",
    category: "Approvals",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Approvals & Requests",
    description: "Browse pending permission requests and sensitive action approval queues.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "approvals.decide",
    module: "Approvals & Requests",
    category: "Approvals",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Approve / Deny Sensitive Requests",
    description: "Approve or deny high-risk operations under four-eyes security.",
    riskLevel: "HIGH_RISK",
    dependencies: ["approvals.view"],
    isDelegatable: false,
  },

  // =========================================================================
  // 11. SECURITY & SESSIONS
  // =========================================================================
  {
    id: "security.view",
    module: "Security & Sessions",
    category: "Security",
    type: "VIEW",
    sensitivity: "SENSITIVE",
    label: "View Staff Security Center",
    description: "Inspect active staff sessions, 2FA compliance, and security activity signals.",
    riskLevel: "SENSITIVE",
    isDelegatable: true,
  },
  {
    id: "security.manage",
    module: "Security & Sessions",
    category: "Security",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Manage Staff Sessions",
    description: "Revoke compromised staff sessions remotely or enforce multi-device logouts.",
    riskLevel: "HIGH_RISK",
    dependencies: ["security.view"],
    isDelegatable: false,
  },
  {
    id: "security.break_glass",
    module: "Security & Sessions",
    category: "Security",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Break-Glass Emergency Access",
    description: "Activate short-lived emergency override access with mandatory justification.",
    riskLevel: "HIGH_RISK",
    dependencies: ["security.view"],
    isDelegatable: false,
  },

  // =========================================================================
  // 12. AUDIT TRAILS
  // =========================================================================
  {
    id: "audit.view",
    module: "Audit Logs",
    category: "Audit",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Audit Trails",
    description: "Review immutable security audit records and administrative actions.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },

  // =========================================================================
  // 13. PLATFORM SETTINGS
  // =========================================================================
  {
    id: "settings.view",
    module: "Platform Settings",
    category: "Settings",
    type: "VIEW",
    sensitivity: "NORMAL",
    label: "View Platform Settings",
    description: "Inspect general platform configurations, branding, and playback rules.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "settings.manage",
    module: "Platform Settings",
    category: "Settings",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Manage Platform Settings",
    description: "Update platform configuration parameters, branding, and watermarking rules.",
    riskLevel: "HIGH_RISK",
    dependencies: ["settings.view"],
    isDelegatable: false,
  },

  // =========================================================================
  // 14. PROTECTED OWNER-ONLY CAPABILITIES (Cannot be granted or delegated)
  // =========================================================================
  {
    id: "branch.ceiling.edit",
    module: "Owner Only",
    category: "Owner Only",
    type: "MANAGE",
    sensitivity: "CRITICAL",
    label: "Edit Authority Boundaries",
    description: "Permanently locked: Configure maximum authority boundaries across platform branches.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "staff.assign_super_admin",
    module: "Owner Only",
    category: "Owner Only",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Assign Platform Ownership (Disabled)",
    description: "Permanently disabled: Platform ownership is unique and single (one Founder invariant).",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "owner.change_email",
    module: "Owner Only",
    category: "Owner Only",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Change Platform Owner Identity",
    description: "Permanently locked: Requires verified primary owner identity and 2-step verification.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "security.master_bypass",
    module: "Owner Only",
    category: "Owner Only",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Master Security Override (Disabled)",
    description: "Permanently disabled: Fail-closed security and platform invariants cannot be bypassed.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "audit.purge",
    module: "Owner Only",
    category: "Owner Only",
    type: "ACTIONS",
    sensitivity: "CRITICAL",
    label: "Purge Audit Trails (Disabled)",
    description: "Permanently disabled: Audit logs are legally and operationally immutable and cannot be purged.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
];

export const DISABLED_INVARIANT_PERMISSIONS = [
  "audit.purge",
  "security.master_bypass",
  "staff.assign_super_admin",
] as const;

/**
 * Recursively resolves all required prerequisite permission IDs for a given permission ID.
 */
export function getAllPrerequisites(permissionId: string): string[] {
  const result: string[] = [];
  const visited = new Set<string>();

  function dfs(currId: string) {
    if (visited.has(currId)) return;
    visited.add(currId);
    const def = PERMISSION_REGISTRY.find((p) => p.id === currId);
    if (def?.dependencies) {
      for (const dep of def.dependencies) {
        if (!result.includes(dep)) {
          result.push(dep);
        }
        dfs(dep);
      }
    }
  }

  dfs(permissionId);
  return result;
}

/**
 * Finds all registered permissions that depend directly or indirectly on a given permission ID.
 */
export function getDependentPermissions(permissionId: string): string[] {
  const dependents: string[] = [];
  for (const p of PERMISSION_REGISTRY) {
    const prereqs = getAllPrerequisites(p.id);
    if (prereqs.includes(permissionId)) {
      dependents.push(p.id);
    }
  }
  return dependents;
}

// -----------------------------------------------------------------------------
// CANONICAL 7 STAFF ROLES (Edclipse Staff & Permissions 3.0)
// -----------------------------------------------------------------------------

export const STAFF_ROLES_3_0 = [
  "SUPPORT",
  "MODERATOR",
  "HEAD_MODERATOR",
  "ADMINISTRATOR",
  "HEAD_ADMINISTRATOR",
  "CO_FOUNDER",
  "FOUNDER",
] as const;

export type StaffRoleCode3 = (typeof STAFF_ROLES_3_0)[number];

export interface RoleMetadata {
  code: StaffRoleCode3;
  name: string;
  description: string;
  hierarchyLevel: number;
  isSystemRole: boolean;
  isOwner: boolean;
  editable: boolean;
}

export const ROLE_METADATA_3_0: Record<StaffRoleCode3, RoleMetadata> = {
  SUPPORT: {
    code: "SUPPORT",
    name: "Support",
    description: "Helps students, handles support requests, and performs basic account assistance.",
    hierarchyLevel: 60,
    isSystemRole: true,
    isOwner: false,
    editable: true,
  },
  MODERATOR: {
    code: "MODERATOR",
    name: "Moderator",
    description: "Handles everyday moderation, student review, and community/content safety tasks.",
    hierarchyLevel: 50,
    isSystemRole: true,
    isOwner: false,
    editable: true,
  },
  HEAD_MODERATOR: {
    code: "HEAD_MODERATOR",
    name: "Head Moderator",
    description: "Supervises moderation work, handles escalations, and receives additional moderation authority.",
    hierarchyLevel: 40,
    isSystemRole: true,
    isOwner: false,
    editable: true,
  },
  ADMINISTRATOR: {
    code: "ADMINISTRATOR",
    name: "Administrator",
    description: "Manages day-to-day platform operations across approved areas.",
    hierarchyLevel: 30,
    isSystemRole: true,
    isOwner: false,
    editable: true,
  },
  HEAD_ADMINISTRATOR: {
    code: "HEAD_ADMINISTRATOR",
    name: "Head Administrator",
    description: "Senior administrator with broader operational and staff-management authority.",
    hierarchyLevel: 20,
    isSystemRole: true,
    isOwner: false,
    editable: true,
  },
  CO_FOUNDER: {
    code: "CO_FOUNDER",
    name: "Co-Founder",
    description: "High-level platform administrator with broad access, excluding protected Founder-only controls.",
    hierarchyLevel: 10,
    isSystemRole: true,
    isOwner: false,
    editable: true,
  },
  FOUNDER: {
    code: "FOUNDER",
    name: "Founder",
    description: "Platform Owner with complete protected authority across Edclipse.",
    hierarchyLevel: 1,
    isSystemRole: true,
    isOwner: true,
    editable: false,
  },
};

// -----------------------------------------------------------------------------
// CANONICAL DEFAULT ROLE PRESETS (Part 34: Least Privilege)
// -----------------------------------------------------------------------------

export const DEFAULT_ROLE_PERMISSIONS_3_0: Record<StaffRoleCode3, string[]> = {
  SUPPORT: [
    "support.ticket.view",
    "support.ticket.reply",
    "student.basic_view",
  ],

  MODERATOR: [
    "users.view",
    "student.view",
    "student.basic_view",
    "users.approve",
    "users.reject",
    "support.ticket.view",
    "support.ticket.reply",
    "support.ticket.resolve",
    "courses.view",
    "faq.view",
    "homepage.view",
  ],

  HEAD_MODERATOR: [
    // All Moderator permissions
    "users.view",
    "student.view",
    "student.basic_view",
    "users.approve",
    "users.reject",
    "support.ticket.view",
    "support.ticket.reply",
    "support.ticket.resolve",
    "courses.view",
    "faq.view",
    "homepage.view",
    // Escalation & supervisory additions
    "users.suspend",
    "users.reactivate",
    "student.membership.view",
    "users.sessions.view",
    "support.ticket.assign",
    "support.ticket.internal_note",
    "support.ticket.reopen",
    "support.ticket.escalate",
    "support.view_payment_context",
    "faq.manage",
    "audit.view",
  ],

  ADMINISTRATOR: [
    // Users & Support
    "users.view",
    "student.view",
    "student.basic_view",
    "student.region.view",
    "student.membership.view",
    "users.sessions.view",
    "users.sessions.revoke",
    "users.approve",
    "users.reject",
    "users.suspend",
    "users.reactivate",
    "support.ticket.view",
    "support.ticket.reply",
    "support.ticket.assign",
    "support.ticket.internal_note",
    "support.ticket.resolve",
    "support.ticket.reopen",
    "support.ticket.escalate",
    "support.view_payment_context",
    // Curriculum & Content
    "courses.view",
    "courses.create",
    "courses.edit",
    "courses.manage",
    "courses.structure.manage",
    "courses.lecture.manage",
    "courses.publish",
    "content.view",
    "content.manage",
    "homepage.view",
    "homepage.manage",
    "faq.view",
    "faq.manage",
    // Memberships, Orders & Subscriptions
    "membership.tiers.view",
    "membership.access_matrix.view",
    "orders.view",
    "orders.manage",
    "subscriptions.view",
    "subscriptions.grant",
    // Viewing financial & platform states
    "payments.view",
    "wallet.view",
    "staff.view",
    "features.view",
    "settings.view",
    "audit.view",
    "approvals.view",
  ],

  HEAD_ADMINISTRATOR: [
    // Administrator base
    "users.view",
    "student.view",
    "student.basic_view",
    "student.region.view",
    "student.membership.view",
    "student.membership.edit",
    "student.region.manage",
    "users.sessions.view",
    "users.sessions.revoke",
    "users.approve",
    "users.reject",
    "users.suspend",
    "users.reactivate",
    "support.ticket.view",
    "support.ticket.reply",
    "support.ticket.assign",
    "support.ticket.internal_note",
    "support.ticket.resolve",
    "support.ticket.reopen",
    "support.ticket.escalate",
    "support.view_payment_context",
    "courses.view",
    "courses.create",
    "courses.edit",
    "courses.manage",
    "courses.structure.manage",
    "courses.lecture.manage",
    "courses.publish",
    "content.view",
    "content.manage",
    "homepage.view",
    "homepage.manage",
    "faq.view",
    "faq.manage",
    "membership.tiers.view",
    "membership.tiers.manage",
    "membership.access_matrix.view",
    "membership.access_matrix.manage",
    "orders.view",
    "orders.manage",
    "subscriptions.view",
    "subscriptions.manage",
    "subscriptions.grant",
    "payments.view",
    "payments.verify",
    "payments.reject",
    "wallet.view",
    "wallet.verify_topup",
    // Senior Staff & Platform Administration
    "staff.view",
    "staff.invite",
    "staff.transfer",
    "staff.permission.edit",
    "staff.team.manage",
    "features.view",
    "security.view",
    "settings.view",
    "settings.manage",
    "audit.view",
    "approvals.view",
    "approvals.decide",
  ],

  CO_FOUNDER: [
    // Support Desk (all operational)
    "support.ticket.view",
    "support.ticket.reply",
    "support.ticket.assign",
    "support.ticket.internal_note",
    "support.ticket.resolve",
    "support.ticket.reopen",
    "support.ticket.escalate",
    "support.view_payment_context",
    // Users & Accounts
    "users.view",
    "student.view",
    "student.basic_view",
    "student.sensitive_view",
    "student.region.view",
    "student.membership.view",
    "student.membership.edit",
    "student.region.manage",
    "users.sessions.view",
    "users.sessions.revoke",
    "users.approve",
    "users.reject",
    "users.suspend",
    "users.reactivate",
    // Courses & Curriculum (excluding destructive courses.delete)
    "courses.view",
    "courses.create",
    "courses.edit",
    "courses.manage",
    "courses.structure.manage",
    "courses.lecture.manage",
    "courses.publish",
    "content.view",
    "content.manage",
    // Homepage & Content
    "homepage.view",
    "homepage.manage",
    "faq.view",
    "faq.manage",
    // Memberships, Orders & Subscriptions
    "membership.tiers.view",
    "membership.tiers.manage",
    "membership.access_matrix.view",
    "membership.access_matrix.manage",
    "orders.view",
    "orders.manage",
    "subscriptions.view",
    "subscriptions.manage",
    "subscriptions.grant",
    // Orders & Financial Visibility (reject allowed, but verify/void/refund/wallet adjust require explicit grant)
    "payments.view",
    "payments.reject",
    "wallet.view",
    // Staff & Operations (excluding staff.remove, staff.permission.edit, staff.role.manage, staff.branch.manage)
    "staff.view",
    "staff.invite",
    "staff.suspend",
    "staff.restore",
    "staff.transfer",
    "staff.team.manage",
    // Feature Controls (excluding features.killswitch)
    "features.view",
    "features.manage",
    // Approvals & Security Operations (excluding security.break_glass)
    "approvals.view",
    "approvals.decide",
    "security.view",
    "security.manage",
    // Audit & Visibility (excluding settings.manage)
    "audit.view",
    "settings.view",
  ],

  FOUNDER: PERMISSION_REGISTRY.map((p) => p.id),
};

// -----------------------------------------------------------------------------
// BACKWARD COMPATIBLE EXPORTS & BRANCH CEILINGS
// -----------------------------------------------------------------------------

export const BRANCH_CEILINGS: Record<string, string[]> = {
  PLATFORM: [
    "courses.view", "courses.create", "courses.edit", "courses.manage", "courses.structure.manage", "courses.lecture.manage", "courses.publish", "courses.delete",
    "content.view", "content.manage",
    "homepage.view", "homepage.manage",
    "faq.view", "faq.manage",
    "membership.tiers.view", "membership.tiers.manage", "membership.access_matrix.view", "membership.access_matrix.manage",
    "users.view", "users.sessions.view", "users.sessions.revoke", "users.approve", "users.reject", "users.suspend", "users.reactivate", "users.delete",
    "student.view", "student.basic_view", "student.region.view", "student.membership.view", "student.region.manage",
    "subscriptions.view", "subscriptions.grant",
    "support.ticket.view", "support.ticket.reply", "support.ticket.reopen",
    "staff.view", "staff.invite", "staff.permission.edit", "staff.role.manage", "staff.team.manage",
    "features.view",
    "audit.view",
    "settings.view",
    "approvals.view",
  ],
  BILLING: [
    "payments.view", "payments.verify", "payments.reject", "payments.void", "payments.refund",
    "wallet.view", "wallet.verify_topup", "wallet.adjust",
    "orders.view", "orders.manage",
    "subscriptions.view", "subscriptions.manage",
    "membership.tiers.view", "membership.tiers.manage", "membership.access_matrix.view", "membership.access_matrix.manage",
    "users.view", "student.view", "student.basic_view", "student.region.view", "student.membership.view", "student.membership.edit", "student.region.manage",
    "support.ticket.view", "support.ticket.reply", "support.ticket.reopen", "support.view_payment_context",
    "staff.view", "staff.invite", "staff.permission.edit", "staff.team.manage",
    "audit.view",
    "approvals.view", "approvals.decide",
  ],
  SUPPORT: [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign", "support.ticket.internal_note",
    "support.ticket.resolve", "support.ticket.reopen", "support.ticket.escalate", "support.view_payment_context",
    "student.view", "student.basic_view", "student.region.view", "student.membership.view",
    "orders.view", "courses.view", "subscriptions.view",
    "staff.view", "staff.invite", "staff.team.manage",
    "approvals.view",
  ],
};

export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  ...DEFAULT_ROLE_PERMISSIONS_3_0,

  // Legacy mappings for backwards compatibility
  PLATFORM_ADMIN: DEFAULT_ROLE_PERMISSIONS_3_0.ADMINISTRATOR,
  PLATFORM_MANAGER: DEFAULT_ROLE_PERMISSIONS_3_0.HEAD_MODERATOR,
  CONTENT_MANAGER: ["courses.view", "courses.edit", "content.view", "content.manage", "faq.view"],
  PLATFORM_MODERATOR: DEFAULT_ROLE_PERMISSIONS_3_0.MODERATOR,

  BILLING_ADMIN: DEFAULT_ROLE_PERMISSIONS_3_0.HEAD_ADMINISTRATOR,
  BILLING_MANAGER: [
    "payments.view", "payments.verify", "payments.reject",
    "wallet.view", "wallet.verify_topup",
    "orders.view", "orders.manage",
    "subscriptions.view", "subscriptions.manage",
    "users.view", "student.view", "student.basic_view", "student.membership.view",
    "support.ticket.view", "support.ticket.reply", "support.view_payment_context",
    "staff.view", "audit.view", "approvals.view",
  ],
  PAYMENTS_SPECIALIST: [
    "payments.view", "payments.verify", "payments.reject",
    "wallet.view", "wallet.verify_topup",
    "orders.view", "student.view", "student.basic_view",
    "support.ticket.view", "support.ticket.reply", "support.view_payment_context",
  ],
  BILLING_SUPPORT: [
    "payments.view", "wallet.view", "orders.view", "student.basic_view",
    "support.ticket.view", "support.ticket.reply", "support.view_payment_context",
  ],

  SUPPORT_ADMIN: DEFAULT_ROLE_PERMISSIONS_3_0.HEAD_ADMINISTRATOR,
  SUPPORT_MANAGER: DEFAULT_ROLE_PERMISSIONS_3_0.HEAD_MODERATOR,
  SENIOR_SUPPORT_AGENT: DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT,
  SUPPORT_AGENT: DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT,
};

export const ALL_PERMISSIONS = PERMISSION_REGISTRY;
export const OWNER_ONLY_PERMISSIONS = PERMISSION_REGISTRY.filter((p) => p.isOwnerOnly).map((p) => p.id);
export const PERMISSION_CATEGORIES = Array.from(new Set(PERMISSION_REGISTRY.map((p) => p.category)));
export const PERMISSION_MODULES = Array.from(new Set(PERMISSION_REGISTRY.map((p) => p.module)));

export const PERMISSION_MAP = new Map<string, PermissionDefinition>(
  PERMISSION_REGISTRY.map((p) => [p.id, p])
);

/**
 * Helper to group permissions by module and type (VIEW, MANAGE, ACTIONS)
 */
export function getPermissionsByModule(): Record<string, { view: PermissionDefinition[]; manage: PermissionDefinition[]; actions: PermissionDefinition[] }> {
  const grouped: Record<string, { view: PermissionDefinition[]; manage: PermissionDefinition[]; actions: PermissionDefinition[] }> = {};

  for (const p of PERMISSION_REGISTRY) {
    if (!grouped[p.module]) {
      grouped[p.module] = { view: [], manage: [], actions: [] };
    }
    if (p.type === "VIEW") grouped[p.module].view.push(p);
    else if (p.type === "MANAGE") grouped[p.module].manage.push(p);
    else grouped[p.module].actions.push(p);
  }

  return grouped;
}

/**
 * Fast search helper for permissions by label, description, or id
 */
export function searchPermissions(query: string): PermissionDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return PERMISSION_REGISTRY;
  return PERMISSION_REGISTRY.filter(
    (p) =>
      p.label.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.module.toLowerCase().includes(q)
  );
}

// ============================================================================
// STAFF & PERMISSIONS 4.0 CAPABILITY FOUNDATION EXPORTS
// ============================================================================
export * from "./capability-registry-4-0";
export * from "./legacy-mapping-4-0";
export * from "./effective-4-0";
export * from "./shadow-evaluator-4-0";
