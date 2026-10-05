/**
 * Centralized Permission-Aware Navigation System
 * Edclipse Staff & Permissions 3.0
 *
 * Implements the 3 Navigation States:
 * - AVAILABLE: User has sufficient effective permissions. Normal, clickable navigation item.
 * - LOCKED: User lacks permission, but the item is displayed dimmed with a lock icon and tooltip.
 * - HIDDEN: Sensitive or completely irrelevant module omitted entirely from sidebar and Command Palette.
 */

import type { EffectivePermissions } from "./service";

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
  requiredAnyPermissions?: string[];
  requiredAllPermissions?: string[];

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
    visibilityPolicy: "HIDE",
    description: "Operational summary and administrative pulse",
  },
  {
    id: "nav-progress",
    label: "Student Progress",
    href: "/admin/progress",
    workspace: "PLATFORM",
    section: "Overview",
    iconName: "BarChart3",
    requiredAnyPermissions: ["student.view", "users.view", "analytics.view"],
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
    requiredAnyPermissions: ["courses.view"],
    visibilityPolicy: "HIDE",
    description: "Course curriculum, sections, and video lectures",
  },
  {
    id: "nav-content",
    label: "Curriculum Content",
    href: "/admin/content",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "FolderTree",
    requiredAnyPermissions: ["content.view", "courses.view"],
    visibilityPolicy: "HIDE",
    description: "Lecture video sources, Bunny Stream IDs, and attachments",
  },
  {
    id: "nav-homepage",
    label: "Homepage Editor",
    href: "/admin/homepage",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "Eye",
    requiredAnyPermissions: ["homepage.view"],
    visibilityPolicy: "HIDE",
    description: "Dynamic storefront rows, carousels, and banners",
  },
  {
    id: "nav-faq",
    label: "FAQ / Help Center",
    href: "/admin/faq",
    workspace: "PLATFORM",
    section: "Learning Content",
    iconName: "HelpCircle",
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
    requiredAnyPermissions: ["payments.view", "orders.view", "wallet.view"],
    visibilityPolicy: "HIDE",
    description: "Incoming payments, bank deposits, and order settlements",
  },
  {
    id: "nav-tiers",
    label: "Membership Tiers",
    href: "/admin/membership-tiers",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Layers",
    requiredAnyPermissions: ["membership.tiers.view"],
    visibilityPolicy: "HIDE",
    description: "Subscription packages and tier allowances",
  },
  {
    id: "nav-access-matrix",
    label: "Access Matrix",
    href: "/admin/access-matrix",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Sliders",
    requiredAnyPermissions: ["membership.access_matrix.view"],
    visibilityPolicy: "HIDE",
    description: "Course tier entitlements and access rules",
  },
  {
    id: "nav-offers",
    label: "Offers & Promos",
    href: "/admin/offers",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Sparkles",
    requiredAnyPermissions: ["payments.view", "orders.view", "settings.view"],
    visibilityPolicy: "HIDE",
    description: "Promotional discount codes and regional sales",
  },
  {
    id: "nav-rewards",
    label: "Rewards & Loyalty",
    href: "/admin/rewards",
    workspace: "BILLING",
    section: "Commerce & Billing",
    iconName: "Gift",
    requiredAnyPermissions: ["payments.view", "orders.view", "settings.view"],
    visibilityPolicy: "HIDE",
    description: "Student loyalty points and referral rewards",
  },

  // ---------------------------------------------------------------------------
  // SECTION 4: USERS & STAFF
  // ---------------------------------------------------------------------------
  {
    id: "nav-users",
    label: "Users & Accounts",
    href: "/admin/users",
    workspace: "PLATFORM",
    section: "Users & Staff",
    iconName: "Users",
    requiredAnyPermissions: ["users.view", "student.view"],
    visibilityPolicy: "HIDE",
    description: "User directory, applicants, and account verification",
  },
  {
    id: "nav-platform-team",
    label: "Staff & Permissions",
    href: "/admin/platform-team",
    workspace: "PLATFORM",
    section: "Users & Staff",
    iconName: "ShieldAlert",
    requiredAnyPermissions: ["staff.view"],
    visibilityPolicy: "HIDE",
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
    requiredAnyPermissions: ["support.ticket.view"],
    visibilityPolicy: "HIDE",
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
    requiredAnyPermissions: ["audit.view"],
    visibilityPolicy: "HIDE",
    description: "Immutable compliance records and administrative audit log",
  },
  {
    id: "nav-trials",
    label: "Trial Security Queue",
    href: "/admin/trial-reviews",
    workspace: "PLATFORM",
    section: "Audit & Security",
    iconName: "ShieldAlert",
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
    visibilityPolicy: "HIDE",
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
    requiredAnyPermissions: ["settings.view", "audit.view"],
    visibilityPolicy: "HIDE",
    description: "Database latency, cache metrics, and video health",
  },
  {
    id: "nav-settings",
    label: "Platform Settings",
    href: "/admin/settings",
    workspace: "PLATFORM",
    section: "System",
    iconName: "Settings",
    requiredAnyPermissions: ["settings.view"],
    visibilityPolicy: "HIDE",
    description: "Platform branding, video security, and global defaults",
  },
  {
    id: "nav-features",
    label: "Feature Controls",
    href: "/admin/features",
    workspace: "PLATFORM",
    section: "System",
    iconName: "Sliders",
    requiredAnyPermissions: ["features.view"],
    visibilityPolicy: "HIDE",
    description: "Feature flags, beta previews, and emergency kill switches",
  },
];

/**
 * Checks if effective permissions satisfy an item's requirements.
 */
export function isNavItemAuthorized(
  item: AdminNavItem,
  effective: EffectivePermissions
): boolean {
  if (item.founderOnly) {
    return Boolean(effective.isSuperAdmin || effective.isOwner);
  }

  if (effective.isSuperAdmin) return true;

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


/**
 * Evaluates the navigation state for a specific item: AVAILABLE, LOCKED, or HIDDEN.
 */
export function evaluateNavItem(
  item: AdminNavItem,
  effective: EffectivePermissions
): EvaluatedNavItem {
  const authorized = isNavItemAuthorized(item, effective);

  if (authorized) {
    return { ...item, status: "AVAILABLE" };
  }

  if (item.visibilityPolicy === "LOCK") {
    return {
      ...item,
      status: "LOCKED",
      lockReason: "You don't have permission to access this module.",
    };
  }

  return { ...item, status: "HIDDEN" };
}

/**
 * Evaluates all navigation sections based on effective permissions and workspace filter.
 */
export function getAuthorizedNavigation(
  effective: EffectivePermissions,
  workspaceFilter: AdminWorkspace = "ALL"
): EvaluatedNavSection[] {
  const sectionsMap = new Map<string, EvaluatedNavItem[]>();

  for (const item of ADMIN_NAV_REGISTRY) {
    // If workspace filter is set and not ALL, exclude items that don't belong to the workspace
    if (workspaceFilter !== "ALL" && item.workspace !== "ALL" && item.workspace !== workspaceFilter) {
      continue;
    }

    const evaluated = evaluateNavItem(item, effective);
    // Omit HIDDEN items entirely from output
    if (evaluated.status === "HIDDEN") continue;

    if (!sectionsMap.has(item.section)) {
      sectionsMap.set(item.section, []);
    }
    sectionsMap.get(item.section)!.push(evaluated);
  }

  const result: EvaluatedNavSection[] = [];
  for (const [title, items] of sectionsMap.entries()) {
    if (items.length > 0) {
      result.push({
        title,
        workspace: items[0].workspace,
        items,
      });
    }
  }

  return result;
}

/**
 * Computes which workspaces the user is authorized to switch between.
 */
export function getAuthorizedWorkspaces(effective: EffectivePermissions): AdminWorkspace[] {
  if (effective.isSuperAdmin) {
    return ["ALL", "PLATFORM", "BILLING", "SUPPORT"];
  }

  const workspaces: AdminWorkspace[] = ["ALL"];

  // Check Platform: has any platform navigation item
  const hasPlatform = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "PLATFORM" && isNavItemAuthorized(item, effective)
  );
  if (hasPlatform) workspaces.push("PLATFORM");

  // Check Billing: has any billing navigation item
  const hasBilling = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "BILLING" && isNavItemAuthorized(item, effective)
  );
  if (hasBilling) workspaces.push("BILLING");

  // Check Support: has any support navigation item
  const hasSupport = ADMIN_NAV_REGISTRY.some(
    (item) => item.workspace === "SUPPORT" && isNavItemAuthorized(item, effective)
  );
  if (hasSupport) workspaces.push("SUPPORT");

  return workspaces;
}

/**
 * Validates direct URL route access against effective permissions (Part 29).
 */
export function checkDirectUrlAccess(
  pathname: string,
  effective: EffectivePermissions
): { authorized: boolean; reason?: string } {
  if (effective.isSuperAdmin) return { authorized: true };

  // Match closest item in registry
  const matched = ADMIN_NAV_REGISTRY.find(
    (item) => pathname === item.href || (pathname.startsWith(item.href) && item.href !== "/admin")
  );

  if (!matched) {
    // FAIL-CLOSED: Unregistered or unknown administrative routes must be denied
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
