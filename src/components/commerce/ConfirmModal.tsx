"use client";

import React, { useState, useEffect } from "react";
import { AlertCircle, CheckCircle2, ShieldAlert, Loader2, X } from "lucide-react";

export interface ConfirmModalDetailItem {
  label: string;
  value: React.ReactNode;
  highlight?: boolean;
}

export interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  description?: string;
  badge?: {
    text: string;
    variant?: "emerald" | "amber" | "violet" | "sky" | "rose";
  };
  details?: ConfirmModalDetailItem[];
  disclaimer?: string;
  requireConsent?: boolean;
  consentLabel?: string;
  confirmText?: string;
  cancelText?: string;
  isDanger?: boolean;
  isLoading?: boolean;
  children?: React.ReactNode;
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  badge,
  details = [],
  disclaimer,
  requireConsent = false,
  consentLabel = "I understand and confirm this transaction.",
  confirmText = "Confirm",
  cancelText = "Cancel",
  isDanger = false,
  isLoading = false,
  children,
}: ConfirmModalProps) {
  const [consentChecked, setConsentChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConsentChecked(false);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (requireConsent && !consentChecked) return;
    if (isSubmitting || isLoading) return;

    setIsSubmitting(true);
    try {
      await onConfirm();
    } finally {
      setIsSubmitting(false);
    }
  };

  const getBadgeColors = (variant?: string) => {
    switch (variant) {
      case "emerald":
        return "bg-emerald-950/60 text-emerald-400 border-emerald-800/40";
      case "amber":
        return "bg-amber-950/60 text-amber-400 border-amber-800/40";
      case "sky":
        return "bg-sky-950/60 text-sky-400 border-sky-800/40";
      case "rose":
        return "bg-rose-950/60 text-rose-400 border-rose-800/40";
      case "violet":
      default:
        return "bg-violet-950/60 text-violet-400 border-violet-800/40";
    }
  };

  const busy = isLoading || isSubmitting;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col space-y-4 p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            {badge && (
              <span
                className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border ${getBadgeColors(
                  badge.variant
                )} mb-1.5`}
              >
                {badge.text}
              </span>
            )}
            <h3 className="text-lg font-bold text-zinc-100">{title}</h3>
            {description && (
              <p className="text-xs text-zinc-400 leading-relaxed">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-zinc-500 hover:text-zinc-300 transition-colors p-1 rounded-lg hover:bg-zinc-900 cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Structured Details Breakdown */}
        {details.length > 0 && (
          <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-xl p-3.5 divide-y divide-zinc-800/60 text-xs">
            {details.map((item, idx) => (
              <div
                key={idx}
                className={`flex items-center justify-between py-2 first:pt-0 last:pb-0 ${
                  item.highlight ? "font-semibold text-zinc-100" : "text-zinc-300"
                }`}
              >
                <span className="text-zinc-400 font-mono text-[11px]">{item.label}</span>
                <span className="font-mono text-[12px]">{item.value}</span>
              </div>
            ))}
          </div>
        )}

        {/* Custom Body / Children */}
        {children}

        {/* Disclaimer / Notice */}
        {disclaimer && (
          <div className="flex items-start gap-2 p-3 bg-zinc-900/40 border border-zinc-800/50 rounded-lg text-[11px] text-zinc-400 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{disclaimer}</span>
          </div>
        )}

        {/* Explicit Consent Checkbox (if requested) */}
        {requireConsent && (
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              disabled={busy}
              className="rounded border-zinc-700 bg-zinc-900 text-violet-600 focus:ring-violet-500 w-4 h-4"
            />
            <span className="text-[11px] text-zinc-400">{consentLabel}</span>
          </label>
        )}

        {/* Action Buttons with Idempotency Protection */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800/80">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 text-xs font-semibold text-zinc-400 hover:text-zinc-200 bg-zinc-900 hover:bg-zinc-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy || (requireConsent && !consentChecked)}
            className={`px-5 py-2 text-xs font-bold text-white rounded-xl shadow-lg transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isDanger
                ? "bg-rose-600 hover:bg-rose-500 shadow-rose-950/40"
                : "bg-violet-600 hover:bg-violet-500 shadow-violet-950/40"
            }`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{confirmText}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
