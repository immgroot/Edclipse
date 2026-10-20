import React from "react";

export type DesktopCardVariant = "default" | "elevated" | "subtle" | "interactive";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: DesktopCardVariant;
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = "default",
  noPadding = false,
  className = "",
  ...props
}) => {
  const variantStyles: Record<DesktopCardVariant, string> = {
    default: "bg-surface border border-border-base shadow-xs",
    elevated: "bg-surface-elevated border border-border-base shadow-sm",
    subtle: "bg-surface-subtle/50 border border-border-subtle",
    interactive:
      "bg-surface border border-border-base shadow-xs hover:border-brand/50 hover:shadow-md transition-all duration-200 cursor-pointer",
  };

  return (
    <div
      className={`rounded-2xl transition-colors duration-150 ${variantStyles[variant]} ${
        noPadding ? "" : "p-5"
      } ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
};

export interface CardHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export const CardHeader: React.FC<CardHeaderProps> = ({
  title,
  subtitle,
  action,
  icon,
  children,
  className = "",
  ...props
}) => {
  if (children) {
    return (
      <div
        className={`flex items-start justify-between gap-4 pb-4 border-b border-border-subtle ${className}`.trim()}
        {...props}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={`flex items-start justify-between gap-4 pb-4 border-b border-border-subtle ${className}`.trim()}
      {...props}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && <div className="text-brand shrink-0 inline-flex items-center">{icon}</div>}
        <div className="min-w-0">
          {title && <h3 className="text-sm font-bold text-content-primary truncate">{title}</h3>}
          {subtitle && <p className="text-xs text-content-secondary mt-0.5 truncate">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  children,
  className = "",
  ...props
}) => (
  <h3 className={`text-sm font-bold text-content-primary ${className}`.trim()} {...props}>
    {children}
  </h3>
);

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({
  children,
  className = "",
  ...props
}) => (
  <p className={`text-xs text-content-secondary mt-1 leading-relaxed ${className}`.trim()} {...props}>
    {children}
  </p>
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = "",
  ...props
}) => (
  <div className={`pt-4 ${className}`.trim()} {...props}>
    {children}
  </div>
);

export const CardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = "",
  ...props
}) => (
  <div
    className={`flex items-center justify-between gap-3 pt-4 mt-4 border-t border-border-subtle ${className}`.trim()}
    {...props}
  >
    {children}
  </div>
);
