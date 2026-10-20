/**
 * Edclipse Audit & Activity Presentation Layer
 * Staff & Admin Console 3.3
 *
 * Provides human-readable titles, descriptions, contextual details,
 * safe fallback for new/unknown events, and category mappings.
 * Does NOT modify historical underlying audit logs.
 */

export type AuditCategory =
  | "ALL"
  | "STAFF"
  | "USERS"
  | "BILLING"
  | "MEMBERSHIP"
  | "COURSES"
  | "SECURITY"
  | "SUPPORT"
  | "SYSTEM";

export interface AuditCategoryDef {
  id: AuditCategory;
  label: string;
  description: string;
}

export const AUDIT_CATEGORIES: AuditCategoryDef[] = [
  { id: "ALL", label: "All Activity", description: "Complete authoritative administrative event stream" },
  { id: "STAFF", label: "Staff & Permissions", description: "Roles, promotions, overrides, and staff status" },
  { id: "USERS", label: "Users & Accounts", description: "Student verification, accounts, and regional settings" },
  { id: "BILLING", label: "Billing & Wallet", description: "Payments, wallet adjustments, orders, and settlements" },
  { id: "MEMBERSHIP", label: "Memberships", description: "Tier purchases, passes, allowances, and access matrix" },
  { id: "SUPPORT", label: "Support Desk", description: "Ticket assignments, escalations, and SLA policies" },
  { id: "COURSES", label: "Courses & Content", description: "Curricula, lectures, enrollments, and homepage updates" },
  { id: "SECURITY", label: "Security & Sessions", description: "Owner invariants, sessions, break-glass, and MFA" },
  { id: "SYSTEM", label: "System & Health", description: "Feature flags, remediation tasks, and global settings" },
];

export const ACTION_CATEGORY_MAP: Record<string, AuditCategory> = {
  // STAFF
  STAFF_ROLE_CHANGED: "STAFF",
  STAFF_ROLE_PROMOTED: "STAFF",
  STAFF_ROLE_DEMOTED: "STAFF",
  STAFF_INVITED: "STAFF",
  STAFF_INVITATION_ACCEPTED: "STAFF",
  STAFF_INVITE_REVOKED: "STAFF",
  STAFF_INVITE_ARCHIVED: "STAFF",
  STAFF_REMOVED_SAFELY: "STAFF",
  STAFF_SUSPENDED: "STAFF",
  STAFF_RESTORED: "STAFF",
  STAFF_OVERRIDE_UPDATED: "STAFF",
  STAFF_OVERRIDES_RESET_ALL: "STAFF",
  STAFF_BRANCH_CHANGED: "STAFF",
  STAFF_TEAM_CREATED: "STAFF",
  STAFF_TEAM_UPDATED: "STAFF",
  STAFF_TEAM_ARCHIVED: "STAFF",
  STAFF_TEAM_RESTORED: "STAFF",
  STAFF_TEAM_CHANGED: "STAFF",
  STAFF_TEAM_MEMBER_ADDED: "STAFF",
  STAFF_TEAM_MEMBER_REMOVED: "STAFF",
  ROLE_CREATED: "STAFF",
  ROLE_UPDATED: "STAFF",
  ROLE_ARCHIVED: "STAFF",
  ROLE_RESTORED: "STAFF",
  ROLE_PERMISSION_UPDATED: "STAFF",
  BRANCH_CEILING_UPDATED: "STAFF",
  TEMPORARY_PERMISSION_GRANTED: "STAFF",
  TEMPORARY_PERMISSION_EXTENDED: "STAFF",
  TEMPORARY_PERMISSION_REVOKED: "STAFF",
  DELEGATION_CREATED: "STAFF",
  DELEGATION_REVOKED: "STAFF",
  PERMISSION_REQUEST_SUBMITTED: "STAFF",
  PERMISSION_REQUEST_APPROVED: "STAFF",
  PERMISSION_REQUEST_REJECTED: "STAFF",
  PERMISSION_REQUEST_CANCELLED: "STAFF",
  PERMISSION_CHANGED: "STAFF",

  // BILLING
  ADMIN_WALLET_ADJUSTMENT: "BILLING",
  WALLET_CREDITED: "BILLING",
  WALLET_DEBITED: "BILLING",
  WALLET_TOPUP_REQUEST_CREATED: "BILLING",
  WALLET_TOPUP_VERIFIED: "BILLING",
  WALLET_TOPUP_CANCELLED: "BILLING",
  PAYMENT_VERIFIED: "BILLING",
  PAYMENT_REJECTED: "BILLING",
  PAYMENT_REFUNDED: "BILLING",
  ADMIN_PAYMENT_MANUAL_RECORDED: "BILLING",
  ADMIN_PAYMENT_UPDATED: "BILLING",
  ADMIN_PAYMENT_BINNED: "BILLING",
  ADMIN_PAYMENT_RESTORED: "BILLING",
  ADMIN_PAYMENT_PERMANENTLY_DELETED: "BILLING",
  ADMIN_PAYMENT_VOIDED: "BILLING",
  ADMIN_PAYMENT_WALLET_CREDIT: "BILLING",
  ADMIN_PAYMENT_COURSE_PURCHASE: "BILLING",
  ADMIN_PAYMENT_SUBSCRIPTION_PURCHASE: "BILLING",
  COURSE_PURCHASE_VERIFIED: "BILLING",
  STUDENT_COURSE_PURCHASE_WALLET: "BILLING",
  OFFER_CREATED: "BILLING",
  OFFER_UPDATED: "BILLING",
  OFFER_ARCHIVED: "BILLING",
  ADMIN_CREATE_REWARD: "BILLING",
  ADMIN_UPDATE_REWARD: "BILLING",
  ADMIN_ARCHIVE_REWARD: "BILLING",
  REWARD_REDEEMED: "BILLING",
  ADMIN_FULFILL_REDEMPTION: "BILLING",
  ADMIN_CANCEL_AND_REFUND_REDEMPTION: "BILLING",
  ADMIN_ADJUST_LOYALTY_POINTS: "BILLING",
  ADMIN_UPDATE_LOYALTY_SETTINGS: "BILLING",

  // MEMBERSHIP
  MEMBERSHIP_TIER_PURCHASED_WALLET: "MEMBERSHIP",
  SUBSCRIPTION_ORDER_CREATED: "MEMBERSHIP",
  SUBSCRIPTION_PURCHASED_WALLET: "MEMBERSHIP",
  ADMIN_ACCESS_MATRIX_UPDATED: "MEMBERSHIP",
  ADMIN_UPDATE_MEMBERSHIP_COMPARISON: "MEMBERSHIP",
  MEMBERSHIP_EXTENDED: "MEMBERSHIP",
  ALLOWANCE_UPDATED: "MEMBERSHIP",
  STUDENT_ENROLL_ALLOWANCE: "MEMBERSHIP",

  // COURSES
  ADMIN_GRANT_COURSE: "COURSES",
  ADMIN_REVOKE_COURSE: "COURSES",
  ADMIN_RESTORE_COURSE: "COURSES",
  STUDENT_ENROLL_FREE_COURSE: "COURSES",
  FAQ_CREATED: "COURSES",
  FAQ_UPDATED: "COURSES",
  FAQ_DELETED: "COURSES",
  HOMEPAGE_DRAFT_SAVED: "COURSES",
  HOMEPAGE_PUBLISHED: "COURSES",
  HOMEPAGE_CONFIG_UPDATED: "COURSES",
  HOMEPAGE_VERSION_RESTORED: "COURSES",

  // USERS
  ADMIN_CREATE_USER: "USERS",
  USER_REGISTERED: "USERS",
  REGISTERED: "USERS",
  USER_DELETED_PERMANENTLY: "USERS",
  APPROVE: "USERS",
  APPROVED: "USERS",
  REJECTED: "USERS",
  USER_APPROVED: "USERS",
  USER_SUSPENDED: "USERS",
  USER_REACTIVATED: "USERS",
  USER_REJECTED: "USERS",
  SUSPENDED: "USERS",
  UNSUSPENDED: "USERS",
  PRICING_REGION_UPDATED: "USERS",
  REGION_CHANGED: "USERS",
  EMAIL_VERIFIED: "USERS",
  EMAIL_CHANGED: "USERS",
  PASSWORD_RESET: "USERS",
  VERIFICATION_RESENT: "USERS",

  // SECURITY
  SUPER_ADMIN_CLAIM_COMPLETED: "SECURITY",
  OWNER_CLAIMED: "SECURITY",
  BREAK_GLASS_STARTED: "SECURITY",
  BREAK_GLASS_ENDED: "SECURITY",
  BREAK_GLASS_ELIGIBILITY_CHANGED: "SECURITY",
  TOGGLE_BREAK_GLASS_ELIGIBILITY: "SECURITY",
  MFA_ENABLED: "SECURITY",
  MFA_DISABLED: "SECURITY",
  MFA_RECOVERY_CODE_CONSUMED: "SECURITY",
  STAFF_SESSION_REVOKED: "SECURITY",
  STAFF_ALL_SESSIONS_REVOKED: "SECURITY",
  REVOKE_SESSION: "SECURITY",
  FORCE_LOGOUT: "SECURITY",
  CLEAR_STALE_SESSIONS: "SECURITY",
  TRIAL_ACTIVATED: "SECURITY",
  TRIAL_ENDED: "SECURITY",
  TRIAL_EXTENDED: "SECURITY",
  TRIAL_RESET: "SECURITY",
  TRIAL_STATUS_CHANGED: "SECURITY",
  TRIAL_REVIEW_TRIGGERED: "SECURITY",
  TRIAL_REVIEW_APPROVED: "SECURITY",
  TRIAL_REVIEW_BLOCKED: "SECURITY",
  SENSITIVE_ACTION_REQUESTED: "SECURITY",
  SENSITIVE_ACTION_APPROVED: "SECURITY",
  SENSITIVE_ACTION_DENIED: "SECURITY",
  SENSITIVE_ACTION_EXECUTED: "SECURITY",
  STAFF_DESKTOP_SSO_BRIDGE_REDEEMED: "SECURITY",
  DESKTOP_DEVICE_REGISTERED: "SECURITY",
  DESKTOP_DEVICE_REVOKED: "SECURITY",
  DESKTOP_SESSION_REVOKED: "SECURITY",
  STAFF_ALL_DEVICES_REVOKED: "SECURITY",

  // SUPPORT
  TICKET_AUTO_ASSIGNED: "SUPPORT",
  ESCALATE: "SUPPORT",
  TRANSFER: "SUPPORT",
  SLA_POLICY_UPDATED: "SUPPORT",

  // SYSTEM
  KILL_SWITCH: "SYSTEM",
  UPDATE_STRATEGY: "SYSTEM",
  SET_GLOBAL: "SYSTEM",
  HEALTH_REMEDIATION_CLEAR_STALE_SESSIONS: "SYSTEM",
  HEALTH_REMEDIATION_UNPUBLISH_EMPTY_COURSES: "SYSTEM",
  HEALTH_REMEDIATION_WALLET_CURRENCIES: "SYSTEM",
  NORMALIZE_WALLET_CURRENCIES: "SYSTEM",
  UNPUBLISH_EMPTY_COURSES: "SYSTEM",
};

/**
 * Authoritative category precedence definition for deterministic classification.
 * Highest precedence categories evaluate first to resolve overlapping prefix rules.
 */
export const CATEGORY_PRECEDENCE: readonly AuditCategory[] = [
  "SECURITY",
  "STAFF",
  "BILLING",
  "MEMBERSHIP",
  "COURSES",
  "USERS",
  "SUPPORT",
  "SYSTEM",
] as const;

export const CATEGORY_PREFIX_MAP: Record<AuditCategory, string[]> = {
  ALL: [],
  STAFF: ["STAFF_", "ROLE_", "PERMISSION_", "BRANCH_CEILING_", "TEMPORARY_PERMISSION_", "DELEGATION_"],
  USERS: ["USER_", "TRIAL_", "PRICING_REGION_", "REGION_", "EMAIL_", "PASSWORD_", "VERIFICATION_"],
  BILLING: ["WALLET_", "PAYMENT_", "ADMIN_PAYMENT_", "ADMIN_WALLET_", "COURSE_PURCHASE_", "STUDENT_COURSE_PURCHASE_", "OFFER_", "REWARD_", "ADMIN_CREATE_REWARD", "ADMIN_UPDATE_REWARD", "ADMIN_ARCHIVE_REWARD", "ADMIN_FULFILL_REDEMPTION", "ADMIN_CANCEL_AND_REFUND_REDEMPTION", "ADMIN_ADJUST_LOYALTY_", "ADMIN_UPDATE_LOYALTY_"],
  MEMBERSHIP: ["MEMBERSHIP_", "SUBSCRIPTION_", "ADMIN_ACCESS_MATRIX_", "ADMIN_UPDATE_MEMBERSHIP_", "ALLOWANCE_", "STUDENT_ENROLL_ALLOWANCE"],
  COURSES: ["COURSE_", "ADMIN_GRANT_COURSE", "ADMIN_REVOKE_COURSE", "ADMIN_RESTORE_COURSE", "STUDENT_ENROLL_FREE_COURSE", "FAQ_", "HOMEPAGE_"],
  SECURITY: ["SUPER_ADMIN_", "OWNER_", "BREAK_GLASS_", "TOGGLE_BREAK_GLASS_", "MFA_", "REVOKE_SESSION", "FORCE_LOGOUT", "CLEAR_STALE_SESSIONS", "SENSITIVE_ACTION_", "DESKTOP_", "SESSION_"],
  SUPPORT: ["TICKET_", "SUPPORT_", "ESCALATE", "TRANSFER", "SLA_POLICY_"],
  SYSTEM: ["KILL_SWITCH", "UPDATE_STRATEGY", "SET_GLOBAL", "HEALTH_REMEDIATION_", "NORMALIZE_WALLET_", "UNPUBLISH_EMPTY_"],
};

/**
 * Authoritative action category classifier.
 * Checks explicit ACTION_CATEGORY_MAP first, then matches CATEGORY_PREFIX_MAP in CATEGORY_PRECEDENCE order.
 * Falls back deterministically to "SYSTEM".
 */
export function getAuditCategoryForAction(action: string): AuditCategory {
  if (ACTION_CATEGORY_MAP[action]) return ACTION_CATEGORY_MAP[action];
  for (const cat of CATEGORY_PRECEDENCE) {
    if (cat === "ALL" || cat === "SYSTEM") continue;
    const prefixes = CATEGORY_PREFIX_MAP[cat];
    if (prefixes && prefixes.some((p) => action.startsWith(p))) {
      return cat;
    }
  }
  return "SYSTEM";
}

/**
 * Returns rules to query unmapped fallback actions belonging to SYSTEM category.
 * Used by database queries to achieve 100% parity with getAuditCategoryForAction fallback.
 */
export function getNonSystemCategoryRules(): {
  nonSystemExplicitActions: string[];
  nonSystemPrefixes: string[];
} {
  const nonSystemExplicitActions = Object.entries(ACTION_CATEGORY_MAP)
    .filter(([_, cat]) => cat !== "SYSTEM")
    .map(([act]) => act);

  const nonSystemPrefixes = CATEGORY_PRECEDENCE
    .filter((c) => c !== "ALL" && c !== "SYSTEM")
    .flatMap((c) => CATEGORY_PREFIX_MAP[c] || []);

  return { nonSystemExplicitActions, nonSystemPrefixes };
}

export function getActionsForCategory(category: AuditCategory): string[] {
  if (category === "ALL") return [];
  return Object.entries(ACTION_CATEGORY_MAP)
    .filter(([_, cat]) => cat === category)
    .map(([act]) => act);
}

/**
 * Dynamic map of actions that start with a prefix mapped to category A,
 * but are explicitly classified under category B in ACTION_CATEGORY_MAP.
 * Used by database queries to exclude cross-category prefix false positives.
 */
export const CATEGORY_EXCLUDED_ACTIONS_MAP: Partial<Record<AuditCategory, string[]>> = (() => {
  const map: Partial<Record<AuditCategory, string[]>> = {};
  for (const [cat, prefixes] of Object.entries(CATEGORY_PREFIX_MAP)) {
    if (cat === "ALL") continue;
    const excluded: string[] = [];
    for (const [action, targetCat] of Object.entries(ACTION_CATEGORY_MAP)) {
      if (targetCat !== cat && prefixes.some((p) => action.startsWith(p))) {
        excluded.push(action);
      }
    }
    if (excluded.length > 0) {
      map[cat as AuditCategory] = excluded;
    }
  }
  return map;
})();

/**
 * Dynamic map of higher-precedence prefixes that must be excluded when querying lower-precedence categories
 * whose prefixes are a prefix-substring of the higher-precedence prefix (e.g. COURSE_PURCHASE_ vs COURSE_).
 */
export const CATEGORY_EXCLUDED_PREFIXES_MAP: Partial<Record<AuditCategory, string[]>> = (() => {
  const map: Partial<Record<AuditCategory, string[]>> = {};
  for (let i = 0; i < CATEGORY_PRECEDENCE.length; i++) {
    const cat = CATEGORY_PRECEDENCE[i];
    if (cat === "ALL" || cat === "SYSTEM") continue;
    const catPrefixes = CATEGORY_PREFIX_MAP[cat] || [];
    const excludedPrefixes: string[] = [];

    // Check all higher-precedence categories
    for (let j = 0; j < i; j++) {
      const higherCat = CATEGORY_PRECEDENCE[j];
      if (higherCat === "ALL" || higherCat === "SYSTEM") continue;
      const higherPrefixes = CATEGORY_PREFIX_MAP[higherCat] || [];

      for (const hp of higherPrefixes) {
        if (catPrefixes.some((cp) => hp.startsWith(cp))) {
          excludedPrefixes.push(hp);
        }
      }
    }

    if (excludedPrefixes.length > 0) {
      map[cat] = excludedPrefixes;
    }
  }
  return map;
})();


const SENSITIVE_REGEX = /token|secret|password|hash|key|cookie|authorization|auth/i;

export function redactAuditMetadata(meta: any): any {
  if (meta === null || meta === undefined) return meta;
  if (typeof meta === "string") {
    try {
      const parsed = JSON.parse(meta);
      return redactAuditMetadata(parsed);
    } catch {
      return meta;
    }
  }
  if (Array.isArray(meta)) return meta.map(redactAuditMetadata);
  if (typeof meta === "object") {
    const copy: Record<string, any> = {};
    for (const [k, v] of Object.entries(meta)) {
      if (SENSITIVE_REGEX.test(k)) {
        copy[k] = "[REDACTED]";
      } else {
        copy[k] = redactAuditMetadata(v);
      }
    }
    return copy;
  }
  return meta;
}

const TECHNICAL_METADATA_REGEX = /^(ip|ipAddress|clientIp|remoteIp|userAgent|headers|browserFamily|osFamily|fingerprint|traceId|host|referer)$/i;

export function redactTechnicalMetadata(meta: any): any {
  if (meta === null || meta === undefined) return meta;
  if (typeof meta === "string") {
    try {
      const parsed = JSON.parse(meta);
      return redactTechnicalMetadata(parsed);
    } catch {
      return meta;
    }
  }
  if (Array.isArray(meta)) return meta.map(redactTechnicalMetadata);
  if (typeof meta === "object") {
    const copy: Record<string, any> = {};
    for (const [k, v] of Object.entries(meta)) {
      if (TECHNICAL_METADATA_REGEX.test(k)) {
        copy[k] = "[TECHNICAL_METADATA_RESTRICTED]";
      } else {
        copy[k] = redactTechnicalMetadata(v);
      }
    }
    return copy;
  }
  return meta;
}

export interface RawAuditEvent {
  id: string;
  action: string;
  createdAt?: string | Date;
  timestamp?: string | Date;
  userId?: string | null;
  adminId?: string | null;
  metadata?: any;
  user?: {
    id?: string;
    name?: string | null;
    email?: string | null;
    role?: string | null;
    pricingRegion?: string | null;
  } | null;
  actor?: {
    id?: string;
    name?: string | null;
    email?: string | null;
    role?: string | null;
  } | null;
}

export interface FormattedAuditEvent {
  id: string;
  rawAction: string;
  category: AuditCategory;
  title: string;
  description: string;
  reason?: string | null;
  actorLabel: string;
  actorRole?: string | null;
  targetUserLabel?: string | null;
  amountFormatted?: string | null;
  formattedDate: string;
  badgeTone: "emerald" | "rose" | "amber" | "violet" | "blue" | "zinc";
  technicalDetails: {
    auditId: string;
    rawAction: string;
    timestamp: string;
    actorId?: string | null;
    userId?: string | null;
    parsedMetadata: any;
  };
}

function formatCurrencyAmount(minor?: number | null, currency = "USD"): string {
  if (minor === undefined || minor === null) return "";
  const units = (minor / 100).toFixed(2);
  const cur = currency.toUpperCase();
  if (cur === "PKR") return `PKR ${Number(units).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
  if (cur === "INR") return `₹${Number(units).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
  return `$${Number(units).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
}

export function formatAuditEvent(event: RawAuditEvent): FormattedAuditEvent {
  const rawAction = event.action || "UNKNOWN_ACTION";
  const category = getAuditCategoryForAction(rawAction);
  const meta = redactAuditMetadata(event.metadata) || {};
  const dateObj = new Date(event.createdAt || event.timestamp || Date.now());
  const formattedDate = dateObj.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const actorLabel = event.actor?.name || event.actor?.email || (event.adminId ? "Administrator" : "System");
  const targetLabel = event.user?.name || event.user?.email || (event.userId ? "Staff / Student" : null);

  let title = "System activity";
  let description = `Event: ${rawAction}`;
  let reason: string | null = meta.reason || meta.suspensionReason || null;
  let amountFormatted: string | null = null;
  let badgeTone: FormattedAuditEvent["badgeTone"] = "zinc";

  switch (rawAction) {
    // ----------------------------------------------------
    // STAFF & PROMOTIONS
    // ----------------------------------------------------
    case "STAFF_ROLE_PROMOTED": {
      title = "Staff Role Promoted";
      const fromRole = meta.previousRole || "Role";
      const toRole = meta.newRole || "New Role";
      description = `${targetLabel || "Staff member"} was promoted from ${fromRole} to ${toRole}.`;
      badgeTone = "emerald";
      break;
    }
    case "STAFF_ROLE_DEMOTED": {
      title = "Staff Role Demoted";
      const fromRole = meta.previousRole || "Role";
      const toRole = meta.newRole || "New Role";
      description = `${targetLabel || "Staff member"} was demoted from ${fromRole} to ${toRole}.`;
      badgeTone = "amber";
      break;
    }
    case "STAFF_ROLE_CHANGED": {
      title = "Role Changed";
      const prev = meta.previousRole || "Previous Role";
      const next = meta.newRole || "New Role";
      description = `${targetLabel || "Staff member"} role updated: ${prev} → ${next}.`;
      badgeTone = "violet";
      break;
    }
    case "STAFF_SUSPENDED": {
      title = "Staff Privileges Suspended";
      description = `Administrative access for ${targetLabel || "staff member"} was temporarily suspended.`;
      badgeTone = "rose";
      break;
    }
    case "STAFF_RESTORED": {
      title = "Staff Privileges Restored";
      description = `Administrative access for ${targetLabel || "staff member"} was restored to active status.`;
      badgeTone = "emerald";
      break;
    }
    case "STAFF_REMOVED_SAFELY": {
      title = "Staff Member Offboarded";
      description = `${targetLabel || "Staff member"} was safely reverted to student role and offboarded.`;
      badgeTone = "rose";
      break;
    }
    case "STAFF_INVITED": {
      title = "Staff Invitation Sent";
      description = `Invitation dispatched to ${meta.invitedEmail || targetLabel || "staff candidate"} for role ${meta.role || "Staff"}.`;
      badgeTone = "blue";
      break;
    }
    case "STAFF_INVITATION_ACCEPTED": {
      title = "Staff Invitation Accepted";
      description = `${targetLabel || "New staff member"} accepted their invitation and joined the team.`;
      badgeTone = "emerald";
      break;
    }
    case "STAFF_OVERRIDE_UPDATED": {
      title = "Permission Override Modified";
      description = `Personal override on '${meta.permission || "permission"}' set to ${meta.effect || "OVERRIDE"}.`;
      badgeTone = meta.effect === "DENY" ? "rose" : "violet";
      break;
    }
    case "STAFF_OVERRIDES_RESET_ALL": {
      title = "Overrides Reset to Role Baseline";
      description = `All individual permission overrides for ${targetLabel || "staff member"} were cleared.`;
      badgeTone = "amber";
      break;
    }
    case "STAFF_BRANCH_CHANGED": {
      title = "Administrative Branch Transferred";
      description = `${targetLabel || "Staff member"} moved to branch ${meta.newBranch || "New Branch"}.`;
      badgeTone = "violet";
      break;
    }
    case "ROLE_PERMISSION_UPDATED": {
      title = "Role Default Updated";
      description = `Role baseline for ${meta.role || "Role"} was updated (${meta.permission || "permission"}: ${meta.allowed ? "granted" : "revoked"}).`;
      badgeTone = "violet";
      break;
    }
    case "BRANCH_CEILING_UPDATED": {
      title = "Branch Security Ceiling Updated";
      description = `Boundary ceiling updated for branch ${meta.branch || "Branch"}.`;
      badgeTone = "amber";
      break;
    }

    // ----------------------------------------------------
    // BILLING & WALLET
    // ----------------------------------------------------
    case "ADMIN_WALLET_ADJUSTMENT": {
      title = "Wallet Balance Adjusted";
      const isCredit = meta.action === "CREDIT";
      const amtStr = formatCurrencyAmount(meta.amountMinor, meta.currency);
      amountFormatted = amtStr;
      description = `${amtStr || "Balance"} was ${isCredit ? "credited to" : "debited from"} ${targetLabel || "user"}'s wallet.`;
      badgeTone = isCredit ? "emerald" : "amber";
      break;
    }
    case "WALLET_CREDITED": {
      title = "Wallet Credited";
      amountFormatted = formatCurrencyAmount(meta.amountMinor, meta.currency);
      description = `${amountFormatted} was credited to the wallet balance.`;
      badgeTone = "emerald";
      break;
    }
    case "WALLET_DEBITED": {
      title = "Wallet Debited";
      amountFormatted = formatCurrencyAmount(meta.amountMinor, meta.currency);
      description = `${amountFormatted} was debited from the wallet balance.`;
      badgeTone = "amber";
      break;
    }
    case "PAYMENT_VERIFIED":
    case "COURSE_PURCHASE_VERIFIED": {
      title = "Payment Proof Verified";
      amountFormatted = formatCurrencyAmount(meta.amountMinor, meta.currency);
      description = `Verified payment of ${amountFormatted || "funds"} for ${targetLabel || "student"}.`;
      badgeTone = "emerald";
      break;
    }
    case "PAYMENT_REJECTED": {
      title = "Payment Proof Rejected";
      amountFormatted = formatCurrencyAmount(meta.amountMinor, meta.currency);
      description = `Rejected payment receipt for ${targetLabel || "student"}.`;
      badgeTone = "rose";
      break;
    }
    case "PAYMENT_REFUNDED": {
      title = "Payment Refunded";
      amountFormatted = formatCurrencyAmount(meta.amountMinor, meta.currency);
      description = `Refunded payment of ${amountFormatted || "funds"} to student.`;
      badgeTone = "amber";
      break;
    }
    case "ADMIN_PAYMENT_VOIDED": {
      title = "Payment Voided";
      description = `Administrative void of transaction for ${targetLabel || "student"}.`;
      badgeTone = "rose";
      break;
    }

    // ----------------------------------------------------
    // MEMBERSHIPS & ENTITLEMENTS
    // ----------------------------------------------------
    case "MEMBERSHIP_TIER_PURCHASED_WALLET":
    case "SUBSCRIPTION_PURCHASED_WALLET": {
      title = "Membership Subscribed via Wallet";
      description = `Purchased pass '${meta.tierName || "Membership"}' using balance.`;
      badgeTone = "emerald";
      break;
    }
    case "ADMIN_ACCESS_MATRIX_UPDATED": {
      title = "Access Matrix Entitlement Modified";
      description = `Entitlement rule updated for tier '${meta.tier || "Tier"}' on course '${meta.course || "Course"}'.`;
      badgeTone = "violet";
      break;
    }

    // ----------------------------------------------------
    // COURSES & CONTENT
    // ----------------------------------------------------
    case "ADMIN_REVOKE_COURSE": {
      title = "Course Access Revoked";
      const cTitle = meta.courseTitle || meta.courseName || "Course";
      description = `Access to "${cTitle}" was administratively revoked for ${targetLabel || "student"}.`;
      badgeTone = "rose";
      break;
    }
    case "ADMIN_GRANT_COURSE": {
      title = "Course Access Granted";
      const cTitle = meta.courseTitle || meta.courseName || "Course";
      description = `Direct access to "${cTitle}" was granted to ${targetLabel || "student"}.`;
      badgeTone = "emerald";
      break;
    }
    case "HOMEPAGE_PUBLISHED": {
      title = "Homepage Version Published";
      description = `Published storefront layout version ${meta.version || ""} to production.`;
      badgeTone = "blue";
      break;
    }

    // ----------------------------------------------------
    // USERS & IDENTITY
    // ----------------------------------------------------
    case "USER_APPROVED":
    case "APPROVED": {
      title = "Student Applicant Approved";
      description = `Applicant ${targetLabel || "user"} was approved for platform access.`;
      badgeTone = "emerald";
      break;
    }
    case "USER_SUSPENDED":
    case "SUSPENDED": {
      title = "Student Account Suspended";
      description = `Account for ${targetLabel || "user"} was suspended.`;
      badgeTone = "rose";
      break;
    }
    case "USER_REACTIVATED":
    case "UNSUSPENDED": {
      title = "Student Account Reactivated";
      description = `Account for ${targetLabel || "user"} was reactivated to active status.`;
      badgeTone = "emerald";
      break;
    }
    case "PRICING_REGION_UPDATED":
    case "REGION_CHANGED": {
      title = "Pricing Region Updated";
      description = `Pricing region for ${targetLabel || "user"} updated: ${meta.previousRegion || "Old"} → ${meta.newRegion || "New"}.`;
      badgeTone = "violet";
      break;
    }

    // ----------------------------------------------------
    // SECURITY & SESSIONS
    // ----------------------------------------------------
    case "SUPER_ADMIN_CLAIM_COMPLETED":
    case "OWNER_CLAIMED": {
      title = "Platform Owner Claimed";
      description = `Authoritative platform ownership was claimed with hardware MFA.`;
      badgeTone = "amber";
      break;
    }
    case "BREAK_GLASS_STARTED": {
      title = "Emergency Break-Glass Started";
      description = `Emergency elevated access window opened by ${actorLabel}.`;
      badgeTone = "rose";
      break;
    }
    case "BREAK_GLASS_ENDED": {
      title = "Emergency Break-Glass Ended";
      description = `Emergency break-glass access window concluded.`;
      badgeTone = "zinc";
      break;
    }
    case "STAFF_SESSION_REVOKED":
    case "REVOKE_SESSION":
    case "FORCE_LOGOUT": {
      title = "Session Revoked";
      description = `Active browser session revoked for ${targetLabel || "user"}.`;
      badgeTone = "amber";
      break;
    }
    case "STAFF_ALL_SESSIONS_REVOKED": {
      title = "All Sessions Revoked";
      description = `All active login sessions terminated for ${targetLabel || "user"}.`;
      badgeTone = "rose";
      break;
    }
    case "TRIAL_REVIEW_APPROVED": {
      title = "Trial Abuse Review Cleared";
      description = `Free trial flag cleared and approved for ${targetLabel || "user"}.`;
      badgeTone = "emerald";
      break;
    }
    case "TRIAL_REVIEW_BLOCKED": {
      title = "Trial Abuse Blocked";
      description = `Free trial blocked due to abuse signals for ${targetLabel || "user"}.`;
      badgeTone = "rose";
      break;
    }

    // ----------------------------------------------------
    // SUPPORT
    // ----------------------------------------------------
    case "ESCALATE": {
      title = "Support Ticket Escalated";
      description = `Ticket #${meta.ticketId || ""} escalated to ${meta.category || "Specialist Lead"}.`;
      badgeTone = "amber";
      break;
    }
    case "TRANSFER": {
      title = "Support Ticket Reassigned";
      description = `Ticket #${meta.ticketId || ""} reassigned to ${meta.assignedTo || "staff specialist"}.`;
      badgeTone = "blue";
      break;
    }

    // ----------------------------------------------------
    // DEFAULT FALLBACK (SAFE FAILURE)
    // ----------------------------------------------------
    default: {
      const readable = rawAction
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
      title = readable;
      description = meta.details || meta.message || `Action '${rawAction}' recorded in authoritative audit history.`;
      badgeTone = "zinc";
      break;
    }
  }

  return {
    id: event.id,
    rawAction,
    category,
    title,
    description,
    reason,
    actorLabel,
    actorRole: event.actor?.role || null,
    targetUserLabel: targetLabel,
    amountFormatted,
    formattedDate,
    badgeTone,
    technicalDetails: {
      auditId: event.id,
      rawAction,
      timestamp: dateObj.toISOString(),
      actorId: event.adminId || event.actor?.id || null,
      userId: event.userId || event.user?.id || null,
      parsedMetadata: meta,
    },
  };
}
