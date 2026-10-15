import React from "react";
import { ShieldCheck, CheckCircle2 } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Card } from "./Card";

export interface PlaceholderViewProps {
  title: string;
  targetPhase: string;
  requiredCapability: string;
  description: string;
  features: string[];
  isAllowed?: boolean;
  onNavigateHome?: () => void;
}

export const PlaceholderView: React.FC<PlaceholderViewProps> = ({
  title,
  targetPhase,
  requiredCapability,
  description,
  features,
  isAllowed = false,
  onNavigateHome,
}) => {
  return (
    <div className="space-y-6 max-w-4xl mx-auto py-4">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-br from-surface to-surface-elevated border border-border-base relative overflow-hidden shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2">
              <Badge variant="brand" dot>
                {targetPhase} ROADMAP
              </Badge>
              <Badge variant={isAllowed ? "success" : "neutral"}>
                {isAllowed ? "CAPABILITY GRANTED" : "CAPABILITY REQUIRED"}
              </Badge>
            </div>
            <h1 className="text-xl font-bold text-content-primary tracking-tight">{title}</h1>
            <p className="text-xs text-content-secondary leading-relaxed">{description}</p>
          </div>

          <div className="shrink-0">
            {onNavigateHome && (
              <Button variant="secondary" size="sm" onClick={onNavigateHome}>
                Back to Dashboard
              </Button>
            )}
          </div>
        </div>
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

      {/* Planned Feature Scope Grid */}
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
    </div>
  );
};
