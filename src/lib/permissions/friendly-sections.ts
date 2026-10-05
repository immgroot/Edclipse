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
  // 1. SUPPORT DESK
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
      "support.ticket.reopen",
      "support.ticket.escalate",
      "support.view_payment_context",
    ],
  },

  // 2. COURSES & CONTENT
  {
    id: "courses",
    name: "Courses & Content Catalog",
    shortName: "Courses",
    description: "Create, edit, publish courses, video lectures, homepage sections, and platform FAQs.",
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
      "homepage.view",
      "homepage.manage",
      "faq.view",
      "faq.manage",
    ],
  },

  // 3. USERS & ACCOUNTS
  {
    id: "users",
    name: "Users & Accounts Management",
    shortName: "Users & Accounts",
    description: "Inspect student profiles, pricing regions, active sessions, approvals, and learner account statuses.",
    iconName: "Users",
    permissionIds: [
      "student.view",
      "student.basic_view",
      "student.sensitive_view",
      "student.region.view",
      "student.region.manage",
      "student.membership.view",
      "student.membership.edit",
      "users.view",
      "users.sessions.view",
      "users.sessions.revoke",
      "users.approve",
      "users.reject",
      "users.suspend",
      "users.reactivate",
      "users.delete",
    ],
  },

  // 4. MEMBERSHIPS & COMMERCE
  {
    id: "memberships",
    name: "Memberships & Commerce",
    shortName: "Commerce",
    description: "Manage membership tiers, course access matrix, customer orders, subscriptions, payments, and student wallets.",
    iconName: "CreditCard",
    permissionIds: [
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
      "payments.void",
      "payments.refund",
      "wallet.view",
      "wallet.verify_topup",
      "wallet.adjust",
    ],
  },

  // 5. STAFF & SECURITY
  {
    id: "staff_security",
    name: "Staff & Security Administration",
    shortName: "Staff & Security",
    description: "Manage staff roster, invites, roles, personal overrides, team routing, audit logs, feature flags, and emergency security.",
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
      "features.view",
      "features.manage",
      "features.killswitch",
      "approvals.view",
      "approvals.decide",
      "security.view",
      "security.manage",
      "security.break_glass",
      "audit.view",
      "settings.view",
      "settings.manage",
    ],
  },

  // 6. OWNER ONLY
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
