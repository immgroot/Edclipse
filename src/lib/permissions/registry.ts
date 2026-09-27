/**
 * Centralized Permission Registry for Edclipse Platform Staff
 *
 * Rules:
 * - SUPER_ADMIN is the unique platform owner and holds all permissions implicitly.
 * - PLATFORM_ADMIN, BILLING_ADMIN, and SUPPORT_AGENT have sensible DEFAULT permissions.
 * - Super Admin can edit role defaults and set individual staff overrides (ALLOW / DENY).
 * - Owner-only permissions are marked `isOwnerOnly: true` and CANNOT be toggled or granted to lower roles.
 */

export interface PermissionDefinition {
  id: string;
  category: string;
  label: string;
  description: string;
  isOwnerOnly?: boolean;
}

export const PERMISSION_REGISTRY: PermissionDefinition[] = [
  // 1. Users & Accounts
  {
    id: "users.view",
    category: "Users",
    label: "View Users",
    description: "Browse the user directory, search learners, and view account statuses.",
  },
  {
    id: "users.approve",
    category: "Users",
    label: "Approve Users",
    description: "Review pending applicants and approve accounts into active membership.",
  },
  {
    id: "users.reject",
    category: "Users",
    label: "Reject Users",
    description: "Decline pending access requests with mandatory structured reason.",
  },
  {
    id: "users.suspend",
    category: "Users",
    label: "Suspend Users",
    description: "Suspend active learners with reason and immediately evict active sessions.",
  },
  {
    id: "users.reactivate",
    category: "Users",
    label: "Reactivate Users",
    description: "Restore access to suspended or rejected learner accounts.",
  },
  {
    id: "users.delete",
    category: "Users",
    label: "Delete Users Permanently",
    description: "Permanently delete learner accounts and anonymize financial records.",
  },

  // 2. Courses & Curriculum
  {
    id: "courses.view",
    category: "Courses",
    label: "View Courses",
    description: "Browse course curriculum, sections, and lecture details.",
  },
  {
    id: "courses.manage",
    category: "Courses",
    label: "Manage Courses",
    description: "Create, edit, reorder, publish, and delete courses, sections, and lectures.",
  },

  // 3. Payments & Accounting
  {
    id: "payments.view",
    category: "Payments",
    label: "View Payments",
    description: "View financial ledger, payment requests, and transaction histories.",
  },
  {
    id: "payments.verify",
    category: "Payments",
    label: "Verify Payments",
    description: "Approve manual payments, credit wallets, and activate subscriptions.",
  },
  {
    id: "payments.reject",
    category: "Payments",
    label: "Reject Payments",
    description: "Decline pending payment requests with a structured reason.",
  },
  {
    id: "payments.void",
    category: "Payments",
    label: "Void Payments",
    description: "Void previously verified payments and reconcile entitlements.",
  },

  // 4. Wallet & Balances
  {
    id: "wallet.view",
    category: "Wallet",
    label: "View Wallets",
    description: "Inspect student wallet balances and ledger transaction histories.",
  },
  {
    id: "wallet.verify_topup",
    category: "Wallet",
    label: "Verify Top-Ups",
    description: "Verify student wallet top-up orders and credit ledger balances.",
  },
  {
    id: "wallet.adjust",
    category: "Wallet",
    label: "Adjust Wallet Balances",
    description: "Manually credit or debit student wallets with mandatory reason.",
  },

  // 5. Orders & Subscriptions
  {
    id: "orders.view",
    category: "Orders",
    label: "View Orders",
    description: "Inspect subscription orders and top-up requests.",
  },
  {
    id: "orders.manage",
    category: "Orders",
    label: "Manage Orders",
    description: "Cancel, reprocess, or adjust student order records.",
  },
  {
    id: "subscriptions.view",
    category: "Subscriptions",
    label: "View Subscriptions",
    description: "View student active subscription periods, allowances, and expiration dates.",
  },
  {
    id: "subscriptions.manage",
    category: "Subscriptions",
    label: "Manage Subscriptions",
    description: "Extend, expire, or adjust student subscription periods and quotas.",
  },
  {
    id: "subscriptions.grant",
    category: "Subscriptions",
    label: "Grant Complimentary Subscriptions",
    description: "Manually grant free memberships or complimentary courses to learners.",
  },

  // 6. Support & Inquiries
  {
    id: "support.view",
    category: "Support",
    label: "View Support Tickets",
    description: "Access the staff support queue and read student conversation threads.",
  },
  {
    id: "support.reply",
    category: "Support",
    label: "Reply to Support Tickets",
    description: "Post messages and internal staff notes to support conversations.",
  },
  {
    id: "support.assign",
    category: "Support",
    label: "Assign Support Tickets",
    description: "Assign tickets to self or delegate them across support staff.",
  },
  {
    id: "support.resolve",
    category: "Support",
    label: "Resolve & Close Tickets",
    description: "Mark student inquiries as resolved or closed.",
  },
  {
    id: "support.view_payment_context",
    category: "Support",
    label: "View Payment Context in Support",
    description: "Access linked order/payment summaries inside support conversations.",
  },

  // 7. Platform Features & Kill Switches
  {
    id: "features.view",
    category: "Features",
    label: "View Feature Flags",
    description: "Inspect active platform feature flags, overrides, and kill switches.",
  },
  {
    id: "features.manage",
    category: "Features",
    label: "Manage Feature Flags",
    description: "Toggle features globally, set user beta overrides, or invoke emergency kill switch.",
  },

  // 8. Platform Staff & Invitations
  {
    id: "staff.view",
    category: "Staff",
    label: "View Platform Team",
    description: "Browse platform staff accounts, active roles, and pending invitations.",
  },
  {
    id: "staff.invite",
    category: "Staff",
    label: "Invite Staff Members",
    description: "Dispatch single-use invitations for Platform Admin, Billing Admin, or Support Agent.",
  },
  {
    id: "staff.edit_permissions",
    category: "Staff",
    label: "Edit Staff Permissions",
    description: "Customize role default permissions and set individual ALLOW/DENY staff overrides.",
  },

  // 9. Security, Audit & Settings
  {
    id: "security.view",
    category: "Security",
    label: "View Security Center",
    description: "Inspect student active sessions, devices, and MFA enrollment states.",
  },
  {
    id: "security.manage",
    category: "Security",
    label: "Manage Security & Sessions",
    description: "Revoke student sessions remotely or force multi-device evictions.",
  },
  {
    id: "audit.view",
    category: "Audit",
    label: "View Audit Logs",
    description: "Review immutable security audit trails and administrative lifecycle logs.",
  },
  {
    id: "settings.view",
    category: "Settings",
    label: "View Platform Settings",
    description: "Inspect general platform configuration, branding, and watermarking rules.",
  },
  {
    id: "settings.manage",
    category: "Settings",
    label: "Manage Platform Settings",
    description: "Update platform configurations, toggle watermark, or edit support links.",
  },

  // 10. LOCKED OWNER-ONLY CAPABILITIES (Cannot be granted to lower roles)
  {
    id: "staff.assign_super_admin",
    category: "Owner Only",
    label: "Assign Super Admin Ownership",
    description: "Permanently locked: Super Admin ownership is unique and cannot be granted or shared.",
    isOwnerOnly: true,
  },
  {
    id: "owner.change_email",
    category: "Owner Only",
    label: "Change Platform Owner Identity",
    description: "Permanently locked: Requires verified primary owner identity and 2-step verification.",
    isOwnerOnly: true,
  },
  {
    id: "security.master_bypass",
    category: "Owner Only",
    label: "Master Security Override",
    description: "Permanently locked: Unique owner prerogative.",
    isOwnerOnly: true,
  },
  {
    id: "audit.purge",
    category: "Owner Only",
    label: "Purge Audit Trails",
    description: "Permanently locked: Audit logs are immutable and cannot be purged by staff.",
    isOwnerOnly: true,
  },
];

/**
 * Sensible default permission sets per platform staff role.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<string, string[]> = {
  PLATFORM_ADMIN: [
    "users.view",
    "users.approve",
    "users.reject",
    "users.suspend",
    "users.reactivate",
    "courses.view",
    "courses.manage",
    "subscriptions.view",
    "subscriptions.manage",
    "subscriptions.grant",
    "support.view",
    "support.reply",
    "support.assign",
    "support.resolve",
    "features.view",
    "security.view",
    "audit.view",
    "settings.view",
  ],
  BILLING_ADMIN: [
    "payments.view",
    "payments.verify",
    "payments.reject",
    "payments.void",
    "wallet.view",
    "wallet.verify_topup",
    "wallet.adjust",
    "orders.view",
    "orders.manage",
    "subscriptions.view",
    "subscriptions.manage",
    "support.view",
    "support.reply",
    "support.view_payment_context",
    "audit.view",
  ],
  SUPPORT_AGENT: [
    "support.view",
    "support.reply",
    "support.assign",
    "support.resolve",
    "support.view_payment_context",
    "users.view",
    "orders.view",
    "courses.view",
  ],
};

export const ALL_PERMISSIONS = PERMISSION_REGISTRY;
export const OWNER_ONLY_PERMISSIONS = PERMISSION_REGISTRY.filter((p) => p.isOwnerOnly).map((p) => p.id);
export const PERMISSION_CATEGORIES = Array.from(new Set(PERMISSION_REGISTRY.map((p) => p.category)));

