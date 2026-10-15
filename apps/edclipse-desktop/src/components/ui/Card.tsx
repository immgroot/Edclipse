import React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "elevated" | "subtle";
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = "default",
  noPadding = false,
  className = "",
  ...props
}) => {
  const variantStyles = {
    default: "bg-surface border border-border-base shadow-sm",
    elevated: "bg-surface-elevated border border-border-base shadow-md",
    subtle: "bg-surface-subtle/50 border border-border-subtle",
  };

  return (
    <div
      className={`rounded-2xl transition-colors duration-150 ${variantStyles[variant]} ${
        noPadding ? "" : "p-5"
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export const CardHeader: React.FC<{
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, action, icon, className = "" }) => (
  <div className={`flex items-start justify-between gap-4 pb-4 border-b border-border-subtle ${className}`}>
    <div className="flex items-center gap-2.5 min-w-0">
      {icon && <div className="text-brand shrink-0">{icon}</div>}
      <div className="min-w-0">
        <h3 className="text-sm font-bold text-content-primary truncate">{title}</h3>
        {subtitle && <p className="text-xs text-content-secondary mt-0.5 truncate">{subtitle}</p>}
      </div>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);
