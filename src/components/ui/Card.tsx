import React from "react";

export type CardVariant = "default" | "interactive" | "elevated";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  noPadding?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = "default",
  noPadding = false,
  className = "",
  ...props
}) => {
  const variantStyles: Record<CardVariant, string> = {
    default:
      "bg-white dark:bg-[#181824] border border-stone-200/90 dark:border-[#2d2b42] shadow-xs",
    interactive:
      "bg-white dark:bg-[#181824] border border-stone-200/90 dark:border-[#2d2b42] shadow-xs " +
      "hover:border-violet-500/50 dark:hover:border-violet-500/40 hover:shadow-md " +
      "transition-all duration-200 cursor-pointer",
    elevated:
      "bg-stone-50/80 dark:bg-[#1d1d2c] border border-stone-200 dark:border-[#35334f] shadow-sm",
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
        className={`flex items-start justify-between gap-4 pb-4 border-b border-stone-100 dark:border-white/5 ${className}`.trim()}
        {...props}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={`flex items-start justify-between gap-4 pb-4 border-b border-stone-100 dark:border-white/5 ${className}`.trim()}
      {...props}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icon && (
          <div className="text-violet-600 dark:text-violet-400 shrink-0 inline-flex items-center">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          {title && (
            <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 truncate">
              {title}
            </h3>
          )}
          {subtitle && (
            <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5 truncate">
              {subtitle}
            </p>
          )}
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
  <h3
    className={`text-sm sm:text-base font-bold text-stone-900 dark:text-zinc-100 ${className}`.trim()}
    {...props}
  >
    {children}
  </h3>
);

export const CardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({
  children,
  className = "",
  ...props
}) => (
  <p
    className={`text-xs sm:text-sm text-stone-500 dark:text-zinc-400 mt-1 leading-relaxed ${className}`.trim()}
    {...props}
  >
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
    className={`flex items-center justify-between gap-3 pt-4 mt-4 border-t border-stone-100 dark:border-white/5 ${className}`.trim()}
    {...props}
  >
    {children}
  </div>
);
