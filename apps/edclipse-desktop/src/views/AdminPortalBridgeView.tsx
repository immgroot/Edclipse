import React, { useState } from "react";
import {
  LifeBuoy,
  CreditCard,
  Layers,
  Activity,
  FileText,
  ShieldCheck,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Lock,
} from "lucide-react";
import { DesktopSession } from "../types";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import {
  ADMIN_PORTALS,
  canAccessAdminPortal,
  launchAdminPortal,
} from "../services/desktopAdminSso";

export interface AdminPortalBridgeViewProps {
  portalId: string;
  session: DesktopSession | null;
  onNavigateHome: () => void;
  onOpenAuth?: () => void;
}

const PORTAL_FEATURE_DETAILS: Record<string, string[]> = {
  support: [
    "Live ticket triage with student context and enrollment verification",
    "Priority SLA timer monitors and automated escalation rules",
    "Internal staff notes and cross-department routing",
    "Full student communication history with zero client-side caching",
  ],
  payments: [
    "Real-time payment receipt ledger with transaction status",
    "Process subscription verification and refund triggers",
    "Wallet balance adjustment audits with supervisor approval",
    "Direct integration with payment gateway webhooks",
  ],
  "access-matrix": [
    "Multi-tier membership bundle authorization configuration",
    "Regional pricing multiplier override tables",
    "Course access rule enforcement and prerequisite trees",
    "Instant cache invalidation on rule mutations",
  ],
  health: [
    "Live database connection pool metrics and query latency",
    "Redis cache hit-rate and memory consumption monitors",
    "Bunny Stream CDN edge connectivity and replication status",
    "Automated health check probes and platform uptime tracking",
  ],
  audit: [
    "Immutable PostgreSQL audit event stream with tamper verification",
    "Filter by actor, action type, IP address, and target resource",
    "Detailed JSON metadata diff inspection for administrative operations",
    "Strict founder-only audit integrity invariants",
  ],
};

export const AdminPortalBridgeView: React.FC<AdminPortalBridgeViewProps> = ({
  portalId,
  session,
  onNavigateHome,
  onOpenAuth,
}) => {
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchSuccess, setLaunchSuccess] = useState(false);

  const portal = ADMIN_PORTALS.find((p) => p.id === portalId) || {
    id: portalId,
    label: "Web Administration Console",
    destination: `/admin/${portalId}`,
    description: "Secure web administrative console.",
    requiredCapability: `admin.${portalId}.view`,
    badge: "Console",
  };

  const isAllowed = canAccessAdminPortal(portal, session);
  const features = PORTAL_FEATURE_DETAILS[portalId] || [
    "Authoritative server-side RBAC 4.0 enforcement",
    "Single-sign-on session continuity via secure 60s ticket",
    "Tamper-resistant audit logging on all administrative actions",
    "Full synchronization with desktop control center",
  ];

  const handleLaunch = async () => {
    if (!session) {
      onOpenAuth?.();
      return;
    }

    if (!isAllowed) {
      setLaunchError(`Access restricted: requires capability '${portal.requiredCapability}'.`);
      return;
    }

    setIsLaunching(true);
    setLaunchError(null);
    setLaunchSuccess(false);

    try {
      const res = await launchAdminPortal(portal.destination, session);
      if (res.success) {
        setLaunchSuccess(true);
      } else {
        setLaunchError(res.error || "Failed to launch administration portal.");
      }
    } catch (err: any) {
      setLaunchError(err?.message || "An unexpected error occurred while launching browser.");
    } finally {
      setIsLaunching(false);
    }
  };

  const renderIcon = (id: string, className: string) => {
    switch (id) {
      case "support":
        return <LifeBuoy className={className} />;
      case "payments":
        return <CreditCard className={className} />;
      case "access-matrix":
        return <Layers className={className} />;
      case "health":
        return <Activity className={className} />;
      case "audit":
        return <FileText className={className} />;
      default:
        return <ExternalLink className={className} />;
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto py-4">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-br from-surface to-surface-elevated border border-border-base relative overflow-hidden shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2">
              <Badge variant="brand" dot>
                PHASE 2.1 SSO QUICK BRIDGE
              </Badge>
              <Badge variant={isAllowed ? "success" : "danger"}>
                {isAllowed ? "CAPABILITY GRANTED" : "CAPABILITY REQUIRED"}
              </Badge>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center shrink-0">
                {renderIcon(portal.id, "w-5 h-5 text-brand")}
              </div>
              <div>
                <h1 className="text-xl font-bold text-content-primary tracking-tight">
                  {portal.label}
                </h1>
                <p className="text-xs text-content-secondary leading-relaxed mt-0.5">
                  {portal.description}
                </p>
              </div>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onNavigateHome}>
              Back to Dashboard
            </Button>
          </div>
        </div>
      </div>

      {/* Action / Launch Card */}
      <Card variant="default" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-content-primary flex items-center gap-2">
              <span>Web Administration Console Transition</span>
              <Badge variant="info" size="sm">
                Target: {portal.destination}
              </Badge>
            </h3>
            <p className="text-xs text-content-secondary">
              Open the web management interface in your default system browser with your verified staff identity.
            </p>
          </div>

          <div className="shrink-0">
            {isAllowed ? (
              <Button
                variant="primary"
                size="md"
                isLoading={isLaunching}
                onClick={handleLaunch}
                leftIcon={!isLaunching ? <ExternalLink className="w-4 h-4" /> : undefined}
              >
                {isLaunching ? "Negotiating Session..." : "Open Web Admin Portal"}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="md"
                disabled
                leftIcon={<Lock className="w-4 h-4 text-content-muted" />}
              >
                Access Restricted
              </Button>
            )}
          </div>
        </div>

        {/* Feedback states */}
        {launchSuccess && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              Single-Sign-On bridge negotiated successfully! Web browser opened with authenticated session to{" "}
              <code className="font-mono font-semibold">{portal.destination}</code>.
            </span>
          </div>
        )}

        {launchError && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{launchError}</span>
          </div>
        )}
      </Card>

      {/* Security & Cryptographic Invariants */}
      <Card variant="subtle" className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-content-primary flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-brand" />
            <span>Single-Sign-On Security Architecture</span>
          </span>
          <span className="text-[11px] font-mono text-content-muted">Zero-Trust Invariants</span>
        </div>
        <p className="text-xs text-content-secondary leading-relaxed">
          The desktop client does not transmit your master credentials or bearer tokens via URL parameters. Instead, it securely exchanges your active desktop bearer token for a high-entropy, cryptographically signed authorization ticket (60s TTL).
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-xs">
          <div className="p-2.5 rounded-lg bg-surface border border-border-base">
            <div className="font-semibold text-content-primary flex items-center gap-1.5 mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Atomic Single-Use</span>
            </div>
            <p className="text-[11px] text-content-muted">
              Ticket is atomically invalidated on server-side redemption, preventing replay attacks.
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-surface border border-border-base">
            <div className="font-semibold text-content-primary flex items-center gap-1.5 mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Destination Allowlist</span>
            </div>
            <p className="text-[11px] text-content-muted">
              Redirect target is strictly bounded to verified administrative paths, blocking open redirects.
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-surface border border-border-base">
            <div className="font-semibold text-content-primary flex items-center gap-1.5 mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>Authoritative RBAC 4.0</span>
            </div>
            <p className="text-[11px] text-content-muted">
              Server validates required capability ({portal.requiredCapability}) before ticket minting.
            </p>
          </div>
        </div>
      </Card>

      {/* Feature Capabilities Grid */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold text-content-secondary uppercase tracking-wider">
          Portal Capabilities ({portal.label})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {features.map((feature, idx) => (
            <div
              key={idx}
              className="p-3.5 rounded-xl bg-surface border border-border-base flex items-start gap-3"
            >
              <div className="w-5 h-5 rounded-md bg-surface-elevated text-brand flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs text-content-primary leading-snug">{feature}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
