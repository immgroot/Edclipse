"use client";

import React, { useState, useEffect } from "react";
import {
  Settings,
  Shield,
  CheckCircle2,
  Save,
  ShieldCheck,
  Globe,
  MessageSquare,
  Share2,
  Mail,
  Video,
  ExternalLink,
  Layers,
  Info,
  Clock,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useAdminPermissions } from "@/components/admin/AdminPermissionsContext";

type SettingsTab = "branding" | "support" | "community" | "footer" | "contact" | "video" | "trial" | "security";

export default function AdminSettingsPage() {
  const { success, error } = useToast();
  const { hasPermission } = useAdminPermissions();
  const canEditGeneral = hasPermission("system.settings.general.edit");
  const canEditVideoSecurity = hasPermission("system.settings.video_security.edit");
  const canEditAuthSessions = hasPermission("system.settings.auth_sessions.edit");
  const canEditNotifications = hasPermission("system.settings.notifications.edit");
  const canManage = canEditGeneral || canEditVideoSecurity || canEditAuthSessions || canEditNotifications;

  const [activeTab, setActiveTab] = useState<SettingsTab>("branding");

  // Form State
  const [siteName, setSiteName] = useState("EDCLIPSE");
  const [tagline, setTagline] = useState("Premium learning. Within reach.");
  const [siteDescription, setSiteDescription] = useState("Premium learning. Within reach.");

  // Support
  const [supportEnabled, setSupportEnabled] = useState(true);
  const [supportDisplayName, setSupportDisplayName] = useState("Edclipse Support");
  const [supportEmail, setSupportEmail] = useState("support@edclipse.com");
  const [supportOfflineMessage, setSupportOfflineMessage] = useState(
    "Our support team will reply when available."
  );

  // Discord / Community
  const [discordEnabled, setDiscordEnabled] = useState(true);
  const [discordInviteUrl, setDiscordInviteUrl] = useState("https://discord.gg/edclipse");
  const [discordButtonLabel, setDiscordButtonLabel] = useState("Join Discord");

  // Footer & Legal
  const [footerEnabled, setFooterEnabled] = useState(true);
  const [copyrightText, setCopyrightText] = useState("© 2026 Edclipse. All rights reserved.");

  // Contact
  const [contactEmail, setContactEmail] = useState("support@edclipse.com");
  const [contactMessage, setContactMessage] = useState(
    "Reach out to our team for course questions, billing inquiries, or technical support."
  );

  // Video & Anti-Piracy
  const [defaultPlaybackSpeed, setDefaultPlaybackSpeed] = useState(1.0);
  const [autoplayNext, setAutoplayNext] = useState(true);
  const [videoWatermarkEnabled, setVideoWatermarkEnabled] = useState(true);

  // Trial & Free Access
  const [trialEnabled, setTrialEnabled] = useState(true);
  const [trialDurationValue, setTrialDurationValue] = useState(3);
  const [trialDurationUnit, setTrialDurationUnit] = useState<"HOURS" | "DAYS">("DAYS");
  const [trialAllowance, setTrialAllowance] = useState(1);

  const [systemInfo, setSystemInfo] = useState<{
    authenticationMode?: string;
    databaseProvider: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // MFA State
  const [mfaData, setMfaData] = useState<{
    mfaEnabled: boolean;
    secret?: string;
    otpAuthUrl?: string;
    qrSvg?: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [isSubmittingMfa, setIsSubmittingMfa] = useState(false);

  const loadMfa = async () => {
    try {
      const res = await fetch("/api/admin/mfa");
      if (res.ok) {
        const data = await res.json();
        setMfaData(data);
      }
    } catch {
      // MFA load optional
    }
  };

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/admin/settings");
        if (res.ok) {
          const data = await res.json();
          if (data.settings) {
            setSiteName(data.settings.siteName || "EDCLIPSE");
            setTagline(data.settings.tagline || data.settings.siteDescription || "Premium learning. Within reach.");
            setSiteDescription(data.settings.siteDescription || "Premium learning. Within reach.");
            setSupportEnabled(data.settings.supportEnabled !== false);
            setSupportDisplayName(data.settings.supportDisplayName || "Edclipse Support");
            setSupportEmail(data.settings.supportEmail || "support@edclipse.com");
            setSupportOfflineMessage(
              data.settings.supportOfflineMessage || "Our support team will reply when available."
            );
            setDiscordEnabled(data.settings.discordEnabled !== false);
            setDiscordInviteUrl(data.settings.discordInviteUrl || data.settings.discordSupportUrl || "https://discord.gg/edclipse");
            setDiscordButtonLabel(data.settings.discordButtonLabel || "Join Discord");
            setFooterEnabled(data.settings.footerEnabled !== false);
            setCopyrightText(data.settings.copyrightText || "© 2026 Edclipse. All rights reserved.");
            setContactEmail(data.settings.contactEmail || data.settings.supportEmail || "support@edclipse.com");
            setContactMessage(
              data.settings.contactMessage ||
                "Reach out to our team for course questions, billing inquiries, or technical support."
            );
            setDefaultPlaybackSpeed(data.settings.defaultPlaybackSpeed || 1.0);
            setAutoplayNext(data.settings.autoplayNext !== false);
            setVideoWatermarkEnabled(data.settings.videoWatermarkEnabled !== false);
            setTrialEnabled(data.settings.trialEnabled !== false);
            setTrialDurationValue(data.settings.trialDurationValue ?? data.settings.trialDurationDays ?? 3);
            setTrialDurationUnit(
              (data.settings.trialDurationUnit || "DAYS").toUpperCase() === "HOURS" ? "HOURS" : "DAYS"
            );
            setTrialAllowance(data.settings.trialAllowance ?? 1);
          }
          if (data.systemInfo) {
            setSystemInfo(data.systemInfo);
          }
        }
      } catch {
        error("Failed to load platform settings");
      } finally {
        setIsLoading(false);
      }
    }

    load();
    loadMfa();
  }, [error]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) {
      error("You lack permission to update platform settings (system.settings.general.edit or system.settings.video_security.edit required).");
      return;
    }
    try {
      setIsSaving(true);
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteName: siteName.trim(),
          tagline: tagline.trim(),
          siteDescription: siteDescription.trim(),
          supportEnabled,
          supportDisplayName: supportDisplayName.trim(),
          supportEmail: supportEmail.trim(),
          supportOfflineMessage: supportOfflineMessage.trim(),
          discordEnabled,
          discordInviteUrl: discordInviteUrl.trim(),
          discordButtonLabel: discordButtonLabel.trim(),
          footerEnabled,
          copyrightText: copyrightText.trim(),
          contactEmail: contactEmail.trim(),
          contactMessage: contactMessage.trim(),
          defaultPlaybackSpeed: parseFloat(String(defaultPlaybackSpeed)),
          autoplayNext,
          videoWatermarkEnabled,
          trialEnabled,
          trialDurationValue: parseInt(String(trialDurationValue), 10) || 3,
          trialDurationUnit,
          trialAllowance: parseInt(String(trialAllowance), 10) || 1,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        success("Platform settings updated successfully across Edclipse.");
      } else {
        error(data.error || "Failed to update platform settings");
      }
    } catch {
      error("Error saving platform settings");
    } finally {
      setIsSaving(false);
    }
  };

  const handleEnableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaData?.secret || !mfaCode.trim() || isSubmittingMfa) return;

    setIsSubmittingMfa(true);
    try {
      const res = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enable",
          secret: mfaData.secret,
          token: mfaCode.trim(),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success("Two-Factor Authentication enabled!");
        setMfaCode("");
        loadMfa();
      } else {
        error(data.error || "Failed to verify 2FA code.");
      }
    } catch {
      error("Network error enabling 2FA.");
    } finally {
      setIsSubmittingMfa(false);
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePassword || isSubmittingMfa) return;

    setIsSubmittingMfa(true);
    try {
      const res = await fetch("/api/admin/mfa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disable",
          password: disablePassword,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        success("Two-Factor Authentication disabled.");
        setDisablePassword("");
        loadMfa();
      } else {
        error(data.error || "Failed to disable 2FA. Check password.");
      }
    } catch {
      error("Network error disabling 2FA.");
    } finally {
      setIsSubmittingMfa(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6 w-full max-w-6xl animate-pulse">
        <div className="h-8 w-48 dark:bg-[#181824] bg-stone-100 rounded-lg" />
        <div className="h-64 dark:bg-[#12121a] bg-white rounded-xl border dark:border-[#272732] border-stone-200" />
      </div>
    );
  }

  return (
    <div className="space-y-6 w-full max-w-6xl animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b dark:border-[#272732] border-stone-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-amber-400" />
            <span>Platform &amp; Site Settings</span>
          </h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Authoritative platform-wide configuration. Changes propagate immediately to all student and public surfaces.
          </p>
        </div>

        {canManage && (
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="w-full sm:w-auto px-5 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? "Saving..." : "Save All Changes"}</span>
          </button>
        )}
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-2 border-b dark:border-[#272732] border-stone-200 pb-1.5 overflow-x-auto scroll-smooth no-scrollbar">
        <button
          type="button"
          onClick={(e) => {
            setActiveTab("branding");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "branding"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Branding</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("support");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "support"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Support Desk</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("community");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "community"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Discord &amp; Community</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("footer");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "footer"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Footer &amp; Legal</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("contact");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "contact"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Contact Info</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("video");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "video"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Video className="w-3.5 h-3.5" />
          <span>Video &amp; Watermark</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("trial");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "trial"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Trial &amp; Access</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            setActiveTab("security");
            (e.currentTarget as HTMLElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
          }}
          className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer shrink-0 ${
            activeTab === "security"
              ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
              : "text-stone-500 dark:text-stone-400 hover:text-stone-800 dark:text-stone-200"
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Admin 2FA Security</span>
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* TAB 1: BRANDING */}
        {activeTab === "branding" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Globe className="w-4 h-4 text-amber-400" />
                <span>Brand Identity &amp; Positioning</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Defines the platform brand, primary title, and authoritative slogan across navigation, titles, and footers.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Website / Platform Name
                </label>
                <input
                  type="text"
                  required
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                  placeholder="EDCLIPSE"
                />
                <span className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 block">
                  Displayed in navbar brand mark and page titles.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Tagline / Brand Slogan
                </label>
                <input
                  type="text"
                  required
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                  placeholder="Premium learning. Within reach."
                />
                <span className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 block">
                  Displayed in footer, meta descriptions, and header summaries.
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Site Description / SEO Summary
              </label>
              <textarea
                rows={2}
                value={siteDescription}
                onChange={(e) => setSiteDescription(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors resize-none"
                placeholder="High-security private learning platform with verified enrollment and curated curricula."
              />
            </div>
          </div>
        )}

        {/* TAB 2: SUPPORT */}
        {activeTab === "support" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-amber-400" />
                <span>Student Support Desk Configuration</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Controls support widget visibility, honest availability wording, and official staff display attributes.
              </p>
            </div>

            <div className="flex items-center justify-between p-3.5 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl">
              <div>
                <h4 className="text-xs font-semibold text-stone-800 dark:text-stone-200">Enable Floating Support Widget</h4>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Renders the bottom-right floating support button on student surfaces.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={supportEnabled}
                  onChange={(e) => setSupportEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 dark:bg-[#181824] bg-stone-100 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Support Display Name
                </label>
                <input
                  type="text"
                  value={supportDisplayName}
                  onChange={(e) => setSupportDisplayName(e.target.value)}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                  placeholder="Edclipse Support"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Internal Support Inbox Email
                </label>
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                  placeholder="support@edclipse.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Support Availability Message (Truthful Disclaimer)
              </label>
              <input
                type="text"
                value={supportOfflineMessage}
                onChange={(e) => setSupportOfflineMessage(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                placeholder="Our support team will reply when available."
              />
              <span className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 block">
                Never claims &quot;agents online&quot; unless live staffing is tracked. Shown in quick support panel.
              </span>
            </div>
          </div>
        )}

        {/* TAB 3: DISCORD & COMMUNITY */}
        {activeTab === "community" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Share2 className="w-4 h-4 text-amber-400" />
                <span>Authoritative Discord &amp; Community Source</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Single Source of Truth: Updating this URL automatically updates every Discord button across Edclipse.
              </p>
            </div>

            <div className="flex items-center justify-between p-3.5 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl">
              <div>
                <h4 className="text-xs font-semibold text-stone-800 dark:text-stone-200">Enable Discord Integration</h4>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  When enabled, renders community join buttons in footer, account page, contact, and support widget.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={discordEnabled}
                  onChange={(e) => setDiscordEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 dark:bg-[#181824] bg-stone-100 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Authoritative Discord Invite URL (HTTPS)
                </label>
                <input
                  type="url"
                  required={discordEnabled}
                  value={discordInviteUrl}
                  onChange={(e) => setDiscordInviteUrl(e.target.value)}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors font-mono"
                  placeholder="https://discord.gg/edclipse"
                />
                <span className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 block">
                  Used by: Floating Support widget, Account Help, Contact page, Footer, and Quick Purchase.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Default Button Label
                </label>
                <input
                  type="text"
                  value={discordButtonLabel}
                  onChange={(e) => setDiscordButtonLabel(e.target.value)}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                  placeholder="Join Discord"
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: FOOTER & LEGAL */}
        {activeTab === "footer" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Footer &amp; Legal Notices</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Controls site footer display and copyright notice text across all pages.
              </p>
            </div>

            <div className="flex items-center justify-between p-3.5 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl">
              <div>
                <h4 className="text-xs font-semibold text-stone-800 dark:text-stone-200">Enable Professional Footer</h4>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  Displays the multi-column footer with links to Help, Contact, Terms, and Privacy.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={footerEnabled}
                  onChange={(e) => setFooterEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 dark:bg-[#181824] bg-stone-100 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Copyright Text Notice
              </label>
              <input
                type="text"
                value={copyrightText}
                onChange={(e) => setCopyrightText(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                placeholder="© 2026 Edclipse. All rights reserved."
              />
              <span className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 block">
                Rendered at the bottom of the footer across desktop and mobile.
              </span>
            </div>
          </div>
        )}

        {/* TAB 5: CONTACT */}
        {activeTab === "contact" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Mail className="w-4 h-4 text-amber-400" />
                <span>Public Contact Information</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Displayed on the public `/contact` page. Never exposes private staff emails.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Public Inquiries / Support Email
              </label>
              <input
                type="email"
                required
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors"
                placeholder="support@edclipse.com"
              />
              <span className="text-[11px] text-stone-400 dark:text-stone-500 mt-1 block">
                Rendered on `/contact` and `/copyright` as the primary address for inquiries.
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                Contact Page Advisory Message
              </label>
              <textarea
                rows={3}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500 transition-colors resize-none"
                placeholder="Reach out to our team for course questions, billing inquiries, or technical support."
              />
            </div>
          </div>
        )}

        {/* TAB 6: VIDEO & WATERMARK */}
        {activeTab === "video" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Video className="w-4 h-4 text-amber-400" />
                <span>Video Learning &amp; Anti-Piracy Settings</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Default player playback speeds, autoplay sequence, and dynamic watermark enforcement.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase mb-1">
                  Default Playback Speed
                </label>
                <select
                  value={defaultPlaybackSpeed}
                  onChange={(e) => setDefaultPlaybackSpeed(parseFloat(e.target.value))}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-sm text-stone-900 dark:text-stone-100 focus:border-amber-500"
                >
                  <option value={0.75}>0.75x</option>
                  <option value={1.0}>1.0x (Normal)</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2.0}>2.0x</option>
                </select>
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-stone-800 dark:text-stone-200 py-3">
                  <input
                    type="checkbox"
                    checked={autoplayNext}
                    onChange={(e) => setAutoplayNext(e.target.checked)}
                    className="w-4 h-4 rounded dark:border-[#272732] border-stone-300 dark:bg-[#181824] bg-stone-100 text-amber-500 accent-amber-500"
                  />
                  <span>Autoplay Next Lecture when finished</span>
                </label>
              </div>
            </div>

            <div className="pt-2 border-t dark:border-[#272732] border-stone-200">
              <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-stone-800 dark:text-stone-200">
                <input
                  type="checkbox"
                  checked={videoWatermarkEnabled}
                  onChange={(e) => setVideoWatermarkEnabled(e.target.checked)}
                  className="w-4 h-4 rounded dark:border-[#272732] border-stone-300 dark:bg-[#181824] bg-stone-100 text-amber-500 accent-amber-500"
                />
                <span className="font-medium">Enable Subtle Forensic Video Watermark</span>
              </label>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 pl-6">
                Renders stationary anti-piracy attribution (`EDCLIPSE@username`) across all video engines to protect course materials.
              </p>
            </div>
          </div>
        )}

        {/* TAB: TRIAL & ACCESS */}
        {activeTab === "trial" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-6 animate-fade-in">
            <div className="border-b dark:border-[#272732] border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Free Trial &amp; Course Access Configuration</span>
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Authoritative platform trial controls. Configure duration in hours or days, trial allowance, and global activation.
              </p>
            </div>

            {/* Trial Enabled Toggle */}
            <div className="flex items-center justify-between p-4 dark:bg-[#181824] bg-stone-100 border dark:border-[#272732] border-stone-200 rounded-xl">
              <div>
                <label className="text-xs font-medium text-stone-800 dark:text-stone-200 block">Enable Free Trial</label>
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-0.5">
                  Allow approved students to start a time-limited free trial on eligible courses.
                </p>
              </div>
              <input
                type="checkbox"
                checked={trialEnabled}
                onChange={(e) => setTrialEnabled(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
              />
            </div>

            {/* Trial Duration Value and Unit */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Trial Duration Value
                </label>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={trialDurationValue}
                  onChange={(e) => setTrialDurationValue(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500/50"
                />
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                  Numeric duration (e.g. 12, 24, 3, 7).
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Duration Unit
                </label>
                <select
                  value={trialDurationUnit}
                  onChange={(e) => setTrialDurationUnit(e.target.value as "HOURS" | "DAYS")}
                  className="w-full dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="HOURS">Hours (e.g. 12h, 24h, 48h)</option>
                  <option value="DAYS">Days (e.g. 3 Days, 7 Days)</option>
                </select>
                <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                  Server-authoritative calculation: {trialDurationValue} {trialDurationUnit.toLowerCase()}.
                </p>
              </div>
            </div>

            {/* Trial Course Allowance */}
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Trial Course Allowance
              </label>
              <input
                type="number"
                min="1"
                max="10"
                value={trialAllowance}
                onChange={(e) => setTrialAllowance(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1)))}
                className="w-full sm:w-1/2 dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2.5 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
              <p className="text-[11px] text-stone-400 dark:text-stone-500 mt-1">
                Number of eligible courses a student can activate for their trial (default: 1).
              </p>
            </div>
          </div>
        )}

        {/* TAB 7: SECURITY & 2FA */}
        {activeTab === "security" && (
          <div className="p-6 dark:bg-[#12121a] bg-white border dark:border-[#272732] border-stone-200 rounded-xl space-y-5 animate-fade-in">
            <div className="flex items-center justify-between border-b dark:border-[#272732] border-stone-200 pb-3">
              <div className="flex items-center gap-2 text-violet-400">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Administrator Two-Factor Authentication (2FA / TOTP)
                </h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                  mfaData?.mfaEnabled
                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                    : "dark:bg-[#181824] bg-stone-100 text-stone-500 dark:text-stone-400"
                }`}
              >
                {mfaData?.mfaEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
              Standard RFC 6238 TOTP two-factor authentication compatible with Google Authenticator, Bitwarden, and 1Password.
            </p>

            {mfaData?.mfaEnabled ? (
              <div className="space-y-4 p-4 rounded-xl bg-emerald-950/20 border border-emerald-900/40">
                <div className="flex items-center gap-2 text-emerald-300 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Two-factor authentication is active on your administrator account.</span>
                </div>

                <div className="pt-2 border-t border-emerald-900/40 space-y-2">
                  <label className="block text-[11px] text-stone-500 dark:text-stone-400">
                    To disable 2FA, enter your administrator password:
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={disablePassword}
                      onChange={(e) => setDisablePassword(e.target.value)}
                      placeholder="Password"
                      className="dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2 text-xs text-stone-900 dark:text-stone-100 flex-1"
                    />
                    <button
                      type="button"
                      onClick={handleDisableMfa}
                      disabled={!disablePassword || isSubmittingMfa}
                      className="px-4 py-2 bg-rose-900/40 hover:bg-rose-900/60 text-rose-300 text-xs rounded-lg border border-rose-800/40 transition-colors disabled:opacity-50"
                    >
                      Disable 2FA
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 p-4 rounded-xl dark:bg-[#181824] bg-stone-50 border dark:border-[#272732] border-stone-200">
                {mfaData?.qrSvg && (
                  <div
                    className="p-3 bg-white rounded-lg inline-block"
                    dangerouslySetInnerHTML={{ __html: mfaData.qrSvg }}
                  />
                )}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300 uppercase">
                    Enter 6-Digit Authenticator Code
                  </label>
                  <div className="flex gap-2 max-w-xs">
                    <input
                      type="text"
                      maxLength={6}
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="123456"
                      className="dark:bg-[#12121a] bg-stone-50 border dark:border-[#272732] border-stone-200 rounded-lg p-2 text-sm text-stone-900 dark:text-stone-100 text-center tracking-widest font-mono flex-1"
                    />
                    <button
                      type="button"
                      onClick={handleEnableMfa}
                      disabled={mfaCode.length !== 6 || isSubmittingMfa}
                      className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                    >
                      Verify &amp; Enable
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Global Propagation Preview Card */}
        <div className="p-4 dark:bg-[#181824] bg-stone-50/70 border dark:border-[#272732] border-stone-200 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-300">
            <Info className="w-3.5 h-3.5 text-amber-400" />
            <span>Settings Propagation Matrix</span>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
            Changing <strong className="text-stone-800 dark:text-stone-200">Discord URL</strong>, <strong className="text-stone-800 dark:text-stone-200">Support Email</strong>, or <strong className="text-stone-800 dark:text-stone-200">Tagline</strong> here immediately updates the floating Support Widget, Student Account overview, Public Contact page, Help/FAQ, and site Footer without touching any source code.
          </p>
        </div>
      </form>
    </div>
  );
}
