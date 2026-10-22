/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — ADMINISTRATIVE SSO BRIDGE SERVICE
 * ============================================================================
 *
 * Implements client-side dispatch of single-use, cryptographically verified
 * SSO transition tickets to seamlessly open web administration consoles.
 */

import { DesktopSession } from "../types";
import { desktopFetch } from "./desktopHttp";
import { getServerUrl } from "./desktopEnvironment";
import { openSystemBrowser } from "./desktopAuth";

export interface AdminPortalDef {
  id: string;
  label: string;
  destination: string;
  description: string;
  requiredCapability?: string;
  badge?: string;
}

export const ADMIN_PORTALS: AdminPortalDef[] = [
  {
    id: "support",
    label: "Support Desk",
    destination: "/admin/support",
    description: "Ticket triaging, student inquiry threads & SLA timers",
    requiredCapability: "support.ticket.view",
    badge: "SLA Desk",
  },
  {
    id: "payments",
    label: "Payments & Invoices",
    destination: "/admin/payments",
    description: "Regional transaction ledger, manual wire approvals & refunds",
    requiredCapability: "commerce.payments.view",
    badge: "Ledger",
  },
  {
    id: "access-matrix",
    label: "Access Matrix",
    destination: "/admin/access-matrix",
    description: "Course access rules, tier bundles & regional pricing matrices",
    requiredCapability: "commerce.matrix.view",
    badge: "Matrix",
  },
  {
    id: "health",
    label: "System Health",
    destination: "/admin/health",
    description: "Database latency telemetry, Redis caches & CDN connection health",
    requiredCapability: "system.health.view",
    badge: "Live Telemetry",
  },
  {
    id: "audit",
    label: "Security Audit Trail",
    destination: "/admin/audit",
    description: "Tamper-evident logs of staff mutations and security alerts",
    requiredCapability: "security.audit.view",
    badge: "Audit",
  },
  {
    id: "team",
    label: "Staff & Platform Team",
    destination: "/admin/platform-team",
    description: "Staff directory, branches, roles & device registrations",
    requiredCapability: "staff.roster.view",
    badge: "Staff",
  },
  {
    id: "users",
    label: "Student Directory",
    destination: "/admin/users",
    description: "Student accounts, residency verification, enrollment quotas & wallet inspection",
    requiredCapability: "users.directory.view",
    badge: "Students",
  },
];

/**
 * Checks whether the active desktop session holds authority to access a given portal.
 */
export function canAccessAdminPortal(portal: AdminPortalDef, session: DesktopSession | null): boolean {
  if (!session || !session.user) return false;
  if (
    session.user.role === "SUPER_ADMIN" ||
    session.user.role === "FOUNDER" ||
    (session.user as any).superAdminClaimedAt != null ||
    (session.user as any).isSuperAdmin
  ) {
    return true;
  }
  if (!portal.requiredCapability) return true;
  return Boolean(session.capabilities && session.capabilities[portal.requiredCapability]);
}

/**
 * Dispatches an SSO authorization ticket request and opens the system default browser.
 */
export async function launchAdminPortal(
  destination: string,
  session: DesktopSession | null,
  serverUrl: string = getServerUrl()
): Promise<{ success: boolean; error?: string }> {
  if (!session || !session.accessToken) {
    return { success: false, error: "DESKTOP_AUTH_REQUIRED" };
  }

  try {
    const res = await desktopFetch(`${serverUrl}/api/desktop/auth/sso`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.accessToken}`,
      },
      body: { destination },
    });

    if (!res || !res.ok) {
      const errCode = res?.data?.error || "SSO_DISPATCH_FAILED";
      const errMsg = res?.data?.message || "Failed to negotiate single-sign-on ticket with server.";
      return { success: false, error: `${errCode}: ${errMsg}` };
    }

    const ssoPath = res.data?.ssoPath;
    if (!ssoPath) {
      return { success: false, error: "INVALID_SSO_RESPONSE" };
    }

    // Construct authoritative full URL targeting default browser
    const fullLaunchUrl = `${serverUrl.replace(/\/+$/, "")}${ssoPath}`;
    await openSystemBrowser(fullLaunchUrl);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "NETWORK_ERROR" };
  }
}
