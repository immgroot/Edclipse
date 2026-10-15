import React from "react";

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = "",
}) => {
  return (
    <div className={`p-8 rounded-2xl bg-surface border border-dashed border-border-base text-center flex flex-col items-center justify-center max-w-md mx-auto ${className}`}>
      <div className="w-12 h-12 rounded-2xl bg-surface-elevated text-brand flex items-center justify-center mb-3.5 shadow-xs">
        {icon}
      </div>
      <h3 className="text-sm font-bold text-content-primary mb-1">{title}</h3>
      <p className="text-xs text-content-secondary leading-relaxed mb-4 max-w-sm">
        {description}
      </p>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
};
