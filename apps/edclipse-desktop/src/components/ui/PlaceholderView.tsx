import React, { useState } from "react";
import { ShieldCheck, CheckCircle2, ExternalLink, Users, AlertCircle, ArrowLeft } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card } from "./Card";
import { DesktopSession } from "../../types";
import { launchAdminPortal } from "../../services/desktopAdminSso";

export interface PlaceholderViewProps {
  title: string;
  targetPhase: string;
  requiredCapability: string;
  description: string;
  features: string[];
  isAllowed?: boolean;
  onNavigateHome?: () => void;
  session?: DesktopSession | null;
}

export const PlaceholderView: React.FC<PlaceholderViewProps> = ({
  title,
  targetPhase,
  requiredCapability,
  description,
  features = [],
  isAllowed = false,
  onNavigateHome,
  session,
}) => {
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const handleLaunchWebAdmin = async () => {
    if (!session) return;
    setIsLaunching(true);
    setLaunchError(null);
    const result = await launchAdminPortal("/admin/users", session);
    setIsLaunching(false);
    if (!result.success) {
      setLaunchError(result.error || "Failed to launch Web Admin Student Directory");
    }
  };

  const isStudentProposal = title.toLowerCase().includes("student");
  const isExpired = Boolean(session?.expiresAt && Date.now() > session.expiresAt);
  const canAccessPortal = Boolean(
    session?.user?.role === "SUPER_ADMIN" ||
    session?.user?.role === "FOUNDER" ||
    session?.user?.isSuperAdmin ||
    session?.capabilities?.[requiredCapability] ||
    session?.capabilities?.["users.directory.view"] ||
    session?.capabilities?.["platform.users.view"]
  );

  return (
    <div className="space-y-6 max-w-5xl mx-auto py-4 pb-12">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-br from-surface via-surface-elevated to-purple-950/20 border border-purple-500/30 relative overflow-hidden shadow-lg shadow-purple-950/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2">
              <Badge variant="brand" dot>
                {isStudentProposal ? "STAGE 1 DESIGN PROPOSAL" : `${targetPhase} ROADMAP`}
              </Badge>
              <Badge variant={isAllowed ? "success" : "neutral"}>
                {isAllowed ? "CAPABILITY GRANTED" : "CAPABILITY REQUIRED"}
              </Badge>
            </div>
            <h1 className="text-xl font-bold text-content-primary tracking-tight flex items-center gap-2">
              {isStudentProposal && <Users className="w-5 h-5 text-purple-400" />}
              <span>{title}</span>
            </h1>
            <p className="text-xs text-content-secondary leading-relaxed">{description}</p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {isStudentProposal && session?.accessToken && !isExpired && canAccessPortal && (
              <Button
                variant="primary"
                size="sm"
                onClick={handleLaunchWebAdmin}
                isLoading={isLaunching}
                leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
              >
                Open in Web Admin
              </Button>
            )}
            {onNavigateHome && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onNavigateHome}
                leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}
              >
                Back to Dashboard
              </Button>
            )}
          </div>
        </div>

        {launchError && (
          <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{launchError}</span>
          </div>
        )}
      </div>

      {/* Security & Capability Requirement Card */}
      <Card variant="subtle" className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-content-primary flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-brand" />
            <span>Server RBAC 4.0 Gate Requirement</span>
          </span>
          <span className="text-[11px] font-mono text-content-muted">Production Invariant</span>
        </div>
        <p className="text-xs text-content-secondary leading-relaxed">
          When this module is delivered in {targetPhase}, the desktop application will bridge directly to the Edclipse API using your authenticated staff session. The server will strictly enforce:
        </p>
        <div className="p-3 rounded-xl bg-surface border border-border-base font-mono text-xs text-brand break-all">
          {requiredCapability}
        </div>
      </Card>

      {/* Special Restriction Notice for Students Proposal */}
      {isStudentProposal && (
        <div className="p-4 rounded-xl bg-surface border border-purple-500/20 text-xs space-y-2">
          <div className="flex items-center gap-2 font-semibold text-purple-300">
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            <span>Founder Governance & Zero Backend Invention Rule</span>
          </div>
          <p className="text-[11px] text-content-secondary leading-relaxed">
            In strict compliance with Edclipse Master Rule 18, zero unauthorized desktop student-directory endpoints were invented. The Stage 1 prototype establishes the authoritative visual design (residency badges PK/IN/GLOBAL, 30-day allowance quotas, and wallet inspector). For production student administration and status overrides, use the authenticated Web Admin console via the SSO bridge button above.
          </p>
        </div>
      )}

      {/* Planned Feature Scope Grid */}
      {features.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-content-secondary uppercase tracking-wider">
            Planned Milestone Capabilities ({targetPhase})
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
      )}
    </div>
  );
};
