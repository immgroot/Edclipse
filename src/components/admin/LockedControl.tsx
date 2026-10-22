"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Lock, AlertTriangle, Shield, ArrowLeft } from "lucide-react";
import { useAdminPermissions } from "./AdminPermissionsContext";
import { PresentationPolicy } from "@/lib/permissions/capability-registry-4-0";

/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — LOCKEDCONTROL UI INFRASTRUCTURE
 * ============================================================================
 *
 * Core architectural principle:
 * DENIED ≠ DISAPPEARED
 * DENIED = VISIBLE BUT LOCKED
 *
 * HIDDEN is exceptional and used exclusively when capability metadata
 * designates presentationPolicy as "HIDDEN" (e.g. OWNER_ONLY / platform invariants).
 */

export interface LockedControlProps {
  capability?: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
  presentation?: PresentationPolicy;
  lockExplanation?: string;
  className?: string;
  showTooltip?: boolean;
}

/**
 * High-level wrapper for any UI element controlled by a 4.0 capability.
 * - AVAILABLE: renders children normally.
 * - LOCKED: renders children in a visible-but-locked disabled shell with tooltip & lock icon.
 * - HIDDEN: renders null (omitted entirely).
 */
export function LockedControl({
  capability,
  fallback,
  children,
  presentation: overridePresentation,
  lockExplanation,
  className = "",
  showTooltip = true,
}: LockedControlProps) {
  const { hasCapability, getPresentation, explain } = useAdminPermissions();

  let isAllowed = true;
  let presentation: PresentationPolicy = "AVAILABLE";

  if (capability) {
    isAllowed = hasCapability(capability);
    presentation = overridePresentation || getPresentation(capability);
  }

  // 1. HIDDEN Policy: Omitted completely
  if (presentation === "HIDDEN" && !isAllowed) {
    return null;
  }

  // 2. AVAILABLE: Normal execution
  if (isAllowed) {
    return <>{children}</>;
  }

  // 3. Custom fallback provided
  if (fallback) {
    return <>{fallback}</>;
  }

  // 4. LOCKED State: Visible, dimmed, disabled, with lock badge & tooltip
  const trace = capability ? explain(capability) : undefined;
  const tooltipText =
    lockExplanation ||
    trace?.explanation ||
    "You do not have permission to use this feature.";

  return (
    <div
      className={`relative inline-flex items-center group cursor-not-allowed select-none opacity-60 ${className}`}
      aria-disabled="true"
      tabIndex={0}
      role="region"
      aria-label={`${trace?.capabilityName || "Control"} — locked`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div className="pointer-events-none flex items-center gap-1.5 w-full">
        {children}
        <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0 inline-block ml-1" />
      </div>

      {showTooltip && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex group-focus-within:flex z-50 px-2.5 py-1.5 bg-zinc-950 text-zinc-200 text-[11px] font-medium rounded-lg border border-zinc-800 shadow-xl whitespace-nowrap pointer-events-none items-center gap-1.5 max-w-xs text-center">
          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
          <span>{tooltipText}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Accessible Action Button enforcing 4.0 Capability Boundaries.
 * Prevents execution and form submission when locked.
 */
export interface LockedButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  capability?: string;
  lockExplanation?: string;
  icon?: React.ElementType;
}

export function LockedButton({
  capability,
  lockExplanation,
  icon: Icon,
  children,
  onClick,
  disabled,
  className = "",
  type = "button",
  ...rest
}: LockedButtonProps) {
  const { hasCapability, getPresentation, explain, previewState } = useAdminPermissions();

  const isAllowed = capability ? hasCapability(capability) : !disabled;
  const presentation = capability ? getPresentation(capability) : "AVAILABLE";

  if (presentation === "HIDDEN" && !isAllowed) {
    return null;
  }

  const trace = capability ? explain(capability) : undefined;
  const tooltipText =
    lockExplanation ||
    trace?.explanation ||
    "You do not have permission to perform this action.";

  if (!isAllowed) {
    return (
      <div className="relative inline-flex group cursor-not-allowed">
        <button
          type="button"
          disabled
          aria-disabled="true"
          aria-label={`${trace?.capabilityName || "Action"} — locked`}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold opacity-60 bg-zinc-900 text-zinc-500 border border-zinc-800 cursor-not-allowed select-none ${className}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          {...rest}
        >
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0 text-zinc-500" />}
          <span>{children}</span>
          <Lock className="w-3 h-3 text-zinc-400 shrink-0 ml-1" />
        </button>

        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex group-focus-within:flex z-50 px-2.5 py-1.5 bg-zinc-950 text-zinc-200 text-[11px] font-medium rounded-lg border border-zinc-800 shadow-xl whitespace-nowrap pointer-events-none items-center gap-1.5 max-w-xs text-center">
          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
          <span>{tooltipText}</span>
        </div>
      </div>
    );
  }

  const handleSimulatedClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (previewState.isPreview) {
      e.preventDefault();
      e.stopPropagation();
      alert("Console Simulation Active: Mutation actions are disabled in preview mode.");
      return;
    }
    if (onClick) onClick(e);
  };

  return (
    <button
      type={type}
      onClick={handleSimulatedClick}
      disabled={disabled}
      className={className}
      {...rest}
    >
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      {children}
    </button>
  );
}

/**
 * Tab Navigation Item with Capability-Aware Locking.
 * Renders tab with lock icon and disables click when denied.
 */
export interface LockedTabProps {
  value: string;
  label: string;
  icon?: React.ElementType;
  capability?: string;
  active: boolean;
  onSelect: (value: string) => void;
  className?: string;
  activeClassName?: string;
  inactiveClassName?: string;
  lockExplanation?: string;
}

export function LockedTab({
  value,
  label,
  icon: Icon,
  capability,
  active,
  onSelect,
  className = "",
  activeClassName = "bg-amber-500 text-zinc-950 shadow-xs",
  inactiveClassName = "bg-white hover:bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-800",
  lockExplanation,
}: LockedTabProps) {
  const { hasCapability, getPresentation, explain } = useAdminPermissions();

  const isAllowed = capability ? hasCapability(capability) : true;
  const presentation = capability ? getPresentation(capability) : "AVAILABLE";

  if (presentation === "HIDDEN" && !isAllowed) {
    return null;
  }

  const trace = capability ? explain(capability) : undefined;
  const tooltipText =
    lockExplanation ||
    trace?.explanation ||
    `You do not have permission to access the ${label} tab.`;

  if (!isAllowed) {
    return (
      <div className="relative inline-flex group cursor-not-allowed">
        <button
          type="button"
          disabled
          aria-disabled="true"
          aria-label={`${label} tab — locked`}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap opacity-60 bg-zinc-900/60 text-zinc-500 border border-zinc-800/60 cursor-not-allowed select-none ${className}`}
        >
          {Icon && <Icon className="w-3.5 h-3.5 shrink-0 text-zinc-600" />}
          <span>{label}</span>
          <Lock className="w-3 h-3 text-zinc-500 shrink-0 ml-1" />
        </button>

        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:flex group-focus-within:flex z-50 px-2.5 py-1.5 bg-zinc-950 text-zinc-200 text-[11px] font-medium rounded-lg border border-zinc-800 shadow-xl whitespace-nowrap pointer-events-none items-center gap-1.5 max-w-xs text-center">
          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
          <span>{tooltipText}</span>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${className} ${
        active ? activeClassName : inactiveClassName
      }`}
    >
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span>{label}</span>
    </button>
  );
}

/**
 * Dropdown Menu Item with Capability-Aware Locking.
 */
export interface LockedMenuItemProps {
  label: string;
  icon?: React.ElementType;
  capability?: string;
  onSelect: () => void;
  className?: string;
  lockExplanation?: string;
  danger?: boolean;
}

export function LockedMenuItem({
  label,
  icon: Icon,
  capability,
  onSelect,
  className = "",
  lockExplanation,
  danger = false,
}: LockedMenuItemProps) {
  const { hasCapability, getPresentation, explain } = useAdminPermissions();

  const isAllowed = capability ? hasCapability(capability) : true;
  const presentation = capability ? getPresentation(capability) : "AVAILABLE";

  if (presentation === "HIDDEN" && !isAllowed) {
    return null;
  }

  const trace = capability ? explain(capability) : undefined;
  const tooltipText =
    lockExplanation ||
    trace?.explanation ||
    `You do not have permission to ${label.toLowerCase()}.`;

  if (!isAllowed) {
    return (
      <div className="relative group w-full cursor-not-allowed">
        <div
          aria-disabled="true"
          className={`flex items-center justify-between w-full px-3 py-2 text-xs font-medium text-zinc-500 opacity-60 select-none ${className}`}
        >
          <div className="flex items-center gap-2 truncate">
            {Icon && <Icon className="w-3.5 h-3.5 shrink-0 text-zinc-600" />}
            <span className="truncate">{label}</span>
          </div>
          <Lock className="w-3 h-3 text-zinc-500 shrink-0 ml-1.5" />
        </div>

        <div className="absolute left-full top-1/2 -translate-y-1/2 ml-2 hidden group-hover:flex z-50 px-2.5 py-1.5 bg-zinc-950 text-zinc-200 text-[11px] font-medium rounded-lg border border-zinc-800 shadow-xl whitespace-nowrap pointer-events-none items-center gap-1.5">
          <Lock className="w-3 h-3 text-amber-400 shrink-0" />
          <span>{tooltipText}</span>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex items-center gap-2 w-full px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer text-left ${
        danger
          ? "text-red-400 hover:bg-red-500/10"
          : "text-zinc-300 hover:bg-zinc-800/80 hover:text-white"
      } ${className}`}
    >
      {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
      <span>{label}</span>
    </button>
  );
}

/**
 * Sensitive Data Field Indicator.
 * Masks sensitive values (financials, technical metadata, PII) when DATA capability is locked.
 */
export function LockedDataBadge({
  capability,
  value,
  maskedPlaceholder = "🔒 Restricted",
  className = "",
}: {
  capability: string;
  value: React.ReactNode;
  maskedPlaceholder?: string;
  className?: string;
}) {
  const { hasCapability, explain } = useAdminPermissions();
  const isAllowed = hasCapability(capability);

  if (isAllowed) {
    return <>{value}</>;
  }

  const trace = explain(capability);

  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-mono text-zinc-500 bg-zinc-900 border border-zinc-800 select-none ${className}`}
      title={trace?.explanation || "Data access restricted by permission policy."}
    >
      <Lock className="w-2.5 h-2.5 text-zinc-500 shrink-0" />
      <span>{maskedPlaceholder}</span>
    </span>
  );
}

/**
 * Direct-URL Locked Page Shell.
 * Renders an intentional, accessible locked state when a staff member navigates
 * directly to a route for which they lack entry/view capabilities.
 * Does NOT fetch or leak protected data underneath.
 */
export function LockedPageShell({
  title,
  section = "Admin Console",
  requiredCapability,
  description = "You do not have permission to view this page.",
}: {
  title: string;
  section?: string;
  requiredCapability?: string;
  description?: string;
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh] p-6 text-center select-none">
      <div className="w-16 h-16 rounded-2xl dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 flex items-center justify-center text-amber-400 mb-5 shadow-xl shadow-black/20">
        <Lock className="w-8 h-8" />
      </div>

      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 text-[11px] font-mono text-stone-600 dark:text-stone-400 mb-3">
        <span>{section}</span>
        <span>/</span>
        <span className="text-stone-900 dark:text-zinc-200 font-semibold">{title}</span>
      </div>

      <h1 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 mb-2">
        {title} is Locked
      </h1>

      <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mb-6 leading-relaxed">
        {description}
      </p>

      {requiredCapability && (
        <div className="mb-6 px-3.5 py-2 rounded-xl dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 text-xs text-stone-500 font-mono flex items-center gap-2 max-w-md">
          <Shield className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <span className="truncate">Required: {requiredCapability}</span>
        </div>
      )}

      <Link
        href="/admin"
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-lg shadow-violet-900/30 transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Return to Dashboard</span>
      </Link>
    </div>
  );
}

/**
 * Persistent Simulation Mode Banner.
 * Visible across the Admin Console when Console Preview is active.
 * Proves Simulation ≠ Impersonation (No action execution under target identity).
 */
export function SimulationBanner({
  targetRole,
  targetStaffName,
  onExit,
}: {
  targetRole?: string | null;
  targetStaffName?: string | null;
  onExit: () => void;
}) {
  return (
    <div className="shrink-0 w-full px-4 py-1.5 bg-gradient-to-r from-amber-950 via-amber-900 to-amber-950 border-b border-amber-600/50 text-amber-200 text-xs shadow-md flex items-center justify-between z-50">
      <div className="flex items-center gap-2.5 truncate font-medium">
        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/30 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300 shrink-0">
          SIMULATION MODE
        </span>
        <span className="truncate text-zinc-200">
          Viewing console access as:{" "}
          <strong className="text-amber-300 font-semibold">
            {targetStaffName ? `${targetStaffName} (${targetRole || "Custom"})` : targetRole || "Preset Role"}
          </strong>
        </span>
        <span className="hidden md:inline text-zinc-400 text-[11px] shrink-0">
          — Server mutations are blocked while previewing.
        </span>
      </div>

      <button
        type="button"
        onClick={onExit}
        className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-zinc-950 text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer shrink-0 ml-3"
      >
        Exit Preview
      </button>
    </div>
  );
}

/**
 * Capability-Guarded Locked Card representation for Operational Queue / Dashboard Cards.
 * Implements: DENIED ≠ DISAPPEARED; DENIED = VISIBLE BUT LOCKED.
 * If presentationPolicy is HIDDEN and capability is denied, returns null.
 * If capability is allowed, caller renders the active card (this component renders null).
 */
export function LockedCard({
  capability,
  title,
  icon: Icon,
  description,
  className = "",
}: {
  capability: string;
  title: string;
  icon?: React.ElementType;
  description?: string;
  className?: string;
}) {
  const { hasCapability, getPresentation, explain } = useAdminPermissions();
  const isAllowed = hasCapability(capability);
  const presentation = getPresentation(capability);

  if (isAllowed) return null;
  if (presentation === "HIDDEN") return null;

  const trace = explain(capability);
  const tooltip = trace?.explanation || `You do not have permission to view ${title}.`;

  return (
    <div
      className={`p-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/30 opacity-60 flex flex-col justify-between select-none ${className}`}
      title={tooltip}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-zinc-800/80 text-zinc-500">
            {Icon ? <Icon className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
          </div>
          <span className="text-xs font-semibold text-zinc-400">{title}</span>
        </div>
        <Lock className="w-3.5 h-3.5 text-zinc-500" />
      </div>

      <div className="mt-4 flex items-baseline justify-between">
        <div className="text-sm font-semibold font-mono text-zinc-500">
          Access Restricted
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-800/60 text-zinc-500 border border-zinc-700/50">
          Locked
        </span>
      </div>
    </div>
  );
}

/**
 * Capability-Guarded Locked Section container for Dashboard panels and feeds.
 */
export function LockedSection({
  capability,
  title,
  icon: Icon,
  description,
  className = "",
}: {
  capability: string;
  title: string;
  icon?: React.ElementType;
  description?: string;
  className?: string;
}) {
  const { hasCapability, getPresentation, explain } = useAdminPermissions();
  const isAllowed = hasCapability(capability);
  const presentation = getPresentation(capability);

  if (isAllowed) return null;
  if (presentation === "HIDDEN") return null;

  const trace = explain(capability);

  return (
    <div className={`p-6 rounded-2xl bg-zinc-900/30 border border-zinc-800/80 space-y-3 opacity-60 select-none ${className}`}>
      <div className="flex items-center justify-between border-b border-zinc-800/60 pb-3">
        <div className="flex items-center gap-2">
          {Icon && <Icon className="w-4 h-4 text-zinc-500" />}
          <h2 className="text-sm font-bold text-zinc-400">{title}</h2>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-800/60 text-zinc-500 border border-zinc-700/50 flex items-center gap-1">
          <Lock className="w-3 h-3 text-zinc-500" />
          <span>Locked</span>
        </span>
      </div>
      <p className="text-xs text-zinc-500 font-mono">
        {description || trace?.explanation || "This section is restricted by access governance."}
      </p>
    </div>
  );
}
