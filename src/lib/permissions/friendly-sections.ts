import { PERMISSION_REGISTRY, PermissionDefinition, OWNER_ONLY_PERMISSIONS } from "./registry";

export interface FriendlyPermissionCategory {
  id: string;
  name: string;
  shortName: string;
  description: string;
  iconName: "LifeBuoy" | "BookOpen" | "Users" | "CreditCard" | "Layers" | "ShieldCheck" | "Lock" | "CheckCircle2" | "Key";
  permissionIds: string[];
}

export const FRIENDLY_PERMISSION_CATEGORIES: FriendlyPermissionCategory[] = [
  {
    id: "support",
    name: "Customer Support & Tickets",
    shortName: "Support",
    description: "Manage student tickets, replies, internal staff notes, assignments, and escalations.",
    iconName: "LifeBuoy",
    permissionIds: [
      "support.ticket.view",
      "support.ticket.reply",
      "support.ticket.assign",
      "support.ticket.internal_note",
      "support.ticket.resolve",
      "support.ticket.escalate",
      "support.ticket.handover",
      "support.view_payment_context",
    ],
  },
  {
    id: "courses",
    name: "Course Content & Catalog",
    shortName: "Content",
    description: "Create, edit, publish courses, learning tracks, homepage sections, and platform FAQs.",
    iconName: "BookOpen",
    permissionIds: [
      "courses.view",
      "courses.create",
      "courses.edit",
      "courses.manage",
      "courses.structure.manage",
      "courses.lecture.manage",
      "courses.publish",
      "courses.delete",
      "content.view",
      "content.manage",
      "tracks.view",
      "tracks.manage",
      "homepage.view",
      "homepage.manage",
      "faq.view",
      "faq.manage",
    ],
  },
  {
    id: "users",
    name: "Student & User Management",
    shortName: "Students",
    description: "Inspect student profiles, suspend or reactivate accounts, and manage learner memberships.",
    iconName: "Users",
    permissionIds: [
      "student.view",
      "student.basic_view",
      "student.sensitive_view",
      "student.membership.view",
      "student.membership.edit",
      "student.region.manage",
      "users.view",
      "users.approve",
      "users.reject",
      "users.suspend",
      "users.reactivate",
      "users.delete",
    ],
  },
  {
    id: "finance",
    name: "Payments, Refunds & Wallet",
    shortName: "Payments & Wallet",
    description: "Verify bank transfer deposit slips, process refunds, and adjust wallet balances.",
    iconName: "CreditCard",
    permissionIds: [
      "payments.view",
      "payments.verify",
      "payments.reject",
      "payments.void",
      "payments.refund",
      "wallet.view",
      "wallet.verify_topup",
      "wallet.adjust",
    ],
  },
  {
    id: "orders",
    name: "Orders & Subscriptions",
    shortName: "Orders & Subscriptions",
    description: "Inspect customer orders, configure subscription tiers, and manually grant curriculum access.",
    iconName: "Layers",
    permissionIds: [
      "orders.view",
      "orders.manage",
      "subscriptions.view",
      "subscriptions.manage",
      "subscriptions.grant",
    ],
  },
  {
    id: "staff",
    name: "Staff & Team Administration",
    shortName: "Staff & Teams",
    description: "Invite staff, configure operational routing teams, manage branches, and adjust role assignments.",
    iconName: "ShieldCheck",
    permissionIds: [
      "staff.view",
      "staff.invite",
      "staff.suspend",
      "staff.restore",
      "staff.remove",
      "staff.transfer",
      "staff.permission.edit",
      "staff.role.manage",
      "staff.team.manage",
      "staff.branch.manage",
    ],
  },
  {
    id: "security",
    name: "Security, Auditing & Features",
    shortName: "Security & Audit",
    description: "View immutable audit records, terminate remote staff sessions, toggle feature flags, and trigger emergency break-glass.",
    iconName: "Lock",
    permissionIds: [
      "features.view",
      "features.manage",
      "features.killswitch",
      "security.view",
      "security.manage",
      "security.break_glass",
      "audit.view",
      "settings.view",
      "settings.manage",
    ],
  },
  {
    id: "approvals",
    name: "Approvals & Sensitive Actions",
    shortName: "Approvals",
    description: "Review pending 4-eyes approval requests for financial actions and temporary elevated permissions.",
    iconName: "CheckCircle2",
    permissionIds: [
      "approvals.view",
      "approvals.decide",
    ],
  },
  {
    id: "owner_only",
    name: "Platform Owner Prerogatives",
    shortName: "Owner Only",
    description: "Permanent owner-locked capabilities that can never be delegated, assigned, or inherited.",
    iconName: "Key",
    permissionIds: [
      "branch.ceiling.edit",
      "staff.assign_super_admin",
      "owner.change_email",
      "security.master_bypass",
      "audit.purge",
    ],
  },
];

/**
 * Get permission definition with enriched friendly category information.
 */
export function getEnrichedPermission(permissionId: string): PermissionDefinition | undefined {
  return PERMISSION_REGISTRY.find((p) => p.id === permissionId);
}

/**
 * Get category for a specific permission ID.
 */
export function getCategoryForPermission(permissionId: string): FriendlyPermissionCategory {
  const cat = FRIENDLY_PERMISSION_CATEGORIES.find((c) => c.permissionIds.includes(permissionId));
  if (cat) return cat;
  return FRIENDLY_PERMISSION_CATEGORIES[0];
}

/**
 * Get all delegatable permissions (excludes owner-only).
 */
export function getDelegatablePermissions(): PermissionDefinition[] {
  return PERMISSION_REGISTRY.filter((p) => !p.isOwnerOnly && !OWNER_ONLY_PERMISSIONS.includes(p.id));
}
