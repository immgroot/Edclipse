import React from "react";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Button } from "./Button";
import { Badge } from "./Badge";

export interface PermissionDeniedStateProps {
  requiredCapability: string;
  moduleName?: string;
  onBack?: () => void;
  className?: string;
}

export const PermissionDeniedState: React.FC<PermissionDeniedStateProps> = ({
  requiredCapability,
  moduleName = "Protected Administrative Module",
  onBack,
  className = "",
}) => {
  return (
    <div
      className={`p-8 rounded-2xl bg-surface border border-rose-500/30 text-center flex flex-col items-center justify-center max-w-lg mx-auto shadow-sm ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mb-3.5 shadow-xs">
        <ShieldAlert className="w-6 h-6" />
      </div>

      <h3 className="text-base font-bold text-content-primary mb-1">
        Insufficient Capability Authority
      </h3>

      <p className="text-xs text-content-secondary leading-relaxed mb-4 max-w-md">
        Access to <strong className="text-content-primary">{moduleName}</strong> is locked by the Edclipse 7.0 RBAC 4.0 security engine. Your account role or current branch ceiling lacks this operational capability.
      </p>

      <div className="p-3 rounded-xl bg-surface-elevated border border-border-base text-left w-full mb-5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-content-secondary">Required Canonical Capability:</span>
          <Badge variant="danger" dot>
            ENFORCED
          </Badge>
        </div>
        <p className="font-mono text-xs text-rose-500 dark:text-rose-400 bg-surface-subtle p-2 rounded-lg break-all">
          {requiredCapability}
        </p>
      </div>

      {onBack && (
        <Button variant="secondary" size="sm" onClick={onBack} leftIcon={<ArrowLeft className="w-3.5 h-3.5" />}>
          Return to Overview
        </Button>
      )}
    </div>
  );
};
