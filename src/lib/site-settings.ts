import { prisma } from "@/lib/db";

export interface PublicSiteSettings {
  siteName: string;
  siteDescription: string;
  tagline: string;
  defaultPlaybackSpeed: number;
  autoplayNext: boolean;
  videoWatermarkEnabled: boolean;
  discordSupportUrl: string | null;
  discordInviteUrl: string | null;
  discordButtonLabel: string;
  discordEnabled: boolean;
  supportEnabled: boolean;
  supportDisplayName: string;
  supportEmail: string | null;
  supportOfflineMessage: string | null;
  footerEnabled: boolean;
  copyrightText: string | null;
  contactEmail: string | null;
  contactMessage: string | null;
  paymentInstructions: string | null;
  paymentTicketInstructions: string | null;
  trialEnabled?: boolean;
  trialDurationValue?: number;
  trialDurationUnit?: "HOURS" | "DAYS";
  trialDurationDays?: number;
  trialAllowance?: number;
  features?: Record<string, boolean>;
}

export const DEFAULT_SITE_SETTINGS: PublicSiteSettings = {
  siteName: "EDCLIPSE",
  siteDescription: "Premium learning. Within reach.",
  tagline: "Premium learning. Within reach.",
  defaultPlaybackSpeed: 1.0,
  autoplayNext: true,
  videoWatermarkEnabled: true,
  discordSupportUrl: "https://discord.gg/edclipse",
  discordInviteUrl: "https://discord.gg/edclipse",
  discordButtonLabel: "Join Discord",
  discordEnabled: true,
  supportEnabled: true,
  supportDisplayName: "Edclipse Support",
  supportEmail: "support@edclipse.com",
  supportOfflineMessage: "Our support team will reply when available.",
  footerEnabled: true,
  copyrightText: "© 2026 Edclipse. All rights reserved.",
  contactEmail: "support@edclipse.com",
  contactMessage: "Reach out to our team for course questions, billing inquiries, or technical support.",
  paymentInstructions: "Complete your external payment and open a Discord support ticket with your Order ID.",
  paymentTicketInstructions: "Open a ticket in #payment-support, provide your Order ID, and attach your payment receipt.",
  trialEnabled: true,
  trialDurationValue: 3,
  trialDurationUnit: "DAYS",
  trialDurationDays: 3,
  trialAllowance: 1,
  features: {},
};

/**
 * Authoritative trial duration formatter for UI, marketing, and notifications.
 * Examples:
 *   1, "HOURS" -> "1 Hour"
 *   24, "HOURS" -> "24 Hours"
 *   1, "DAYS" -> "1 Day"
 *   3, "DAYS" -> "3 Days"
 */
export function formatTrialDuration(
  value?: number,
  unit?: string,
  daysFallback?: number
): string {
  const normalizedUnit = String(unit || "").toUpperCase() === "HOURS" ? "HOURS" : "DAYS";
  const num = Math.max(1, value ?? daysFallback ?? 3);
  if (normalizedUnit === "HOURS") {
    return num === 1 ? "1 Hour" : `${num} Hours`;
  }
  return num === 1 ? "1 Day" : `${num} Days`;
}

/**
 * Generates dynamic trial marketing and CTA terms based on site settings.
 */
export function getTrialTerms(settings?: Partial<PublicSiteSettings> | null) {
  const duration = formatTrialDuration(
    settings?.trialDurationValue,
    settings?.trialDurationUnit,
    settings?.trialDurationDays
  );
  return {
    duration,
    statusTitle: `One-Time Free Trial — ${duration}`,
    activateCta: `Activate ${duration} Free Trial`,
    activeBadge: `${duration} Trial Active`,
    description: `Every learner is entitled to one lifetime ${duration.toLowerCase()} free trial on any course of their choice.`,
  };
}

/**
 * Calculates authoritative trial duration in milliseconds based on value and unit (HOURS or DAYS).
 */
export function calculateTrialDurationMs(value: number = 3, unit: string = "DAYS"): number {
  const normalizedUnit = String(unit || "").toUpperCase() === "HOURS" ? "HOURS" : "DAYS";
  const num = Math.max(1, value || 1);
  return normalizedUnit === "HOURS"
    ? num * 60 * 60 * 1000
    : num * 24 * 60 * 60 * 1000;
}

/**
 * Validates editable settings inputs to prevent injection, broken URLs, or invalid email formats.
 */
export function validateSiteSettings(input: Record<string, any>): {
  isValid: boolean;
  errors: Record<string, string>;
  sanitized: Record<string, any>;
} {
  const errors: Record<string, string> = {};
  const sanitized: Record<string, any> = {};

  if (input.siteName !== undefined) {
    const val = String(input.siteName).trim();
    if (!val || val.length > 50) {
      errors.siteName = "Site name must be between 1 and 50 characters.";
    } else {
      sanitized.siteName = val;
    }
  }

  if (input.tagline !== undefined) {
    const val = String(input.tagline).trim();
    if (val.length > 120) {
      errors.tagline = "Tagline must not exceed 120 characters.";
    } else {
      sanitized.tagline = val;
    }
  }

  if (input.siteDescription !== undefined) {
    const val = String(input.siteDescription).trim();
    if (val.length > 250) {
      errors.siteDescription = "Site description must not exceed 250 characters.";
    } else {
      sanitized.siteDescription = val;
    }
  }

  if (input.discordInviteUrl !== undefined) {
    const val = String(input.discordInviteUrl).trim();
    if (val) {
      if (!val.startsWith("https://")) {
        errors.discordInviteUrl = "Discord invite URL must be a valid HTTPS URL (https://...).";
      } else if (val.length > 250) {
        errors.discordInviteUrl = "Discord URL must not exceed 250 characters.";
      } else {
        sanitized.discordInviteUrl = val;
        sanitized.discordSupportUrl = val; // Sync legacy alias
      }
    } else {
      sanitized.discordInviteUrl = null;
      sanitized.discordSupportUrl = null;
    }
  }

  if (input.discordButtonLabel !== undefined) {
    const val = String(input.discordButtonLabel).trim();
    if (!val || val.length > 40) {
      errors.discordButtonLabel = "Discord button label must be between 1 and 40 characters.";
    } else {
      sanitized.discordButtonLabel = val;
    }
  }

  if (input.supportEmail !== undefined) {
    const val = String(input.supportEmail).trim();
    if (val) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(val)) {
        errors.supportEmail = "Please provide a valid support email address.";
      } else {
        sanitized.supportEmail = val;
      }
    } else {
      sanitized.supportEmail = null;
    }
  }

  if (input.contactEmail !== undefined) {
    const val = String(input.contactEmail).trim();
    if (val) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(val)) {
        errors.contactEmail = "Please provide a valid public contact email address.";
      } else {
        sanitized.contactEmail = val;
      }
    } else {
      sanitized.contactEmail = null;
    }
  }

  if (input.supportDisplayName !== undefined) {
    const val = String(input.supportDisplayName).trim();
    if (!val || val.length > 60) {
      errors.supportDisplayName = "Support display name must be between 1 and 60 characters.";
    } else {
      sanitized.supportDisplayName = val;
    }
  }

  if (input.supportOfflineMessage !== undefined) {
    const val = String(input.supportOfflineMessage).trim();
    if (val.length > 250) {
      errors.supportOfflineMessage = "Support message must not exceed 250 characters.";
    } else {
      sanitized.supportOfflineMessage = val;
    }
  }

  if (input.copyrightText !== undefined) {
    const val = String(input.copyrightText).trim();
    if (val.length > 120) {
      errors.copyrightText = "Copyright text must not exceed 120 characters.";
    } else {
      sanitized.copyrightText = val;
    }
  }

  if (input.contactMessage !== undefined) {
    const val = String(input.contactMessage).trim();
    if (val.length > 500) {
      errors.contactMessage = "Contact message must not exceed 500 characters.";
    } else {
      sanitized.contactMessage = val;
    }
  }

  if (typeof input.supportEnabled === "boolean") sanitized.supportEnabled = input.supportEnabled;
  if (typeof input.discordEnabled === "boolean") sanitized.discordEnabled = input.discordEnabled;
  if (typeof input.footerEnabled === "boolean") sanitized.footerEnabled = input.footerEnabled;
  if (typeof input.autoplayNext === "boolean") sanitized.autoplayNext = input.autoplayNext;
  if (typeof input.videoWatermarkEnabled === "boolean") sanitized.videoWatermarkEnabled = input.videoWatermarkEnabled;
  if (typeof input.defaultPlaybackSpeed === "number") sanitized.defaultPlaybackSpeed = input.defaultPlaybackSpeed;
  if (typeof input.trialEnabled === "boolean") sanitized.trialEnabled = input.trialEnabled;
  if (input.trialDurationUnit !== undefined) {
    const unit = String(input.trialDurationUnit).trim().toUpperCase();
    sanitized.trialDurationUnit = unit === "HOURS" ? "HOURS" : "DAYS";
  }
  if (typeof input.trialDurationValue === "number") {
    sanitized.trialDurationValue = Math.max(1, Math.min(1000, Math.floor(input.trialDurationValue)));
    // Keep trialDurationDays synchronized as an integer representation/mirror
    sanitized.trialDurationDays = (sanitized.trialDurationUnit || "DAYS") === "HOURS"
      ? Math.max(1, Math.ceil(sanitized.trialDurationValue / 24))
      : sanitized.trialDurationValue;
  } else if (typeof input.trialDurationDays === "number") {
    const days = Math.max(1, Math.min(365, Math.floor(input.trialDurationDays)));
    sanitized.trialDurationDays = days;
    if (sanitized.trialDurationValue === undefined) sanitized.trialDurationValue = days;
    if (sanitized.trialDurationUnit === undefined) sanitized.trialDurationUnit = "DAYS";
  }
  if (typeof input.trialAllowance === "number") sanitized.trialAllowance = Math.max(1, Math.min(10, Math.floor(input.trialAllowance)));

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    sanitized,
  };
}

/**
 * Server-side helper to fetch authoritative site settings.
 */
export async function getAuthoritativeSiteSettings(): Promise<PublicSiteSettings> {
  try {
    const settings = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    if (!settings) {
      return DEFAULT_SITE_SETTINGS;
    }

    const discordUrl = settings.discordInviteUrl || settings.discordSupportUrl || DEFAULT_SITE_SETTINGS.discordInviteUrl;

    return {
      siteName: settings.siteName || DEFAULT_SITE_SETTINGS.siteName,
      siteDescription: settings.siteDescription || DEFAULT_SITE_SETTINGS.siteDescription,
      tagline: settings.tagline || DEFAULT_SITE_SETTINGS.tagline,
      defaultPlaybackSpeed: settings.defaultPlaybackSpeed ?? 1.0,
      autoplayNext: settings.autoplayNext ?? true,
      videoWatermarkEnabled: settings.videoWatermarkEnabled ?? true,
      discordSupportUrl: discordUrl,
      discordInviteUrl: discordUrl,
      discordButtonLabel: settings.discordButtonLabel || DEFAULT_SITE_SETTINGS.discordButtonLabel,
      discordEnabled: settings.discordEnabled ?? true,
      supportEnabled: settings.supportEnabled ?? true,
      supportDisplayName: settings.supportDisplayName || DEFAULT_SITE_SETTINGS.supportDisplayName,
      supportEmail: settings.supportEmail || DEFAULT_SITE_SETTINGS.supportEmail,
      supportOfflineMessage: settings.supportOfflineMessage || DEFAULT_SITE_SETTINGS.supportOfflineMessage,
      footerEnabled: settings.footerEnabled ?? true,
      copyrightText: settings.copyrightText || DEFAULT_SITE_SETTINGS.copyrightText,
      contactEmail: settings.contactEmail || settings.supportEmail || DEFAULT_SITE_SETTINGS.contactEmail,
      contactMessage: settings.contactMessage || DEFAULT_SITE_SETTINGS.contactMessage,
      paymentInstructions: settings.paymentInstructions || DEFAULT_SITE_SETTINGS.paymentInstructions,
      paymentTicketInstructions: settings.paymentTicketInstructions || DEFAULT_SITE_SETTINGS.paymentTicketInstructions,
      trialEnabled: settings.trialEnabled ?? true,
      trialDurationValue: (settings as any).trialDurationValue ?? settings.trialDurationDays ?? 3,
      trialDurationUnit: (((settings as any).trialDurationUnit || "DAYS").toUpperCase() === "HOURS" ? "HOURS" : "DAYS") as "HOURS" | "DAYS",
      trialDurationDays: settings.trialDurationDays ?? 3,
      trialAllowance: (settings as any).trialAllowance ?? 1,
    };
  } catch (error) {
    console.error("Error fetching authoritative site settings:", error);
    return DEFAULT_SITE_SETTINGS;
  }
}
