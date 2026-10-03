/**
 * Centralized Permission Registry for Edclipse Platform Staff Operations 2.0
 *
 * Rules:
 * - SUPER_ADMIN is the unique platform owner and holds all permissions implicitly.
 * - PLATFORM, BILLING, and SUPPORT branches enforce strict PERMISSION CEILINGS.
 * - Roles define default baseline permissions within their branch ceiling.
 * - Individual staff overrides (ALLOW / DENY) can customize baseline permissions but CANNOT exceed branch ceilings.
 * - Temporary permissions provide time-bound access, automatically expiring based on server time.
 * - TEAM MEMBERSHIP NEVER GRANTS SECURITY PERMISSIONS.
 * - Owner-only capabilities are marked `isOwnerOnly: true` and cannot be delegated or granted to lower roles.
 */

export type RiskLevel = "STANDARD" | "SENSITIVE" | "HIGH_RISK" | "OWNER_ONLY";

export interface PermissionDefinition {
  id: string;
  category: string;
  label: string;
  description: string;
  riskLevel: RiskLevel;
  dependencies?: string[];
  isOwnerOnly?: boolean;
  isDelegatable?: boolean;
}

export const PERMISSION_REGISTRY: PermissionDefinition[] = [
  // 1. Support & Inquiries
  {
    id: "support.ticket.view",
    category: "Support",
    label: "View Support Tickets",
    description: "Access the staff support queue and read student conversation threads.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "support.ticket.reply",
    category: "Support",
    label: "Reply to Support Tickets",
    description: "Post student-visible messages to support conversations.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.assign",
    category: "Support",
    label: "Assign Support Tickets",
    description: "Assign tickets to self or delegate across support team members.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.internal_note",
    category: "Support",
    label: "Post Internal Notes",
    description: "Add private, staff-only notes to support conversation threads.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.resolve",
    category: "Support",
    label: "Resolve & Close Tickets",
    description: "Mark student inquiries as resolved or closed with resolution notes.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.escalate",
    category: "Support",
    label: "Escalate Support Tickets",
    description: "Escalate tickets requiring higher-tier specialist or administrative authority.",
    riskLevel: "SENSITIVE",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.ticket.handover",
    category: "Support",
    label: "Hand Over Support Tickets",
    description: "Transfer operational ticket context and summary to another staff member or team.",
    riskLevel: "STANDARD",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },
  {
    id: "support.view_payment_context",
    category: "Support",
    label: "View Payment Context in Support",
    description: "Access linked order, deposit slip, and payment summaries inside support tickets.",
    riskLevel: "SENSITIVE",
    dependencies: ["support.ticket.view"],
    isDelegatable: true,
  },

  // 2. Students & Users
  {
    id: "student.view",
    category: "Students",
    label: "View Student Directory",
    description: "Search learners, inspect progress profiles, and view account statuses.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "student.basic_view",
    category: "Students",
    label: "View Basic Student Info",
    description: "Inspect student basic identity, email, name, and regional pricing tier.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "student.sensitive_view",
    category: "Students",
    label: "View Sensitive Student Details",
    description: "Inspect student security details, session history, and administrative audit trails.",
    riskLevel: "HIGH_RISK",
    dependencies: ["student.view"],
    isDelegatable: false,
  },
  {
    id: "student.membership.view",
    category: "Students",
    label: "View Student Memberships",
    description: "Inspect student subscription periods, active quotas, and tier expirations.",
    riskLevel: "STANDARD",
    dependencies: ["student.view"],
    isDelegatable: true,
  },
  {
    id: "student.membership.edit",
    category: "Students",
    label: "Modify Student Memberships",
    description: "Manually extend, grant, or revoke student subscription tiers.",
    riskLevel: "SENSITIVE",
    dependencies: ["student.membership.view"],
    isDelegatable: true,
  },
  {
    id: "users.view",
    category: "Users",
    label: "View User Accounts",
    description: "Browse the full user directory and view account verification states.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "users.approve",
    category: "Users",
    label: "Approve User Accounts",
    description: "Review pending applicants and approve accounts into active membership.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.reject",
    category: "Users",
    label: "Reject User Accounts",
    description: "Decline pending access requests with mandatory structured reason.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.suspend",
    category: "Users",
    label: "Suspend User Accounts",
    description: "Suspend learner accounts with reason and evict active sessions.",
    riskLevel: "HIGH_RISK",
    dependencies: ["users.view"],
    isDelegatable: true,
  },
  {
    id: "users.reactivate",
    category: "Users",
    label: "Reactivate User Accounts",
    description: "Restore access to suspended or rejected learner accounts.",
    riskLevel: "SENSITIVE",
    dependencies: ["users.view"],
    isDelegatable: true,
  },

  // 3. Courses & Curriculum
  {
    id: "courses.view",
    category: "Courses",
    label: "View Courses",
    description: "Browse course curriculum, sections, and lecture video details.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "courses.create",
    category: "Courses",
    label: "Create Courses",
    description: "Author new course titles, slugs, and preliminary syllabi.",
    riskLevel: "STANDARD",
    dependencies: ["courses.view"],
    isDelegatable: true,
  },
  {
    id: "courses.edit",
    category: "Courses",
    label: "Edit Course Metadata & Content",
    description: "Modify course details, descriptions, learning tags, and section ordering.",
    riskLevel: "STANDARD",
    dependencies: ["courses.view"],
    isDelegatable: true,
  },
  {
    id: "courses.manage",
    category: "Courses",
    label: "Manage Full Curriculum",
    description: "Create, reorder, and configure lectures, videos, and attachments.",
    riskLevel: "SENSITIVE",
    dependencies: ["courses.view", "courses.edit"],
    isDelegatable: true,
  },
  {
    id: "courses.publish",
    category: "Courses",
    label: "Publish & Unpublish Courses",
    description: "Transition course states between DRAFT, PUBLISHED, and ARCHIVED.",
    riskLevel: "SENSITIVE",
    dependencies: ["courses.view"],
    isDelegatable: true,
  },
  {
    id: "courses.delete",
    category: "Courses",
    label: "Delete Courses",
    description: "Permanently delete courses and associated lecture records.",
    riskLevel: "HIGH_RISK",
    dependencies: ["courses.view", "courses.manage"],
    isDelegatable: false,
  },
  {
    id: "content.view",
    category: "Courses",
    label: "View Curriculum Content",
    description: "Access curriculum tree, video providers, and lecture assets.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "content.manage",
    category: "Courses",
    label: "Manage Curriculum Content",
    description: "Upload videos, configure Bunny Stream IDs, and update attachments.",
    riskLevel: "SENSITIVE",
    dependencies: ["content.view"],
    isDelegatable: true,
  },
  {
    id: "tracks.view",
    category: "Courses",
    label: "View Specialized Tracks",
    description: "Browse curated learning tracks and sequenced syllabi.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "tracks.manage",
    category: "Courses",
    label: "Manage Specialized Tracks",
    description: "Create and update structured learning paths and course sequences.",
    riskLevel: "SENSITIVE",
    dependencies: ["tracks.view"],
    isDelegatable: true,
  },
  {
    id: "homepage.view",
    category: "Content",
    label: "View Homepage Layouts",
    description: "Preview homepage layouts, modular rows, and banner configurations.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "homepage.manage",
    category: "Content",
    label: "Manage Homepage CMS",
    description: "Edit dynamic storefront sections, promotional carousels, and announcements.",
    riskLevel: "SENSITIVE",
    dependencies: ["homepage.view"],
    isDelegatable: true,
  },
  {
    id: "faq.view",
    category: "Content",
    label: "View Help Center FAQs",
    description: "Browse support knowledge base and FAQ entries.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "faq.manage",
    category: "Content",
    label: "Manage Help Center FAQs",
    description: "Create, edit, and reorder public FAQ articles and categories.",
    riskLevel: "STANDARD",
    dependencies: ["faq.view"],
    isDelegatable: true,
  },

  // 4. Payments & Financial Operations
  {
    id: "payments.view",
    category: "Payments",
    label: "View Payments Ledger",
    description: "Inspect incoming payment transactions, receipts, and order histories.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "payments.verify",
    category: "Payments",
    label: "Verify Payments & Bank Deposits",
    description: "Approve manual payments, match bank slips, and credit entitlements.",
    riskLevel: "HIGH_RISK",
    dependencies: ["payments.view"],
    isDelegatable: true,
  },
  {
    id: "payments.reject",
    category: "Payments",
    label: "Reject Payments",
    description: "Decline pending payment requests with a structured reason.",
    riskLevel: "SENSITIVE",
    dependencies: ["payments.view"],
    isDelegatable: true,
  },
  {
    id: "payments.void",
    category: "Payments",
    label: "Void Payments",
    description: "Void previously verified payments and roll back credited entitlements.",
    riskLevel: "HIGH_RISK",
    dependencies: ["payments.view"],
    isDelegatable: false,
  },
  {
    id: "payments.refund",
    category: "Payments",
    label: "Refund Payments",
    description: "Authorize payment refunds and reconcile ledger balances.",
    riskLevel: "HIGH_RISK",
    dependencies: ["payments.view"],
    isDelegatable: false,
  },

  // 5. Wallet & Balances
  {
    id: "wallet.view",
    category: "Wallet",
    label: "View Student Wallets",
    description: "Inspect student wallet balances, currencies, and WalletEra history.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "wallet.verify_topup",
    category: "Wallet",
    label: "Verify Wallet Top-Ups",
    description: "Approve wallet top-up transactions and credit ledger balances.",
    riskLevel: "HIGH_RISK",
    dependencies: ["wallet.view"],
    isDelegatable: true,
  },
  {
    id: "wallet.adjust",
    category: "Wallet",
    label: "Adjust Wallet Balances",
    description: "Manually credit or debit student wallet balances with mandatory reason.",
    riskLevel: "HIGH_RISK",
    dependencies: ["wallet.view"],
    isDelegatable: false,
  },

  // 6. Orders & Subscriptions
  {
    id: "orders.view",
    category: "Orders",
    label: "View Orders",
    description: "Inspect student purchase orders and subscription records.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "orders.manage",
    category: "Orders",
    label: "Manage Orders",
    description: "Cancel, reprocess, or adjust student order records.",
    riskLevel: "SENSITIVE",
    dependencies: ["orders.view"],
    isDelegatable: true,
  },
  {
    id: "subscriptions.view",
    category: "Subscriptions",
    label: "View Subscriptions",
    description: "View active subscription periods, allowances, and expiration dates.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "subscriptions.manage",
    category: "Subscriptions",
    label: "Manage Subscriptions",
    description: "Extend, expire, or adjust subscription periods and free course quotas.",
    riskLevel: "SENSITIVE",
    dependencies: ["subscriptions.view"],
    isDelegatable: true,
  },
  {
    id: "subscriptions.grant",
    category: "Subscriptions",
    label: "Grant Complimentary Subscriptions",
    description: "Manually grant free memberships or complimentary courses to learners.",
    riskLevel: "SENSITIVE",
    dependencies: ["subscriptions.view"],
    isDelegatable: true,
  },

  // 7. Staff Operations & RBAC
  {
    id: "staff.view",
    category: "Staff",
    label: "View Staff & Teams",
    description: "Browse platform staff directory, active roles, branch assignments, and teams.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "staff.invite",
    category: "Staff",
    label: "Invite Staff Members",
    description: "Dispatch invitations for subordinate roles within branch authority.",
    riskLevel: "SENSITIVE",
    dependencies: ["staff.view"],
    isDelegatable: true,
  },
  {
    id: "staff.suspend",
    category: "Staff",
    label: "Suspend Staff Access",
    description: "Temporarily freeze staff privileged console access without deleting account.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.restore",
    category: "Staff",
    label: "Restore Suspended Staff",
    description: "Re-enable privileged console access for suspended staff accounts.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.remove",
    category: "Staff",
    label: "Remove From Staff",
    description: "Revoke staff privileges and revert user to standard student account safely.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.transfer",
    category: "Staff",
    label: "Transfer Staff Branch / Team",
    description: "Transfer staff members across teams or coordinate branch migrations.",
    riskLevel: "SENSITIVE",
    dependencies: ["staff.view"],
    isDelegatable: true,
  },
  {
    id: "staff.permission.edit",
    category: "Staff",
    label: "Edit Staff Permissions & Overrides",
    description: "Configure individual ALLOW/DENY staff overrides within branch ceilings.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.role.manage",
    category: "Staff",
    label: "Manage Roles & Defaults",
    description: "Create custom roles and configure default role baseline permissions.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },
  {
    id: "staff.team.manage",
    category: "Staff",
    label: "Manage Operational Teams",
    description: "Create operational teams, assign team leads, and manage member routing.",
    riskLevel: "SENSITIVE",
    dependencies: ["staff.view"],
    isDelegatable: true,
  },
  {
    id: "staff.branch.manage",
    category: "Staff",
    label: "Manage Branches",
    description: "Inspect administrative branches and manage branch leadership assignments.",
    riskLevel: "HIGH_RISK",
    dependencies: ["staff.view"],
    isDelegatable: false,
  },

  // 8. Platform Features & Kill Switches
  {
    id: "features.view",
    category: "Features",
    label: "View Feature Controls",
    description: "Inspect active feature flags, rollout percentages, and kill switch statuses.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "features.manage",
    category: "Features",
    label: "Toggle Platform Features",
    description: "Modify feature flags and configure user beta test overrides.",
    riskLevel: "HIGH_RISK",
    dependencies: ["features.view"],
    isDelegatable: false,
  },
  {
    id: "features.killswitch",
    category: "Features",
    label: "Invoke Emergency Kill Switch",
    description: "Instantly disable critical platform components during security incidents.",
    riskLevel: "HIGH_RISK",
    dependencies: ["features.view", "features.manage"],
    isDelegatable: false,
  },

  // 9. Approvals & Temporary Access
  {
    id: "approvals.view",
    category: "Approvals",
    label: "View Approval Center",
    description: "Browse pending permission requests and sensitive action approval queues.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "approvals.decide",
    category: "Approvals",
    label: "Approve / Deny Requests",
    description: "Grant temporary permissions or approve sensitive high-risk actions under four-eyes rule.",
    riskLevel: "HIGH_RISK",
    dependencies: ["approvals.view"],
    isDelegatable: false,
  },

  // 10. Security & Audit
  {
    id: "security.view",
    category: "Security",
    label: "View Staff Security Center",
    description: "Inspect active staff sessions, 2FA compliance, and security activity signals.",
    riskLevel: "SENSITIVE",
    isDelegatable: true,
  },
  {
    id: "security.manage",
    category: "Security",
    label: "Manage Staff Sessions",
    description: "Revoke compromised staff sessions remotely or enforce multi-device logouts.",
    riskLevel: "HIGH_RISK",
    dependencies: ["security.view"],
    isDelegatable: false,
  },
  {
    id: "security.break_glass",
    category: "Security",
    label: "Break-Glass Emergency Access",
    description: "Activate short-lived emergency override access with mandatory justification.",
    riskLevel: "HIGH_RISK",
    dependencies: ["security.view"],
    isDelegatable: false,
  },
  {
    id: "audit.view",
    category: "Audit",
    label: "View Audit Trails",
    description: "Review immutable security audit records and administrative actions.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "settings.view",
    category: "Settings",
    label: "View Platform Settings",
    description: "Inspect general platform configurations, branding, and playback rules.",
    riskLevel: "STANDARD",
    isDelegatable: true,
  },
  {
    id: "settings.manage",
    category: "Settings",
    label: "Manage Platform Settings",
    description: "Update platform configuration parameters, branding, and watermarking rules.",
    riskLevel: "HIGH_RISK",
    dependencies: ["settings.view"],
    isDelegatable: false,
  },

  // 11. LOCKED OWNER-ONLY CAPABILITIES (Cannot be delegated or granted to any lower tier)
  {
    id: "branch.ceiling.edit",
    category: "Owner Only",
    label: "Edit Branch Permission Ceilings",
    description: "Configure maximum authority boundaries for Platform, Billing, or Support branches.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "staff.assign_super_admin",
    category: "Owner Only",
    label: "Assign Super Admin Ownership",
    description: "Permanently locked: Super Admin ownership is unique and cannot be shared or granted.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "owner.change_email",
    category: "Owner Only",
    label: "Change Platform Owner Identity",
    description: "Permanently locked: Requires verified primary owner identity and 2-step verification.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "security.master_bypass",
    category: "Owner Only",
    label: "Master Security Override",
    description: "Permanently locked: Unique owner prerogative.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
  {
    id: "audit.purge",
    category: "Owner Only",
    label: "Purge Audit Trails",
    description: "Permanently locked: Audit logs are immutable and cannot be purged by staff.",
    riskLevel: "OWNER_ONLY",
    isOwnerOnly: true,
    isDelegatable: false,
  },
];

/**
 * Hardcoded Branch Ceilings:
 * Owner enforces the maximum possible permissions that can EVER be delegated to a branch.
 */
export const BRANCH_CEILINGS: Record<string, string[]> = {
  PLATFORM: [
    "courses.view", "courses.create", "courses.edit", "courses.manage", "courses.publish", "courses.delete",
    "content.view", "content.manage",
    "tracks.view", "tracks.manage",
    "homepage.view", "homepage.manage",
    "faq.view", "faq.manage",
    "users.view", "users.approve", "users.reject", "users.suspend", "users.reactivate",
    "student.view", "student.basic_view", "student.membership.view",
    "subscriptions.view", "subscriptions.grant",
    "support.ticket.view", "support.ticket.reply",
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
    "users.view", "student.view", "student.basic_view", "student.membership.view", "student.membership.edit",
    "support.ticket.view", "support.ticket.reply", "support.view_payment_context",
    "staff.view", "staff.invite", "staff.permission.edit", "staff.team.manage",
    "audit.view",
    "approvals.view", "approvals.decide",
  ],
  SUPPORT: [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign", "support.ticket.internal_note",
    "support.ticket.resolve", "support.ticket.escalate", "support.ticket.handover", "support.view_payment_context",
    "student.view", "student.basic_view", "student.membership.view",
    "orders.view", "courses.view", "subscriptions.view",
    "staff.view", "staff.invite", "staff.team.manage",
    "approvals.view",
  ],
};

/**
 * Sensible default baseline permissions per platform staff role.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  // Platform Branch Roles
  PLATFORM_ADMIN: [
    "users.view", "users.approve", "users.reject", "users.suspend", "users.reactivate",
    "student.view", "student.basic_view", "student.membership.view",
    "courses.view", "courses.create", "courses.edit", "courses.manage", "courses.publish",
    "content.view", "content.manage",
    "tracks.view", "tracks.manage",
    "homepage.view", "homepage.manage",
    "faq.view", "faq.manage",
    "subscriptions.view", "subscriptions.grant",
    "support.ticket.view", "support.ticket.reply",
    "staff.view", "staff.invite", "staff.team.manage",
    "features.view",
    "audit.view",
    "settings.view",
    "approvals.view",
  ],
  PLATFORM_MANAGER: [
    "users.view", "student.view", "student.basic_view",
    "courses.view", "courses.create", "courses.edit", "courses.manage",
    "content.view", "content.manage",
    "tracks.view", "tracks.manage",
    "homepage.view", "faq.view", "faq.manage",
    "support.ticket.view", "support.ticket.reply",
    "staff.view",
  ],
  CONTENT_MANAGER: [
    "courses.view", "courses.edit", "content.view", "content.manage", "tracks.view", "faq.view",
  ],
  PLATFORM_MODERATOR: [
    "users.view", "courses.view", "faq.view", "support.ticket.view", "support.ticket.reply",
  ],

  // Billing Branch Roles
  BILLING_ADMIN: [
    "payments.view", "payments.verify", "payments.reject", "payments.void", "payments.refund",
    "wallet.view", "wallet.verify_topup", "wallet.adjust",
    "orders.view", "orders.manage",
    "subscriptions.view", "subscriptions.manage",
    "users.view", "student.view", "student.basic_view", "student.membership.view", "student.membership.edit",
    "support.ticket.view", "support.ticket.reply", "support.view_payment_context",
    "staff.view", "staff.invite", "staff.team.manage",
    "audit.view",
    "approvals.view", "approvals.decide",
  ],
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

  // Support Branch Roles
  SUPPORT_ADMIN: [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign", "support.ticket.internal_note",
    "support.ticket.resolve", "support.ticket.escalate", "support.ticket.handover", "support.view_payment_context",
    "student.view", "student.basic_view", "student.membership.view",
    "orders.view", "courses.view", "subscriptions.view",
    "staff.view", "staff.invite", "staff.team.manage",
    "approvals.view",
  ],
  SUPPORT_MANAGER: [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign", "support.ticket.internal_note",
    "support.ticket.resolve", "support.ticket.escalate", "support.ticket.handover", "support.view_payment_context",
    "student.view", "student.basic_view", "student.membership.view",
    "orders.view", "courses.view", "subscriptions.view",
    "staff.view", "staff.team.manage",
  ],
  SENIOR_SUPPORT_AGENT: [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign", "support.ticket.internal_note",
    "support.ticket.resolve", "support.ticket.escalate", "support.ticket.handover", "support.view_payment_context",
    "student.view", "student.basic_view",
    "orders.view", "courses.view",
  ],
  SUPPORT_AGENT: [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign", "support.ticket.internal_note",
    "support.ticket.resolve", "support.ticket.escalate", "support.ticket.handover", "support.view_payment_context",
    "student.basic_view",
    "orders.view", "courses.view",
  ],
};

export const ALL_PERMISSIONS = PERMISSION_REGISTRY;
export const OWNER_ONLY_PERMISSIONS = PERMISSION_REGISTRY.filter((p) => p.isOwnerOnly).map((p) => p.id);
export const PERMISSION_CATEGORIES = Array.from(new Set(PERMISSION_REGISTRY.map((p) => p.category)));

/**
 * Fast lookup map for permission metadata by permission ID.
 */
export const PERMISSION_MAP = new Map<string, PermissionDefinition>(
  PERMISSION_REGISTRY.map((p) => [p.id, p])
);
