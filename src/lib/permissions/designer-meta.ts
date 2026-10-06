/**
 * Centralized Metadata Layer for Staff & Permissions 3.4
 * "Console Access Designer"
 *
 * Single Source of Truth mapping the real Edclipse Admin Console:
 * Admin Section -> Page -> Feature Group -> Meaningful Action / Data Access
 */

import {
  PERMISSION_REGISTRY,
  PermissionDefinition,
  OWNER_ONLY_PERMISSIONS,
  getAllPrerequisites,
  getDependentPermissions,
} from "./registry";
import { ADMIN_NAV_REGISTRY, AdminNavItem } from "./navigation";
import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  PERMANENT_INVARIANTS,
} from "./capability-registry-4-0";

export interface DesignerActionMeta {
  permissionId: string;
  label: string;
  description: string;
  sensitivity: "NORMAL" | "SENSITIVE" | "CRITICAL";
  dependencies?: string[];
  isOwnerOnly?: boolean;
  contextScope?: string; // Contextual distinction, e.g., "Inside Support Ticket" vs "Global Directory"
  category: string;
  dangerWarning?: string;
  route?: string;
  apiEndpoints?: string[];
}

export interface DesignerFeatureGroupMeta {
  id: string;
  title: string;
  description?: string;
  actions: DesignerActionMeta[];
}

export interface DesignerPageMeta {
  id: string; // matches AdminNavItem.id
  title: string;
  route: string;
  section: string;
  iconName: string;
  description: string;
  pageAccessPermission?: string;
  requiredAnyPermissions?: string[];
  founderOnly?: boolean;
  visibilityPolicy: "HIDE" | "LOCK";
  featureGroups: DesignerFeatureGroupMeta[];
}

export interface DesignerSectionMeta {
  id: string;
  title: string;
  iconName: string;
  description: string;
  pages: DesignerPageMeta[];
}

/**
 * Canonical 7-Section Admin Console Structure with Pages and Feature Groups
 */
export const DESIGNER_SECTIONS: DesignerSectionMeta[] = [
  // =========================================================================
  // 1. OVERVIEW
  // =========================================================================
  {
    id: "overview",
    title: "Overview",
    iconName: "LayoutDashboard",
    description: "Operational pulse, telemetry, and learner progress analytics",
    pages: [
      {
        id: "nav-dashboard",
        title: "Dashboard",
        route: "/admin",
        section: "Overview",
        iconName: "LayoutDashboard",
        description: "Operational summary and administrative pulse",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "dashboard_pulse",
            title: "Operational Visibility",
            description: "View real-time telemetry and permitted operational queue summaries.",
            actions: [
              {
                permissionId: "audit.view",
                label: "View Operational Activity Pulse",
                description: "Inspect recent platform events and administrative changes.",
                sensitivity: "NORMAL",
                category: "Audit",
              },
              {
                permissionId: "settings.view",
                label: "View Platform Environment Status",
                description: "Inspect platform uptime, branding, and environment configuration.",
                sensitivity: "NORMAL",
                category: "Settings",
              },
            ],
          },
        ],
      },
      {
        id: "nav-progress",
        title: "Student Progress",
        route: "/admin/progress",
        section: "Overview",
        iconName: "BarChart3",
        description: "Student completion rates and video watch analytics",
        requiredAnyPermissions: ["student.view", "users.view"],
        visibilityPolicy: "LOCK",
        featureGroups: [
          {
            id: "progress_tracking",
            title: "Progress & Milestone Analytics",
            description: "Track student watch time, milestones, and lecture completion rates.",
            actions: [
              {
                permissionId: "student.view",
                label: "View Student Progress Directory",
                description: "Search learners, inspect progress bars, and view course completion percentages.",
                sensitivity: "NORMAL",
                category: "Students",
              },
              {
                permissionId: "users.view",
                label: "View Student Verification Status",
                description: "Inspect student account states alongside learning milestones.",
                sensitivity: "NORMAL",
                category: "Users",
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 2. LEARNING CONTENT
  // =========================================================================
  {
    id: "learning_content",
    title: "Learning Content",
    iconName: "BookOpen",
    description: "Curriculum authoring, video hosting, storefront CMS, and knowledge base",
    pages: [
      {
        id: "nav-courses",
        title: "Courses",
        route: "/admin/courses",
        section: "Learning Content",
        iconName: "BookOpen",
        description: "Course curriculum, sections, and video lectures",
        pageAccessPermission: "courses.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "course_catalog",
            title: "Catalog Visibility",
            description: "View course listings, titles, and draft/published status.",
            actions: [
              {
                permissionId: "courses.view",
                label: "View Course Catalog",
                description: "Inspect all courses, titles, pricing, and curriculum drafts.",
                sensitivity: "NORMAL",
                category: "Courses",
              },
            ],
          },
          {
            id: "course_authoring",
            title: "Course Authoring & Editing",
            description: "Create courses, edit descriptions, pricing, and instructor assignments.",
            actions: [
              {
                permissionId: "courses.create",
                label: "Create New Courses",
                description: "Create draft courses, define slugs, and establish course metadata.",
                sensitivity: "NORMAL",
                dependencies: ["courses.view"],
                category: "Courses",
              },
              {
                permissionId: "courses.edit",
                label: "Edit Course Metadata & Pricing",
                description: "Update course titles, descriptions, regional pricing, and thumbnails.",
                sensitivity: "NORMAL",
                dependencies: ["courses.view"],
                category: "Courses",
              },
              {
                permissionId: "courses.manage",
                label: "Manage Full Curriculum",
                description: "Reorder curriculum modules and manage multi-instructor settings.",
                sensitivity: "SENSITIVE",
                dependencies: ["courses.edit"],
                category: "Courses",
              },
            ],
          },
          {
            id: "course_lifecycle",
            title: "Publishing & Deletion",
            description: "Control storefront visibility and irreversible course deletion.",
            actions: [
              {
                permissionId: "courses.publish",
                label: "Publish & Unpublish Courses",
                description: "Toggle storefront visibility, enrollment gates, and catalog availability.",
                sensitivity: "SENSITIVE",
                dependencies: ["courses.edit"],
                category: "Courses",
              },
              {
                permissionId: "courses.delete",
                label: "Permanently Delete Courses",
                description: "Permanently delete courses and associated lecture enrollments.",
                sensitivity: "CRITICAL",
                dependencies: ["courses.manage"],
                category: "Courses",
              },
            ],
          },
        ],
      },
      {
        id: "nav-content",
        title: "Curriculum Content",
        route: "/admin/content",
        section: "Learning Content",
        iconName: "FolderTree",
        description: "Lecture video sources, Bunny Stream IDs, and attachments",
        requiredAnyPermissions: ["content.view", "courses.view"],
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "curriculum_structure",
            title: "Section & Structure Organization",
            description: "Organize course sections, chapters, and lecture sequences.",
            actions: [
              {
                permissionId: "courses.structure.manage",
                label: "Manage Course Structure & Sections",
                description: "Create sections, reorder curriculum modules, and define chapter hierarchy.",
                sensitivity: "NORMAL",
                dependencies: ["courses.view"],
                category: "Courses",
              },
            ],
          },
          {
            id: "lecture_media",
            title: "Lectures & Video Assets",
            description: "Upload videos, configure Bunny Stream encoding, and attach resources.",
            actions: [
              {
                permissionId: "content.view",
                label: "View Video Assets & Media Sources",
                description: "Inspect Bunny Stream video encoding status, resolution, and asset keys.",
                sensitivity: "NORMAL",
                category: "Courses",
              },
              {
                permissionId: "courses.lecture.manage",
                label: "Manage Lectures & Attachments",
                description: "Create lectures, attach PDF downloads, and configure preview settings.",
                sensitivity: "NORMAL",
                dependencies: ["courses.structure.manage"],
                category: "Courses",
              },
              {
                permissionId: "content.manage",
                label: "Manage Bunny Stream Media Links",
                description: "Update video streaming URLs, Bunny Stream Library IDs, and video tokens.",
                sensitivity: "SENSITIVE",
                dependencies: ["content.view"],
                category: "Courses",
              },
            ],
          },
        ],
      },
      {
        id: "nav-homepage",
        title: "Homepage Editor",
        route: "/admin/homepage",
        section: "Learning Content",
        iconName: "Eye",
        description: "Dynamic storefront rows, carousels, and banners",
        pageAccessPermission: "homepage.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "storefront_cms",
            title: "Storefront Layout & CMS",
            description: "Configure featured courses, banner carousels, and landing page shelves.",
            actions: [
              {
                permissionId: "homepage.view",
                label: "View Homepage Layouts",
                description: "Preview homepage layouts, draft sections, and promotional banners.",
                sensitivity: "NORMAL",
                category: "Content",
              },
              {
                permissionId: "homepage.manage",
                label: "Manage Homepage CMS & Banners",
                description: "Reorder rows, publish hero carousels, and manage storefront layout.",
                sensitivity: "SENSITIVE",
                dependencies: ["homepage.view"],
                category: "Content",
              },
            ],
          },
        ],
      },
      {
        id: "nav-faq",
        title: "FAQ / Help Center",
        route: "/admin/faq",
        section: "Learning Content",
        iconName: "HelpCircle",
        description: "Help Center articles and student FAQs",
        pageAccessPermission: "faq.view",
        visibilityPolicy: "LOCK",
        featureGroups: [
          {
            id: "faq_management",
            title: "Help Center Content",
            description: "Maintain student knowledge base and frequently asked questions.",
            actions: [
              {
                permissionId: "faq.view",
                label: "View Help Center FAQs",
                description: "Browse knowledge base categories and student FAQ articles.",
                sensitivity: "NORMAL",
                category: "Content",
              },
              {
                permissionId: "faq.manage",
                label: "Manage Help Center FAQs",
                description: "Create, edit, reorder, and archive student FAQ articles.",
                sensitivity: "NORMAL",
                dependencies: ["faq.view"],
                category: "Content",
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 3. COMMERCE & BILLING
  // =========================================================================
  {
    id: "commerce_billing",
    title: "Commerce & Billing",
    iconName: "CreditCard",
    description: "Orders, bank transfer verifications, subscriptions, pricing tiers, and wallet ledger",
    pages: [
      {
        id: "nav-payments",
        title: "Orders & Payments",
        route: "/admin/payments",
        section: "Commerce & Billing",
        iconName: "CreditCard",
        description: "Incoming payments, bank deposits, and order settlements",
        requiredAnyPermissions: ["payments.view", "orders.view", "wallet.view"],
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "payments_ledger",
            title: "Payments Ledger",
            description: "View incoming bank deposits, credit card transactions, and deposit slips.",
            actions: [
              {
                permissionId: "payments.view",
                label: "View Payments Ledger",
                description: "Inspect customer transactions, payment methods, receipts, and amounts.",
                sensitivity: "NORMAL",
                category: "Payments",
              },
            ],
          },
          {
            id: "payment_verification",
            title: "Payment Verification & Actions",
            description: "Verify manual bank transfers and execute refunds or voids.",
            actions: [
              {
                permissionId: "payments.verify",
                label: "Verify Payments & Bank Deposits",
                description: "Confirm deposit slips, match bank balances, and settle pending payments.",
                sensitivity: "CRITICAL",
                dependencies: ["payments.view"],
                category: "Payments",
              },
              {
                permissionId: "payments.reject",
                label: "Reject Invalid Payments",
                description: "Decline illegible or unverified deposit slips with structured note.",
                sensitivity: "SENSITIVE",
                dependencies: ["payments.view"],
                category: "Payments",
              },
              {
                permissionId: "payments.void",
                label: "Void Uncaptured Payments",
                description: "Cancel uncaptured payment transactions before settlement.",
                sensitivity: "CRITICAL",
                dependencies: ["payments.view"],
                category: "Payments",
              },
              {
                permissionId: "payments.refund",
                label: "Refund Customer Payments",
                description: "Authorize refund of settled orders to student balance or bank account.",
                sensitivity: "CRITICAL",
                dependencies: ["payments.view"],
                category: "Payments",
              },
            ],
          },
          {
            id: "orders_management",
            title: "Orders Management",
            description: "Inspect customer orders and manage fulfillment states.",
            actions: [
              {
                permissionId: "orders.view",
                label: "View Customer Orders",
                description: "Browse order records, cart line items, and fulfillment history.",
                sensitivity: "NORMAL",
                category: "Orders",
              },
              {
                permissionId: "orders.manage",
                label: "Manage Customer Orders",
                description: "Cancel, modify, or re-fulfill student orders.",
                sensitivity: "SENSITIVE",
                dependencies: ["orders.view"],
                category: "Orders",
              },
            ],
          },
          {
            id: "wallet_operations",
            title: "Learner Wallet Ledger",
            description: "Inspect learner virtual wallets and perform balance adjustments.",
            actions: [
              {
                permissionId: "wallet.view",
                label: "View Student Wallets",
                description: "Inspect student wallet balances, transaction ledgers, and top-up receipts.",
                sensitivity: "NORMAL",
                category: "Wallet",
              },
              {
                permissionId: "wallet.verify_topup",
                label: "Verify Wallet Top-Ups",
                description: "Approve wallet credit balance top-ups following bank transfer.",
                sensitivity: "CRITICAL",
                dependencies: ["wallet.view"],
                category: "Wallet",
              },
              {
                permissionId: "wallet.adjust",
                label: "Adjust Wallet Balances",
                description: "Manually credit or debit learner wallet balances with mandatory reason.",
                sensitivity: "CRITICAL",
                dependencies: ["wallet.view"],
                category: "Wallet",
              },
            ],
          },
          {
            id: "subscriptions_management",
            title: "Subscriptions Management",
            description: "Manage recurring student subscriptions and complimentary access.",
            actions: [
              {
                permissionId: "subscriptions.view",
                label: "View Active Subscriptions",
                description: "Inspect active student subscriptions, auto-renewal dates, and billing periods.",
                sensitivity: "NORMAL",
                category: "Subscriptions",
              },
              {
                permissionId: "subscriptions.manage",
                label: "Manage Subscription Cycles",
                description: "Cancel, pause, or update recurring subscription cycles.",
                sensitivity: "SENSITIVE",
                dependencies: ["subscriptions.view"],
                category: "Subscriptions",
              },
              {
                permissionId: "subscriptions.grant",
                label: "Grant Complimentary Subscriptions",
                description: "Grant free subscription periods to students with mandatory reason.",
                sensitivity: "SENSITIVE",
                dependencies: ["subscriptions.view"],
                category: "Subscriptions",
              },
            ],
          },
        ],
      },
      {
        id: "nav-tiers",
        title: "Membership Tiers",
        route: "/admin/membership-tiers",
        section: "Commerce & Billing",
        iconName: "Layers",
        description: "Subscription packages and tier allowances",
        pageAccessPermission: "membership.tiers.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "tier_configuration",
            title: "Membership Tier Architecture",
            description: "Configure tier definitions, pricing allowances, and course allowances.",
            actions: [
              {
                permissionId: "membership.tiers.view",
                label: "View Membership Tiers",
                description: "Inspect all membership packages, monthly/yearly pricing, and quotas.",
                sensitivity: "NORMAL",
                category: "Memberships",
              },
              {
                permissionId: "membership.tiers.manage",
                label: "Manage Membership Tiers",
                description: "Create, edit pricing, update allowances, and archive membership packages.",
                sensitivity: "SENSITIVE",
                dependencies: ["membership.tiers.view"],
                category: "Memberships",
              },
            ],
          },
        ],
      },
      {
        id: "nav-access-matrix",
        title: "Access Matrix",
        route: "/admin/access-matrix",
        section: "Commerce & Billing",
        iconName: "Sliders",
        description: "Course tier entitlements and access rules",
        pageAccessPermission: "membership.access_matrix.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "matrix_configuration",
            title: "Course-Tier Entitlements Matrix",
            description: "Map which courses are unlocked by each membership tier.",
            actions: [
              {
                permissionId: "membership.access_matrix.view",
                label: "View Access Matrix",
                description: "View the matrix mapping membership tiers to included courses.",
                sensitivity: "NORMAL",
                category: "Memberships",
              },
              {
                permissionId: "membership.access_matrix.manage",
                label: "Manage Access Matrix",
                description: "Update which courses are unlocked across tier tiers and individual passes.",
                sensitivity: "SENSITIVE",
                dependencies: ["membership.access_matrix.view"],
                category: "Memberships",
              },
            ],
          },
        ],
      },
      {
        id: "nav-offers",
        title: "Offers & Promos",
        route: "/admin/offers",
        section: "Commerce & Billing",
        iconName: "Sparkles",
        description: "Promotional discount codes and regional sales",
        requiredAnyPermissions: ["payments.view", "orders.view", "settings.view"],
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "promotions_config",
            title: "Discounts & Campaigns",
            description: "Inspect discount codes and manage promotional campaigns.",
            actions: [
              {
                permissionId: "payments.view",
                label: "View Promotion Analytics",
                description: "Inspect coupon conversion rates, discount margins, and checkout savings.",
                sensitivity: "NORMAL",
                category: "Payments",
              },
              {
                permissionId: "settings.manage",
                label: "Manage Promotional Campaigns",
                description: "Create coupon codes, set expiration dates, and apply discount percentages.",
                sensitivity: "CRITICAL",
                category: "Settings",
              },
            ],
          },
        ],
      },
      {
        id: "nav-rewards",
        title: "Rewards & Loyalty",
        route: "/admin/rewards",
        section: "Commerce & Billing",
        iconName: "Gift",
        description: "Student loyalty points and referral rewards",
        requiredAnyPermissions: ["payments.view", "orders.view", "settings.view"],
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "rewards_config",
            title: "Loyalty Points & Referrals",
            description: "View student loyalty points ledger and configure referral rewards.",
            actions: [
              {
                permissionId: "payments.view",
                label: "View Loyalty Ledger",
                description: "Inspect earned reward points and referral bonus redemptions.",
                sensitivity: "NORMAL",
                category: "Payments",
              },
              {
                permissionId: "settings.manage",
                label: "Configure Loyalty Rules",
                description: "Adjust reward points conversion rates and referral thresholds.",
                sensitivity: "CRITICAL",
                category: "Settings",
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 4. USERS & STAFF
  // =========================================================================
  {
    id: "users_staff",
    title: "Users & Staff",
    iconName: "Users",
    description: "Learner directory, account verification, platform staff roster, and access control",
    pages: [
      {
        id: "nav-users",
        title: "Users & Accounts",
        route: "/admin/users",
        section: "Users & Staff",
        iconName: "Users",
        description: "User directory, applicants, and account verification",
        requiredAnyPermissions: ["users.view", "student.view"],
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "users_directory",
            title: "User Directory & Profiles",
            description: "Search, filter, and inspect learner accounts and security profiles.",
            actions: [
              {
                permissionId: "users.view",
                label: "View User Accounts (Global Directory)",
                description: "Browse the full user directory and view account verification states.",
                sensitivity: "NORMAL",
                contextScope: "Global User Management",
                category: "Users",
              },
              {
                permissionId: "student.view",
                label: "View Student Directory",
                description: "Search learners, inspect progress profiles, and view account statuses.",
                sensitivity: "NORMAL",
                contextScope: "Global Student Directory",
                category: "Students",
              },
              {
                permissionId: "student.basic_view",
                label: "View Basic Student Info",
                description: "Inspect student basic identity, email, name, and regional pricing tier.",
                sensitivity: "NORMAL",
                category: "Students",
              },
              {
                permissionId: "student.sensitive_view",
                label: "View Sensitive Student Details",
                description: "Inspect student security details, session history, and administrative audit trails.",
                sensitivity: "SENSITIVE",
                dependencies: ["student.view"],
                category: "Students",
              },
            ],
          },
          {
            id: "applicant_decisions",
            title: "Registration & Applicant Decisions",
            description: "Review pending account applicants and approve or decline access.",
            actions: [
              {
                permissionId: "users.approve",
                label: "Approve User Accounts",
                description: "Review pending applicants and approve accounts into active membership.",
                sensitivity: "SENSITIVE",
                dependencies: ["users.view"],
                category: "Users",
              },
              {
                permissionId: "users.reject",
                label: "Reject User Accounts",
                description: "Decline pending access requests with mandatory structured reason.",
                sensitivity: "SENSITIVE",
                dependencies: ["users.view"],
                category: "Users",
              },
            ],
          },
          {
            id: "account_enforcement",
            title: "Account Enforcement & Lifecycle",
            description: "Manage suspensions, reactivations, and permanent account removal.",
            actions: [
              {
                permissionId: "users.suspend",
                label: "Suspend User Accounts",
                description: "Suspend learner accounts with reason and evict active sessions.",
                sensitivity: "CRITICAL",
                dependencies: ["users.view"],
                category: "Users",
              },
              {
                permissionId: "users.reactivate",
                label: "Reactivate User Accounts",
                description: "Restore access to suspended or rejected learner accounts.",
                sensitivity: "SENSITIVE",
                dependencies: ["users.view"],
                category: "Users",
              },
              {
                permissionId: "users.delete",
                label: "Permanently Delete Users",
                description: "Permanently purge user accounts and associated records from the platform.",
                sensitivity: "CRITICAL",
                dependencies: ["users.view"],
                category: "Users",
              },
            ],
          },
          {
            id: "regional_pricing_mgmt",
            title: "Regional Pricing & Currency (Global Authority)",
            description: "Inspect and update student home country and regional pricing tier.",
            actions: [
              {
                permissionId: "student.region.view",
                label: "View Student Pricing Region (Global Accounts)",
                description: "See the student's authoritative pricing region and country. Does not allow changes.",
                sensitivity: "NORMAL",
                dependencies: ["student.basic_view"],
                contextScope: "Global User Management",
                category: "Students",
              },
              {
                permissionId: "student.region.manage",
                label: "Manage Student Pricing Region (Global Accounts)",
                description: "Update student home country and regional pricing tier.",
                sensitivity: "SENSITIVE",
                dependencies: ["student.region.view"],
                contextScope: "Global User Management",
                category: "Students",
              },
            ],
          },
          {
            id: "sessions_security",
            title: "Sessions & Device Security",
            description: "Inspect active learner login sessions and terminate compromised devices.",
            actions: [
              {
                permissionId: "users.sessions.view",
                label: "View User Sessions",
                description: "Inspect active learner login sessions, client devices, and IP records.",
                sensitivity: "NORMAL",
                dependencies: ["users.view"],
                category: "Users",
              },
              {
                permissionId: "users.sessions.revoke",
                label: "Revoke User Sessions",
                description: "Terminate remote student login sessions and enforce session logout.",
                sensitivity: "SENSITIVE",
                dependencies: ["users.sessions.view"],
                category: "Users",
              },
            ],
          },
          {
            id: "student_memberships",
            title: "Student Memberships & Entitlements",
            description: "View and adjust subscription periods on student accounts.",
            actions: [
              {
                permissionId: "student.membership.view",
                label: "View Student Memberships",
                description: "Inspect student subscription periods, active quotas, and tier expirations.",
                sensitivity: "NORMAL",
                dependencies: ["student.view"],
                category: "Students",
              },
              {
                permissionId: "student.membership.edit",
                label: "Modify Student Memberships",
                description: "Manually extend, grant, or revoke student subscription tiers.",
                sensitivity: "SENSITIVE",
                dependencies: ["student.membership.view"],
                category: "Students",
              },
            ],
          },
        ],
      },
      {
        id: "nav-platform-team",
        title: "Staff & Permissions",
        route: "/admin/platform-team",
        section: "Users & Staff",
        iconName: "ShieldAlert",
        description: "Staff roster, 7 canonical roles, and personal access overrides",
        pageAccessPermission: "staff.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "staff_roster",
            title: "Staff Directory",
            description: "Inspect platform staff members, active assignments, and security states.",
            actions: [
              {
                permissionId: "staff.view",
                label: "View Staff Roster",
                description: "Access platform staff directory and view operational assignments.",
                sensitivity: "NORMAL",
                category: "Staff",
              },
            ],
          },
          {
            id: "staff_lifecycle",
            title: "Staff Onboarding & Offboarding",
            description: "Send invitations, manage staff suspensions, and offboard employees.",
            actions: [
              {
                permissionId: "staff.invite",
                label: "Invite Staff Members",
                description: "Generate invitation tokens and invite new personnel into staff roles.",
                sensitivity: "SENSITIVE",
                dependencies: ["staff.view"],
                category: "Staff",
              },
              {
                permissionId: "staff.suspend",
                label: "Suspend Staff Access",
                description: "Immediately suspend compromised or departing staff accounts.",
                sensitivity: "CRITICAL",
                dependencies: ["staff.view"],
                category: "Staff",
              },
              {
                permissionId: "staff.restore",
                label: "Restore Suspended Staff",
                description: "Reactivate suspended platform staff members.",
                sensitivity: "CRITICAL",
                dependencies: ["staff.view"],
                category: "Staff",
              },
              {
                permissionId: "staff.remove",
                label: "Remove From Staff",
                description: "Revoke staff privileges and revert user to standard student account safely.",
                sensitivity: "CRITICAL",
                dependencies: ["staff.view"],
                category: "Staff",
              },
            ],
          },
          {
            id: "staff_routing",
            title: "Operational Routing & Teams",
            description: "Assign staff to administrative branches and operational teams.",
            actions: [
              {
                permissionId: "staff.transfer",
                label: "Transfer Staff Branch / Team",
                description: "Transfer staff members across teams or update operational assignments.",
                sensitivity: "SENSITIVE",
                dependencies: ["staff.view"],
                category: "Staff",
              },
              {
                permissionId: "staff.team.manage",
                label: "Manage Operational Teams",
                description: "Create operational routing teams and assign leads.",
                sensitivity: "SENSITIVE",
                dependencies: ["staff.view"],
                category: "Staff",
              },
              {
                permissionId: "staff.branch.manage",
                label: "Manage Administrative Workspaces",
                description: "Manage branch boundaries (Platform, Billing, Support).",
                sensitivity: "CRITICAL",
                dependencies: ["staff.view"],
                category: "Staff",
              },
            ],
          },
          {
            id: "access_designer",
            title: "Access & Security Designer",
            description: "Edit role defaults and customize individual staff permission overrides.",
            actions: [
              {
                permissionId: "staff.role.manage",
                label: "Manage Role Capability Defaults",
                description: "Configure default permissions for the 7 canonical platform roles.",
                sensitivity: "CRITICAL",
                dependencies: ["staff.view"],
                category: "Staff",
              },
              {
                permissionId: "staff.permission.edit",
                label: "Edit Personal Permissions & Overrides",
                description: "Configure individual DEFAULT / ALLOW / DENY staff overrides.",
                sensitivity: "CRITICAL",
                dependencies: ["staff.view"],
                category: "Staff",
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 5. SUPPORT
  // =========================================================================
  {
    id: "support",
    title: "Support",
    iconName: "LifeBuoy",
    description: "Customer service queues, conversation threads, and ticket resolution lifecycle",
    pages: [
      {
        id: "nav-support",
        title: "Support Desk",
        route: "/admin/support",
        section: "Support",
        iconName: "LifeBuoy",
        description: "Student inquiries, conversation queues, and resolution workflows",
        pageAccessPermission: "support.ticket.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "queue_visibility",
            title: "Queue Visibility",
            description: "Read incoming student support tickets and inspect conversation queues.",
            actions: [
              {
                permissionId: "support.ticket.view",
                label: "View Support Tickets",
                description: "Access the staff support queue and read student conversation threads.",
                sensitivity: "NORMAL",
                contextScope: "Support Queue",
                category: "Support",
              },
            ],
          },
          {
            id: "ticket_actions",
            title: "Ticket Actions & Conversation",
            description: "Send student-visible replies and post private internal staff notes.",
            actions: [
              {
                permissionId: "support.ticket.reply",
                label: "Reply to Support Tickets",
                description: "Post student-visible messages to support conversations.",
                sensitivity: "NORMAL",
                dependencies: ["support.ticket.view"],
                category: "Support",
              },
              {
                permissionId: "support.ticket.internal_note",
                label: "Post Internal Staff Notes",
                description: "Add private, staff-only notes to support conversation threads.",
                sensitivity: "NORMAL",
                dependencies: ["support.ticket.view"],
                category: "Support",
              },
            ],
          },
          {
            id: "workflow_delegation",
            title: "Workflow Delegation & Escalation",
            description: "Assign tickets across staff members or escalate to specialists.",
            actions: [
              {
                permissionId: "support.ticket.assign",
                label: "Assign & Transfer Support Tickets",
                description: "Assign tickets to self or delegate across support team members.",
                sensitivity: "NORMAL",
                dependencies: ["support.ticket.view"],
                category: "Support",
              },
              {
                permissionId: "support.ticket.escalate",
                label: "Escalate Support Tickets",
                description: "Escalate tickets requiring higher-tier specialist or administrative authority.",
                sensitivity: "SENSITIVE",
                dependencies: ["support.ticket.view"],
                category: "Support",
              },
            ],
          },
          {
            id: "resolution_lifecycle",
            title: "Resolution Lifecycle",
            description: "Resolve completed inquiries or reopen previously resolved tickets.",
            actions: [
              {
                permissionId: "support.ticket.resolve",
                label: "Resolve & Close Tickets",
                description: "Mark student inquiries as resolved or closed with resolution notes.",
                sensitivity: "NORMAL",
                dependencies: ["support.ticket.view"],
                category: "Support",
              },
              {
                permissionId: "support.ticket.reopen",
                label: "Reopen Resolved Tickets",
                description: "Reopen tickets that were previously resolved or closed.",
                sensitivity: "SENSITIVE",
                dependencies: ["support.ticket.resolve"],
                category: "Support",
              },
            ],
          },
          {
            id: "contextual_student_data",
            title: "Contextual Student Data (Inside Ticket)",
            description: "View student identity and pricing region within the ticket without global directory access.",
            actions: [
              {
                permissionId: "student.basic_view",
                label: "View Basic Student Info in Ticket",
                description: "Inspect ticket author's name, email, and basic learner identity.",
                sensitivity: "NORMAL",
                contextScope: "Inside Support Ticket Only",
                category: "Students",
              },
              {
                permissionId: "student.region.view",
                label: "View Pricing Region in Ticket",
                description: "Inspect ticket author's authoritative pricing region and country.",
                sensitivity: "NORMAL",
                dependencies: ["student.basic_view"],
                contextScope: "Inside Support Ticket Only",
                category: "Students",
              },
            ],
          },
          {
            id: "contextual_sensitive_data",
            title: "Contextual Financial & Membership Data",
            description: "Access financial and subscription context directly linked to the ticket.",
            actions: [
              {
                permissionId: "support.view_payment_context",
                label: "View Payment Context in Support",
                description: "Access linked order, deposit slip, and payment summaries inside support tickets.",
                sensitivity: "SENSITIVE",
                dependencies: ["support.ticket.view"],
                contextScope: "Inside Support Ticket Only",
                category: "Support",
              },
              {
                permissionId: "student.membership.view",
                label: "View Student Membership Tier in Ticket",
                description: "Inspect ticket author's active subscription package and tier expiration.",
                sensitivity: "NORMAL",
                dependencies: ["student.view"],
                contextScope: "Inside Support Ticket Only",
                category: "Students",
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 6. AUDIT & SECURITY
  // =========================================================================
  {
    id: "audit_security",
    title: "Audit & Security",
    iconName: "ShieldCheck",
    description: "Immutable compliance trails, multi-device abuse reviews, and owner security",
    pages: [
      {
        id: "nav-audit",
        title: "Central Audit Log",
        route: "/admin/audit",
        section: "Audit & Security",
        iconName: "History",
        description: "Immutable compliance records and administrative audit log",
        pageAccessPermission: "audit.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "audit_compliance",
            title: "Immutable Compliance Trails",
            description: "Search and inspect administrative audit records across all modules.",
            actions: [
              {
                permissionId: "audit.view",
                label: "View Central Audit Trails",
                description: "Search, filter, and inspect immutable system audit records.",
                sensitivity: "NORMAL",
                category: "Audit",
              },
            ],
          },
        ],
      },
      {
        id: "nav-trials",
        title: "Trial Security Queue",
        route: "/admin/trial-reviews",
        section: "Audit & Security",
        iconName: "ShieldAlert",
        description: "Multi-device signals and free trial abuse detection",
        requiredAnyPermissions: ["users.approve", "users.view", "security.manage"],
        visibilityPolicy: "LOCK",
        featureGroups: [
          {
            id: "trial_reviews",
            title: "Abuse Signals & Multi-Device Queue",
            description: "Inspect device fingerprint mismatches and enforce trial integrity.",
            actions: [
              {
                permissionId: "security.view",
                label: "View Security Anomaly Signals",
                description: "Inspect IP clusters, device fingerprints, and account risk scores.",
                sensitivity: "SENSITIVE",
                category: "Security",
              },
              {
                permissionId: "security.manage",
                label: "Manage Security Reviews & Restrictions",
                description: "Dismiss false positives or flag abusive multi-device trial attempts.",
                sensitivity: "CRITICAL",
                dependencies: ["security.view"],
                category: "Security",
              },
            ],
          },
        ],
      },
      {
        id: "nav-advanced-security",
        title: "Advanced Security",
        route: "/admin/claim-owner",
        section: "Audit & Security",
        iconName: "ShieldCheck",
        description: "Founder-only platform security, master invariants, and emergency break-glass",
        founderOnly: true,
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "break_glass",
            title: "Break-Glass Emergency Controls",
            description: "Emergency administrative access overrides with mandatory audit.",
            actions: [
              {
                permissionId: "security.break_glass",
                label: "Break-Glass Emergency Access",
                description: "Activate emergency bypass with real-time audit notification.",
                sensitivity: "CRITICAL",
                dependencies: ["security.manage"],
                category: "Security",
              },
            ],
          },
          {
            id: "owner_invariants",
            title: "Platform Owner Prerogatives (Protected)",
            description: "Permanent owner-locked capabilities that cannot be granted or delegated.",
            actions: [
              {
                permissionId: "branch.ceiling.edit",
                label: "Edit Authority Boundaries",
                description: "Modify the maximum capability ceiling for administrative branches.",
                sensitivity: "CRITICAL",
                isOwnerOnly: true,
                category: "Owner Only",
              },
              {
                permissionId: "staff.assign_super_admin",
                label: "Assign Platform Ownership (Disabled)",
                description: "Transfer primary platform ownership to another user account.",
                sensitivity: "CRITICAL",
                isOwnerOnly: true,
                category: "Owner Only",
              },
              {
                permissionId: "owner.change_email",
                label: "Change Platform Owner Identity",
                description: "Update the root platform founder account email address.",
                sensitivity: "CRITICAL",
                isOwnerOnly: true,
                category: "Owner Only",
              },
              {
                permissionId: "security.master_bypass",
                label: "Master Security Override (Disabled)",
                description: "Bypass MFA or regional security verification in emergencies.",
                sensitivity: "CRITICAL",
                isOwnerOnly: true,
                category: "Owner Only",
              },
              {
                permissionId: "audit.purge",
                label: "Purge Audit Trails (Disabled)",
                description: "Permanently delete historical compliance records (Permanently Disabled).",
                sensitivity: "CRITICAL",
                isOwnerOnly: true,
                category: "Owner Only",
              },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 7. SYSTEM
  // =========================================================================
  {
    id: "system",
    title: "System",
    iconName: "Settings",
    description: "Platform health monitoring, global configuration, and emergency kill switches",
    pages: [
      {
        id: "nav-health",
        title: "Platform Health Center",
        route: "/admin/health",
        section: "System",
        iconName: "Activity",
        description: "Database latency, cache metrics, and video health",
        requiredAnyPermissions: ["settings.view", "audit.view"],
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "system_telemetry",
            title: "Telemetry & Health Monitoring",
            description: "Inspect database connection pool, Redis cache hit rates, and Bunny video delivery.",
            actions: [
              {
                permissionId: "settings.view",
                label: "View System Telemetry",
                description: "Inspect server uptime, memory usage, and background worker queues.",
                sensitivity: "NORMAL",
                category: "Settings",
              },
              {
                permissionId: "audit.view",
                label: "View Health Incident Log",
                description: "Inspect automated health check warnings and threshold incidents.",
                sensitivity: "NORMAL",
                category: "Audit",
              },
            ],
          },
        ],
      },
      {
        id: "nav-settings",
        title: "Platform Settings",
        route: "/admin/settings",
        section: "System",
        iconName: "Settings",
        description: "Platform branding, video security, and global defaults",
        pageAccessPermission: "settings.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "settings_mutation",
            title: "Global Platform Configuration",
            description: "Manage platform branding, payment gateway keys, and video watermark policies.",
            actions: [
              {
                permissionId: "settings.view",
                label: "View Platform Settings",
                description: "Inspect current branding, supported currencies, and video settings.",
                sensitivity: "NORMAL",
                category: "Settings",
              },
              {
                permissionId: "settings.manage",
                label: "Manage Platform Settings",
                description: "Modify site branding, payment gateways, currencies, and support emails.",
                sensitivity: "CRITICAL",
                dependencies: ["settings.view"],
                category: "Settings",
              },
            ],
          },
        ],
      },
      {
        id: "nav-features",
        title: "Feature Controls",
        route: "/admin/features",
        section: "System",
        iconName: "Sliders",
        description: "Feature flags, beta previews, and emergency kill switches",
        pageAccessPermission: "features.view",
        visibilityPolicy: "HIDE",
        featureGroups: [
          {
            id: "feature_flags",
            title: "Feature Flags & Beta Controls",
            description: "Inspect rollout percentages and toggle experimental functionality.",
            actions: [
              {
                permissionId: "features.view",
                label: "View Feature Controls",
                description: "Inspect active feature flags, rollout percentages, and target cohorts.",
                sensitivity: "NORMAL",
                category: "Features",
              },
              {
                permissionId: "features.manage",
                label: "Toggle Platform Features",
                description: "Enable or disable platform feature flags and beta enrollments.",
                sensitivity: "CRITICAL",
                dependencies: ["features.view"],
                category: "Features",
              },
            ],
          },
          {
            id: "emergency_killswitch",
            title: "Emergency Kill Switch",
            description: "System-wide instant shutdown of vulnerable platform modules.",
            actions: [
              {
                permissionId: "features.killswitch",
                label: "Emergency Kill Switch",
                description: "Instantly disable registration, payments, or streaming in security incidents.",
                sensitivity: "CRITICAL",
                dependencies: ["features.manage"],
                category: "Features",
              },
            ],
          },
          {
            id: "admin_approvals",
            title: "Two-Person Sensitive Approvals",
            description: "Review pending requests for destructive actions requiring second-officer sign-off.",
            actions: [
              {
                permissionId: "approvals.view",
                label: "View Approvals & Requests",
                description: "Inspect pending requests requiring dual administrative authorization.",
                sensitivity: "NORMAL",
                category: "Approvals",
              },
              {
                permissionId: "approvals.decide",
                label: "Approve / Deny Sensitive Requests",
                description: "Authorize or reject sensitive dual-control administrative actions.",
                sensitivity: "CRITICAL",
                dependencies: ["approvals.view"],
                category: "Approvals",
              },
            ],
          },
        ],
      },
    ],
  },
];

/**
 * Returns a flat array of all pages across all sections.
 */
export function getAllDesignerPages(): DesignerPageMeta[] {
  return DESIGNER_SECTIONS.flatMap((sec) => sec.pages);
}

/**
 * Finds a page by its navigation id (e.g., 'nav-support') or route.
 */
export function getDesignerPageById(pageId: string): DesignerPageMeta | undefined {
  return getAllDesignerPages().find((p) => p.id === pageId || p.route === pageId);
}

/**
 * Returns all actions contained in a page.
 */
export function getPageActions(page: DesignerPageMeta): DesignerActionMeta[] {
  return page.featureGroups.flatMap((fg) => fg.actions);
}

/**
 * Finds the section and page containing a given permissionId.
 */
export function findLocationForPermission(permissionId: string): {
  section: DesignerSectionMeta;
  page: DesignerPageMeta;
  featureGroup: DesignerFeatureGroupMeta;
  action: DesignerActionMeta;
} | undefined {
  for (const section of DESIGNER_SECTIONS) {
    for (const page of section.pages) {
      for (const featureGroup of page.featureGroups) {
        for (const action of featureGroup.actions) {
          if (action.permissionId === permissionId) {
            return { section, page, featureGroup, action };
          }
        }
      }
    }
  }
  return undefined;
}

/**
 * Evaluates the human-facing Effective Access Breakdown for a permission:
 * Role Default + Personal Override + Temporary Grant + Dependencies + Branch Ceiling = Effective Access
 */
export interface EffectiveExplanation {
  permissionId: string;
  label: string;
  roleDefault: boolean;
  personalOverride: "ALLOW" | "DENY" | "DEFAULT";
  temporaryGrant: { active: boolean; expiresAt?: string; reason?: string } | null;
  prerequisites: Array<{ id: string; label: string; satisfied: boolean }>;
  allPrerequisitesSatisfied: boolean;
  branchCeilingPermitted: boolean;
  branchName?: string;
  effectiveAccess: boolean;
  reason: string;
  isOwnerOnly: boolean;
}

export function explainEffectiveAccess(
  permissionId: string,
  params: {
    roleCode: string;
    roleDefaults: Set<string>;
    personalOverride?: "ALLOW" | "DENY" | "DEFAULT";
    temporaryGrants?: Array<{ permission: string; expiresAt: string; reason: string }>;
    branchCeiling?: Set<string>;
    branchName?: string;
    isSuperAdmin?: boolean;
    allEffectiveSet: Set<string>;
  }
): EffectiveExplanation {
  const perm = PERMISSION_REGISTRY.find((p) => p.id === permissionId);
  const label = perm?.label || permissionId;
  const isOwnerOnly = perm?.isOwnerOnly || OWNER_ONLY_PERMISSIONS.includes(permissionId);

  if (params.isSuperAdmin) {
    return {
      permissionId,
      label,
      roleDefault: true,
      personalOverride: "DEFAULT",
      temporaryGrant: null,
      prerequisites: [],
      allPrerequisitesSatisfied: true,
      branchCeilingPermitted: true,
      effectiveAccess: true,
      reason: "Root Platform Owner / Super Admin possesses inherent master authority.",
      isOwnerOnly,
    };
  }

  const roleDefault = params.roleDefaults.has(permissionId);
  const personalOverride = params.personalOverride || "DEFAULT";

  const now = new Date();
  const temp = params.temporaryGrants?.find(
    (g) => g.permission === permissionId && new Date(g.expiresAt) > now
  );
  const temporaryGrant = temp
    ? { active: true, expiresAt: temp.expiresAt, reason: temp.reason }
    : null;

  // Prerequisite check
  const prereqIds = getAllPrerequisites(permissionId);
  const prerequisites = prereqIds.map((pId) => {
    const pDef = PERMISSION_REGISTRY.find((p) => p.id === pId);
    return {
      id: pId,
      label: pDef?.label || pId,
      satisfied: params.allEffectiveSet.has(pId),
    };
  });
  const allPrerequisitesSatisfied = prerequisites.every((p) => p.satisfied);

  // Branch ceiling
  const branchCeilingPermitted = params.branchCeiling
    ? params.branchCeiling.has(permissionId)
    : true;

  // 1. Personal DENY is strictly authoritative
  if (personalOverride === "DENY") {
    return {
      permissionId,
      label,
      roleDefault,
      personalOverride,
      temporaryGrant,
      prerequisites,
      allPrerequisitesSatisfied,
      branchCeilingPermitted,
      branchName: params.branchName,
      effectiveAccess: false,
      reason: "Personal DENY override takes absolute precedence over role defaults and grants.",
      isOwnerOnly,
    };
  }

  // 2. Owner-only cannot be granted to staff
  if (isOwnerOnly) {
    return {
      permissionId,
      label,
      roleDefault: false,
      personalOverride,
      temporaryGrant,
      prerequisites,
      allPrerequisitesSatisfied,
      branchCeilingPermitted: false,
      branchName: params.branchName,
      effectiveAccess: false,
      reason: "Platform Owner prerogative locked to root founder. Cannot be delegated or inherited.",
      isOwnerOnly: true,
    };
  }

  // 3. Raw authority check
  let rawGranted = false;
  let rawSource = "";

  if (personalOverride === "ALLOW") {
    rawGranted = true;
    rawSource = "Personal ALLOW override";
  } else if (temporaryGrant?.active) {
    rawGranted = true;
    rawSource = `Temporary grant (expires ${new Date(temporaryGrant.expiresAt!).toLocaleDateString()})`;
  } else if (roleDefault) {
    rawGranted = true;
    rawSource = `Inherited from ${params.roleCode} role defaults`;
  }

  if (!rawGranted) {
    return {
      permissionId,
      label,
      roleDefault,
      personalOverride,
      temporaryGrant,
      prerequisites,
      allPrerequisitesSatisfied,
      branchCeilingPermitted,
      branchName: params.branchName,
      effectiveAccess: false,
      reason: `Not granted by ${params.roleCode} role defaults and has no active override.`,
      isOwnerOnly,
    };
  }

  // 4. Branch ceiling check
  if (!branchCeilingPermitted) {
    return {
      permissionId,
      label,
      roleDefault,
      personalOverride,
      temporaryGrant,
      prerequisites,
      allPrerequisitesSatisfied,
      branchCeilingPermitted: false,
      branchName: params.branchName,
      effectiveAccess: false,
      reason: `Restricted by ${params.branchName || "administrative"} branch authority boundary.`,
      isOwnerOnly,
    };
  }

  // 5. Dependency check
  if (!allPrerequisitesSatisfied) {
    const missing = prerequisites.filter((p) => !p.satisfied).map((p) => p.label).join(", ");
    return {
      permissionId,
      label,
      roleDefault,
      personalOverride,
      temporaryGrant,
      prerequisites,
      allPrerequisitesSatisfied: false,
      branchCeilingPermitted,
      branchName: params.branchName,
      effectiveAccess: false,
      reason: `Granted via ${rawSource}, but missing required prerequisite(s): ${missing}.`,
      isOwnerOnly,
    };
  }

  // 6. Successfully Allowed
  return {
    permissionId,
    label,
    roleDefault,
    personalOverride,
    temporaryGrant,
    prerequisites,
    allPrerequisitesSatisfied: true,
    branchCeilingPermitted: true,
    branchName: params.branchName,
    effectiveAccess: true,
    reason: `Active and permitted via ${rawSource}.`,
    isOwnerOnly,
  };
}

/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — CANONICAL DESIGNER SECTIONS (DYNAMIC)
 * ============================================================================
 */
export function buildDesignerSections40(): DesignerSectionMeta[] {
  const canonicalSections: Array<{
    id: string;
    title: string;
    iconName: string;
    description: string;
  }> = [
    {
      id: "overview",
      title: "Overview",
      iconName: "LayoutDashboard",
      description: "Operational pulse, telemetry, and learner progress analytics",
    },
    {
      id: "learning_content",
      title: "Learning Content",
      iconName: "BookOpen",
      description: "Course curriculum, video streaming, attachments, and student FAQ",
    },
    {
      id: "commerce_billing",
      title: "Commerce & Billing",
      iconName: "CreditCard",
      description: "Payment verification, subscription tiers, access matrix, and loyalty rewards",
    },
    {
      id: "users_staff",
      title: "Users & Staff",
      iconName: "Users",
      description: "Student accounts, User 360, staff hierarchy, delegations, and branch administration",
    },
    {
      id: "support",
      title: "Support",
      iconName: "LifeBuoy",
      description: "Customer support tickets, triage queues, SLA enforcement, and student drawer",
    },
    {
      id: "audit_security",
      title: "Audit & Security",
      iconName: "ShieldAlert",
      description: "Forensic audit logging, session security, and free trial fraud reviews",
    },
    {
      id: "system",
      title: "System",
      iconName: "Settings",
      description: "Platform health status, system configuration, feature flags, and video CDN",
    },
  ];

  const sections: DesignerSectionMeta[] = [];

  for (const sDef of canonicalSections) {
    const secCaps = CAPABILITY_REGISTRY_4_0.filter((c) => c.section === sDef.title);
    const pagesInSec = Array.from(new Set(secCaps.map((c) => c.page)));

    const pages: DesignerPageMeta[] = [];

    for (const pageTitle of pagesInSec) {
      const pageCaps = secCaps.filter((c) => c.page === pageTitle);
      const entryCap = pageCaps.find((c) => c.type === "ENTRY");

      const navItem = ADMIN_NAV_REGISTRY.find(
        (n) =>
          n.label === pageTitle ||
          (entryCap && n.requiredCapability === entryCap.id) ||
          n.href.includes(pageTitle.toLowerCase().replace(/[^a-z0-9]/g, ""))
      );

      const pageId = navItem?.id || `nav-${pageTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      const pageRoute = navItem?.href || (entryCap?.routes?.[0] || "/admin");
      const iconName = navItem?.iconName || sDef.iconName;
      const description = navItem?.description || entryCap?.description || `${pageTitle} administrative area`;
      const visibilityPolicy = navItem?.visibilityPolicy || (entryCap?.presentationPolicy === "HIDDEN" ? "HIDE" : "LOCK");

      const entryAndViews = pageCaps.filter(
        (c) => c.type === "ENTRY" || (c.type === "VIEW" && (!c.parent || c.parent === entryCap?.id))
      );

      const featureGroups: DesignerFeatureGroupMeta[] = [];

      if (entryAndViews.length > 0) {
        featureGroups.push({
          id: `${pageId}-access`,
          title: "Page Access & Primary Views",
          description: "Module entry gates, main overview, and primary navigation.",
          actions: entryAndViews.map((c) => ({
            permissionId: c.id,
            label: c.name,
            description: c.description,
            sensitivity: c.sensitivity === "HIGH_RISK" ? "CRITICAL" : c.sensitivity === "SENSITIVE" ? "SENSITIVE" : "NORMAL",
            dependencies: c.dependencies,
            isOwnerOnly: c.sensitivity === "OWNER_ONLY" || PERMANENT_INVARIANTS.has(c.id),
            category: c.type,
            dangerWarning: c.dangerWarning,
            route: c.routes?.[0],
            apiEndpoints: c.apiEndpoints,
          })),
        });
      }

      const remainingCaps = pageCaps.filter((c) => !entryAndViews.includes(c));
      const parentGroups = new Map<string, typeof remainingCaps>();

      for (const cap of remainingCaps) {
        let parentKey = cap.parent || "General Controls";
        const parentCap = CAPABILITY_MAP_4_0.get(parentKey);
        const groupTitle = parentCap ? parentCap.name : (cap.type === "DATA" ? "Data Visibility & Fields" : "Operational Actions");

        if (!parentGroups.has(groupTitle)) {
          parentGroups.set(groupTitle, []);
        }
        parentGroups.get(groupTitle)!.push(cap);
      }

      for (const [groupTitle, gCaps] of parentGroups.entries()) {
        featureGroups.push({
          id: `${pageId}-${groupTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: groupTitle,
          actions: gCaps.map((c) => ({
            permissionId: c.id,
            label: c.name,
            description: c.description,
            sensitivity: c.sensitivity === "HIGH_RISK" ? "CRITICAL" : c.sensitivity === "SENSITIVE" ? "SENSITIVE" : "NORMAL",
            dependencies: c.dependencies,
            isOwnerOnly: c.sensitivity === "OWNER_ONLY" || PERMANENT_INVARIANTS.has(c.id),
            category: c.type,
            dangerWarning: c.dangerWarning,
            route: c.routes?.[0],
            apiEndpoints: c.apiEndpoints,
          })),
        });
      }

      pages.push({
        id: pageId,
        title: pageTitle,
        route: pageRoute,
        section: sDef.title,
        iconName,
        description,
        pageAccessPermission: entryCap?.id,
        founderOnly: entryCap?.sensitivity === "OWNER_ONLY",
        visibilityPolicy: visibilityPolicy as "HIDE" | "LOCK",
        featureGroups,
      });
    }

    sections.push({
      id: sDef.id,
      title: sDef.title,
      iconName: sDef.iconName,
      description: sDef.description,
      pages,
    });
  }

  return sections;
}

export const DESIGNER_SECTIONS_4_0: DesignerSectionMeta[] = buildDesignerSections40();

export function getAllDesignerPages40(): DesignerPageMeta[] {
  return DESIGNER_SECTIONS_4_0.flatMap((sec) => sec.pages);
}
