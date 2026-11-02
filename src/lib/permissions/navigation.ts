/**
 * Centralized Permission & Capability-Aware Navigation System
 * Edclipse Staff & Permissions 4.0
 *
 * Implements the 3 Canonical Navigation States:
 * - AVAILABLE: User has sufficient effective capability. Normal, clickable navigation item.
 * - LOCKED: User lacks capability, but the item is displayed visible + dimmed with a lock icon and tooltip.
 * - HIDDEN: Sensitive/owner-only module omitted entirely from sidebar and Command Palette.
 *
 * Core UX Rule:
 * DENIED ≠ DISAPPEARED
 * DENIED = VISIBLE BUT LOCKED
 */

import type { EffectivePermissions } from "./service";
import type { EffectiveCapabilitiesResult40 } from "./effective-4-0";

export type AdminWorkspace = "ALL" | "PLATFORM" | "BILLING" | "SUPPORT";
export type VisibilityPolicy = "HIDE" | "LOCK";
export type NavItemStatus = "AVAILABLE" | "LOCKED" | "HIDDEN";

export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
  exact?: boolean;
  workspace: AdminWorkspace;
  section: string;
  iconName: string;
  founderOnly?: boolean;
  requiredCapability?: string; // Canonical 4.0 Capability ID
  requiredAnyCapabilities?: string[];
  requiredAnyPermissions?: string[]; // 3.4 Legacy fallback
  requiredAllPermissions?: string[]; // 3.4 Legacy fallback
  visibilityPolicy: VisibilityPolicy;
  description?: string;
}

export interface EvaluatedNavItem extends AdminNavItem {
  status: NavItemStatus;
  lockReason?: string;
}

export interface EvaluatedNavSection {
  title: string;
  workspace: AdminWorkspace;
  items: EvaluatedNavItem[];
}

export const ADMIN_NAV_REGISTRY: AdminNavItem[] = [
  // ---------------------------------------------------------------------------
  // SECTION 1: OVERVIEW
  // ---------------------------------------------------------------------------
  {
    id: "nav-dashboard",
    label: "Dashboard",
    href: "/admin",
    exact: true,
    workspace: "ALL",
    section: "Overview",
    iconName: "LayoutDashboard",
    requiredCapability: "console.dashboard.enter",
    visibilityPolicy: "LOCK",
    description: "Operational summary and administrative pulse",
  },
  {
    id: "nav-progress",
    label: "Student Progress",
    href: "/admin/progress",
    workspace: "PLATFORM",
    section: "Overview",
    iconName: "BarChart3",
    requiredCapability: "learning.progress.enter",
    requiredAnyPermissions: ["student.view", "users.view"],
    visibilityPolicy: "LOCK",
    description: "Student completion rates and video watch analytics",
  },

  // ---------------------------------------------------------------------------
  // SECTION 2: LEARNING CONTENT
  // ---------------------------------------------------------------------------
  {
    id: "nav-courses",
    label: "Courses",
    href: "/admin/courses",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "BookOpen",
    requiredCapability: "content.courses.enter",
    requiredAnyPermissions: ["courses.view"],
    visibilityPolicy: "LOCK",
    description: "Course curriculum, sections, and video lectures",
  },
  {
    id: "nav-content",
    label: "Curriculum Content",
    href: "/admin/content",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "FolderTree",
    requiredCapability: "content.curriculum.enter",
    requiredAnyPermissions: ["content.view", "courses.view"],
    visibilityPolicy: "LOCK",
    description: "Lecture video sources, Bunny Stream IDs, and attachments",
  },
  {
    id: "nav-homepage",
    label: "Homepage Editor",
    href: "/admin/homepage",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "Eye",
    requiredCapability: "content.homepage.enter",
    requiredAnyPermissions: ["homepage.view"],
    visibilityPolicy: "LOCK",
    description: "Dynamic storefront rows, carousels, and banners",
  },
  {
    id: "nav-faq",
    label: "FAQ / Help Center",
    href: "/admin/faq",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "HelpCircle",
    requiredCapability: "content.faq.enter",
    requiredAnyPermissions: ["faq.view"],
    visibilityPolicy: "LOCK",
    description: "Help Center articles and student FAQs",
  },

  // ---------------------------------------------------------------------------
  // SECTION 3: COMMERCE & BILLING
  // ---------------------------------------------------------------------------
  {
    id: "nav-payments",
    label: "Orders & Payments",
    href: "/admin/payments",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "CreditCard",
    requiredCapability: "commerce.payments.enter",
    requiredAnyPermissions: ["payments.view", "orders.view", "wallet.view"],
    visibilityPolicy: "LOCK",
    description: "Incoming payments, bank deposits, and order settlements",
  },
  {
    id: "nav-reconciliation",
    label: "Bank Reconciliation",
    href: "/admin/payments/reconciliation",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Building2",
    requiredCapability: "commerce.payments.enter",
    requiredAnyPermissions: ["payments.view", "orders.view"],
    visibilityPolicy: "LOCK",
    description: "Bank statement ingestion, duplicate detection, and advisory matching",
  },
  {
    id: "nav-dlq",
    label: "Payment DLQ",
    href: "/admin/payments/dlq",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "AlertTriangle",
    requiredCapability: "commerce.payments.enter",
    requiredAnyPermissions: ["payments.view", "orders.view"],
    visibilityPolicy: "LOCK",
    description: "Payment dead-letter queue, automated retries, and quarantine recovery",
  },
  {
    id: "nav-tiers",
    label: "Membership Tiers",
    href: "/admin/membership-tiers",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Layers",
    requiredCapability: "commerce.tiers.enter",
    requiredAnyPermissions: ["membership.tiers.view"],
    visibilityPolicy: "LOCK",
    description: "Subscription packages and tier allowances",
  },
  {
    id: "nav-access-matrix",
    label: "Access Matrix",
    href: "/admin/access-matrix",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Sliders",
    requiredCapability: "commerce.matrix.enter",
    requiredAnyPermissions: ["membership.access_matrix.view"],
    visibilityPolicy: "LOCK",
    description: "Course tier entitlements and access rules",
  },
  {
    id: "nav-offers",
    label: "Offers & Promos",
    href: "/admin/offers",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Sparkles",
    requiredCapability: "commerce.offers.enter",
    requiredAnyPermissions: ["payments.view", "orders.view", "settings.view"],
    visibilityPolicy: "LOCK",
    description: "Promotional discount codes and regional sales",
  },
  {
    id: "nav-rewards",
    label: "Rewards & Loyalty",
    href: "/admin/rewards",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Gift",
    requiredCapability: "commerce.loyalty.enter",
    requiredAnyPermissions: ["payments.view", "orders.view", "settings.view"],
    visibilityPolicy: "LOCK",
    description: "Student loyalty points and referral rewards",
  },

  // ---------------------------------------------------------------------------
  // SECTION 4: USERS & STAFF
  // ---------------------------------------------------------------------------
  {
    id: "nav-users",
    label: "Users & Accounts",
    href: "/admin/users",
    exact: true,
    workspace: "PLATFORM",
    section: "Users & Staff",
    iconName: "Users",
    requiredCapability: "users.directory.enter",
    requiredAnyPermissions: ["users.view", "student.view"],
    visibilityPolicy: "LOCK",
    description: "User directory, applicants, and account verification",
  },
  {
    id: "nav-platform-team",
    label: "Staff & Permissions",
    href: "/admin/platform-team",
    workspace: "PLATFORM",
    section: "Users & Staff",
    iconName: "ShieldAlert",
    requiredCapability: "staff.console.enter",
    requiredAnyPermissions: ["staff.view"],
    visibilityPolicy: "LOCK",
    description: "Staff roster, 7 canonical roles, and personal access overrides",
  },

  // ---------------------------------------------------------------------------
  // SECTION 5: SUPPORT
  // ---------------------------------------------------------------------------
  {
    id: "nav-support",
    label: "Support Desk",
    href: "/admin/support",
    workspace: "SUPPORT",
    section: "Support",
    iconName: "LifeBuoy",
    requiredCapability: "support.desk.enter",
    requiredAnyPermissions: ["support.ticket.view"],
    visibilityPolicy: "LOCK",
    description: "Student inquiries, conversation queues, and resolution workflows",
  },

  // ---------------------------------------------------------------------------
  // SECTION 6: AUDIT & SECURITY
  // ---------------------------------------------------------------------------
  {
    id: "nav-audit",
    label: "Central Audit Log",
    href: "/admin/audit",
    workspace: "PLATFORM",
    section: "Audit & Security",
    iconName: "History",
    requiredCapability: "security.audit.enter",
    requiredAnyPermissions: ["audit.view"],
    visibilityPolicy: "LOCK",
    description: "Immutable compliance records and administrative audit log",
  },
  {
    id: "nav-trials",
    label: "Trial Security Queue",
    href: "/admin/trial-reviews",
    workspace: "PLATFORM",
    section: "Audit & Security",
    iconName: "ShieldAlert",
    requiredCapability: "security.trials.enter",
    requiredAnyPermissions: ["users.approve", "users.view", "security.manage"],
    visibilityPolicy: "LOCK",
    description: "Multi-device signals and free trial abuse detection",
  },
  {
    id: "nav-advanced-security",
    label: "Advanced Security",
    href: "/admin/claim-owner",
    workspace: "PLATFORM",
    section: "Audit & Security",
    iconName: "ShieldCheck",
    founderOnly: true,
    requiredCapability: "security.founder.enter",
    visibilityPolicy: "HIDE", // EXPLICIT METADATA CLASSIFICATION: Concealed for non-owners
    description: "Founder-only platform security, master invariants, and emergency break-glass",
  },

  // ---------------------------------------------------------------------------
  // SECTION 7: SYSTEM
  // ---------------------------------------------------------------------------
  {
    id: "nav-health",
    label: "Platform Health Center",
    href: "/admin/health",
    workspace: "PLATFORM",
    section: "System",
    iconName: "Activity",
    requiredCapability: "system.health.enter",
    requiredAnyPermissions: ["settings.view", "audit.view"],
    visibilityPolicy: "LOCK",
    description: "Database latency, cache metrics, and video health",
  },
  {
    id: "nav-settings",
    label: "Platform Settings",
    href: "/admin/settings",
    workspace: "PLATFORM",
    section: "System",
    iconName: "Settings",
    requiredCapability: "system.settings.enter",
    requiredAnyPermissions: ["settings.view"],
    visibilityPolicy: "LOCK",
    description: "Platform branding, video security, and global defaults",
  },
  {
    id: "nav-features",
    label: "Feature Controls",
    href: "/admin/features",
    workspace: "PLATFORM",
    section: "System",
    iconName: "Sliders",
    requiredCapability: "system.features.enter",
    requiredAnyPermissions: ["features.view"],
    visibilityPolicy: "LOCK",
    description: "Feature flags, beta previews, and emergency kill switches",
  },
];

/**
 * Checks if effective 4.0 capabilities satisfy an item's requirements.
 */
export function isNavItemAuthorized40(
  item: AdminNavItem,
  effective: {
    isOwner?: boolean;
    isSuperAdmin?: boolean;
    capabilities: Record<string, boolean>;
  }
): boolean {
  if (item.founderOnly) {
    return Boolean(effective.isOwner);
  }

  if (effective.isOwner) return true;

  if (item.requiredCapability) {
    return Boolean(effective.capabilities[item.requiredCapability]);
  }

  if (item.requiredAnyCapabilities && item.requiredAnyCapabilities.length > 0) {
    return item.requiredAnyCapabilities.some((c) => Boolean(effective.capabilities[c]));
  }

  return true;
}

/**
 * Evaluates the navigation state for a specific item under 4.0: AVAILABLE, LOCKED, or HIDDEN.
 */
export function evaluateNavItem40(
  item: AdminNavItem,
  effective: {
    isOwner?: boolean;
    isSuperAdmin?: boolean;
    capabilities: Record<string, boolean>;
    presentations?: Record<string, string>;
  }
): EvaluatedNavItem {
  const authorized = isNavItemAuthorized40(item, effective);

  if (authorized) {
    return { ...item, status: "AVAILABLE" };
  }

  // Explicit HIDDEN metadata policy or Founder-only
  if (item.founderOnly && !effective.isOwner) {
    return { ...item, status: "HIDDEN" };
  }

  if (item.visibilityPolicy === "HIDE") {
    return { ...item, status: "HIDDEN" };
  }

  // Canonical default for denied items: VISIBLE + LOCKED
  return {
    ...item,
    status: "LOCKED",
    lockReason: `You don't have permission to access ${item.label}.`,
  };
}

/**
 * Evaluates all navigation sections based on 4.0 effective capabilities and workspace filter.
 */
export function getAuthorizedNavigation40(
  effective: {
    isOwner?: boolean;
    isSuperAdmin?: boolean;
    capabilities: Record<string, boolean>;
    presentations?: Record<string, string>;
  },
  workspaceFilter: AdminWorkspace = "ALL"
): EvaluatedNavSection[] {
  const sectionsMap = new Map<string, EvaluatedNavItem[]>();

  for (const item of ADMIN_NAV_REGISTRY) {
    if (workspaceFilter !== "ALL" && item.workspace !== "ALL" && item.workspace !== workspaceFilter) {
      continue;
    }

    const evaluated = evaluateNavItem40(item, effective);

    // Filter out HIDDEN items completely
    if (evaluated.status === "HIDDEN") {
      continue;
    }

    if (!sectionsMap.has(item.section)) {
      sectionsMap.set(item.section, []);
    }
    sectionsMap.get(item.section)!.push(evaluated);
  }

  const sections: EvaluatedNavSection[] = [];
  for (const [title, items] of sectionsMap.entries()) {
    if (items.length > 0) {
      sections.push({
        title,
        workspace: items[0].workspace,
        items,
      });
    }
  }

  return sections;
}

/**
 * Returns available workspaces under 4.0.
 */
export function getAuthorizedWorkspaces40(
  effective: {
    isOwner?: boolean;
    isSuperAdmin?: boolean;
    capabilities: Record<string, boolean>;
  }
): AdminWorkspace[] {
  const workspaces: AdminWorkspace[] = ["ALL"];

  const hasPlatform = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "PLATFORM" && isNavItemAuthorized40(item, effective)
  );
  if (hasPlatform) workspaces.push("PLATFORM");

  const hasBilling = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "BILLING" && isNavItemAuthorized40(item, effective)
  );
  if (hasBilling) workspaces.push("BILLING");

  const hasSupport = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "SUPPORT" && isNavItemAuthorized40(item, effective)
  );
  if (hasSupport) workspaces.push("SUPPORT");

  return workspaces;
}

/**
 * Canonical Route Matcher mapping pathname to ADMIN_NAV_REGISTRY items.
 * Supports exact matching, contextual detail routes (e.g. /admin/users/[id]),
 * and longest-prefix route matching.
 */
export function matchAdminNavRoute(pathname: string): AdminNavItem | undefined {
  if (!pathname) return undefined;
  const cleanPath = pathname.split("?")[0].replace(/\/+$/, "") || "/admin";

  // Exact match first
  const exact = ADMIN_NAV_REGISTRY.find((item) => item.href === cleanPath);
  if (exact) return exact;

  // Contextual user detail match (e.g. /admin/users/[id])
  if (cleanPath.startsWith("/admin/users/") && cleanPath !== "/admin/users") {
    return {
      id: "nav-user-detail",
      label: "User Profile 360",
      href: "/admin/users/",
      workspace: "PLATFORM",
      section: "Users & Staff",
      iconName: "Users",
      requiredCapability: "users.detail.enter",
      visibilityPolicy: "LOCK",
      description: "Student identity, enrollment history, and security timeline",
    };
  }

  // Longest prefix match
  const matches = ADMIN_NAV_REGISTRY.filter(
    (item) => item.href !== "/admin" && cleanPath.startsWith(item.href)
  ).sort((a, b) => b.href.length - a.href.length);

  if (matches.length > 0) return matches[0];

  if (cleanPath === "/admin") {
    return ADMIN_NAV_REGISTRY.find((item) => item.id === "nav-dashboard");
  }

  return undefined;
}

/**
 * Direct URL access validator for 4.0.
 * Distinguishes AVAILABLE, LOCKED (render shell), and HIDDEN (redirect).
 * Enforces console.dashboard.enter on /admin with zero bypasses.
 */
export function checkDirectUrlAccess40(
  pathname: string,
  effective: {
    isOwner?: boolean;
    isSuperAdmin?: boolean;
    capabilities: Record<string, boolean>;
    [key: string]: any;
  }
): {
  authorized: boolean;
  status: NavItemStatus;
  matchedItem?: AdminNavItem;
  reason?: string;
} {
  if (effective.isOwner) {
    return { authorized: true, status: "AVAILABLE" };
  }

  const matched = matchAdminNavRoute(pathname);

  if (!matched) {
    // Fail closed for unknown routes
    return {
      authorized: false,
      status: "HIDDEN",
      reason: "Access Denied: Unregistered administrative route.",
    };
  }

  const evaluated = evaluateNavItem40(matched, effective);

  if (evaluated.status === "AVAILABLE") {
    return { authorized: true, status: "AVAILABLE", matchedItem: matched };
  }

  return {
    authorized: false,
    status: evaluated.status,
    matchedItem: matched,
    reason: evaluated.lockReason || `Access Denied: You do not have permission to view ${matched.label}.`,
  };
}

// ============================================================================
// 3.4 BACKWARD-COMPATIBLE WRAPPERS
// ============================================================================

export function isNavItemAuthorized(
  item: AdminNavItem,
  effective: EffectivePermissions
): boolean {
  if (item.founderOnly) {
    return Boolean(effective.isSuperAdmin || effective.isOwner);
  }
  if (effective.isSuperAdmin) return true;

  if (item.requiredCapability && effective.permissions) {
    if (effective.permissions[item.requiredCapability]) return true;
  }

  if (item.requiredAllPermissions && item.requiredAllPermissions.length > 0) {
    const hasAll = item.requiredAllPermissions.every((p) => Boolean(effective.permissions[p]));
    if (!hasAll) return false;
  }

  if (item.requiredAnyPermissions && item.requiredAnyPermissions.length > 0) {
    const hasAny = item.requiredAnyPermissions.some((p) => Boolean(effective.permissions[p]));
    if (!hasAny) return false;
  }

  return true;
}

export function evaluateNavItem(
  item: AdminNavItem,
  effective: EffectivePermissions
): EvaluatedNavItem {
  const authorized = isNavItemAuthorized(item, effective);
  if (authorized) return { ...item, status: "AVAILABLE" };

  if (item.founderOnly && !effective.isSuperAdmin && !effective.isOwner) {
    return { ...item, status: "HIDDEN" };
  }

  if (item.visibilityPolicy === "HIDE") {
    return { ...item, status: "HIDDEN" };
  }

  return {
    ...item,
    status: "LOCKED",
    lockReason: `You don't have permission to access ${item.label}.`,
  };
}

export function getAuthorizedNavigation(
  effective: EffectivePermissions,
  workspaceFilter: AdminWorkspace = "ALL"
): EvaluatedNavSection[] {
  const sectionsMap = new Map<string, EvaluatedNavItem[]>();

  for (const item of ADMIN_NAV_REGISTRY) {
    if (workspaceFilter !== "ALL" && item.workspace !== "ALL" && item.workspace !== workspaceFilter) {
      continue;
    }
    const evaluated = evaluateNavItem(item, effective);
    if (evaluated.status === "HIDDEN") continue;

    if (!sectionsMap.has(item.section)) {
      sectionsMap.set(item.section, []);
    }
    sectionsMap.get(item.section)!.push(evaluated);
  }

  const sections: EvaluatedNavSection[] = [];
  for (const [title, items] of sectionsMap.entries()) {
    if (items.length > 0) {
      sections.push({
        title,
        workspace: items[0].workspace,
        items,
      });
    }
  }
  return sections;
}

export function getAuthorizedWorkspaces(
  effective: EffectivePermissions
): AdminWorkspace[] {
  const workspaces: AdminWorkspace[] = ["ALL"];
  const hasPlatform = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "PLATFORM" && isNavItemAuthorized(item, effective)
  );
  if (hasPlatform) workspaces.push("PLATFORM");

  const hasBilling = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "BILLING" && isNavItemAuthorized(item, effective)
  );
  if (hasBilling) workspaces.push("BILLING");

  const hasSupport = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "SUPPORT" && isNavItemAuthorized(item, effective)
  );
  if (hasSupport) workspaces.push("SUPPORT");

  return workspaces;
}

export function checkDirectUrlAccess(
  pathname: string,
  effective: EffectivePermissions
): { authorized: boolean; reason?: string } {
  if (effective.isSuperAdmin) return { authorized: true };

  const matched = ADMIN_NAV_REGISTRY.find(
    (item) => pathname === item.href || (pathname.startsWith(item.href) && item.href !== "/admin")
  );

  if (!matched) {
    return {
      authorized: false,
      reason: "Access Denied: Unregistered or unknown administrative route.",
    };
  }

  const authorized = isNavItemAuthorized(matched, effective);
  if (!authorized) {
    return {
      authorized: false,
      reason: `Access Denied: You do not have permission to view ${matched.label}.`,
    };
  }

  return { authorized: true };
}
