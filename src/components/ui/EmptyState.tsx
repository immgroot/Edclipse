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
    <div
      className={`p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#181824] border border-dashed border-stone-200 dark:border-[#2d2b42] text-center flex flex-col items-center justify-center max-w-md mx-auto ${className}`.trim()}
    >
      <div className="w-12 h-12 rounded-2xl bg-stone-100 dark:bg-zinc-800 text-violet-600 dark:text-violet-400 flex items-center justify-center mb-4 shadow-xs">
        {icon}
      </div>
      <h3 className="text-sm sm:text-base font-bold text-stone-900 dark:text-zinc-100 mb-1.5">
        {title}
      </h3>
      <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400 leading-relaxed mb-5 max-w-sm">
        {description}
      </p>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
};
