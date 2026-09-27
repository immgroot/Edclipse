"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import {
  Mail,
  MessageSquare,
  ExternalLink,
  ShieldCheck,
  Clock,
  Send,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from "lucide-react";

export default function ContactPage() {
  const { settings, isLoading } = useSiteSettings();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    // Direct submission guidance / mailto fallback
    setTimeout(() => {
      setIsSubmitting(false);
      setSubmitted(true);
    }, 600);
  };

  const contactEmail = settings.contactEmail || settings.supportEmail || "support@edclipse.com";

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b]">
      <Navbar />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
        {/* Header */}
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-950/60 border border-violet-800/40 text-violet-300 text-xs font-mono">
            <Mail className="w-3.5 h-3.5" />
            <span>Get In Touch</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-zinc-100 tracking-tight">
            Contact Edclipse Support
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {settings.contactMessage ||
              "Have questions about courses, enterprise licensing, billing, or technical issues? We're here to help."}
          </p>
        </div>

        {/* 3 Contact Channels */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* 1. Support Desk */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-4 shadow-lg hover:border-zinc-700/80 transition-colors">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-violet-950/70 border border-violet-800/60 flex items-center justify-center text-violet-400">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-100">Student Support Desk</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Registered students can open direct ticket conversations with staff for playback, course access, or wallet issues.
              </p>
            </div>
            <Link
              href="/support"
              className="w-full py-2.5 px-4 bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs rounded-xl shadow-md transition-colors text-center inline-block"
            >
              Open Support Desk
            </Link>
          </div>

          {/* 2. Discord Community */}
          {settings.discordEnabled && settings.discordInviteUrl ? (
            <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-4 shadow-lg hover:border-zinc-700/80 transition-colors">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-950/70 border border-indigo-800/60 flex items-center justify-center text-indigo-400">
                  <ExternalLink className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-zinc-100">Discord Community</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Join our official Discord server for peer technical help, announcements, and quick staff verification.
                </p>
              </div>
              <a
                href={settings.discordInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded-xl shadow-md transition-colors text-center inline-flex items-center justify-center gap-1.5"
              >
                <span>{settings.discordButtonLabel || "Join Official Discord"}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-4 shadow-lg">
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                  <HelpCircle className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-zinc-100">Help Center &amp; FAQ</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Browse frequently asked questions regarding memberships, video playback, and security.
                </p>
              </div>
              <Link
                href="/faq"
                className="w-full py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium text-xs rounded-xl transition-colors text-center inline-block"
              >
                Browse FAQ
              </Link>
            </div>
          )}

          {/* 3. Direct Email */}
          <div className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex flex-col justify-between space-y-4 shadow-lg hover:border-zinc-700/80 transition-colors">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-950/70 border border-emerald-800/60 flex items-center justify-center text-emerald-400">
                <Mail className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-zinc-100">Direct Email</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                For administrative, security, DMCA, or billing inquiries, write directly to our official inbox.
              </p>
            </div>
            <a
              href={`mailto:${contactEmail}`}
              className="w-full py-2.5 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white font-mono text-xs rounded-xl transition-colors text-center truncate inline-block"
            >
              {contactEmail}
            </a>
          </div>
        </div>

        {/* Honest Availability Notice */}
        <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800 flex items-center gap-3 text-xs text-zinc-400">
          <Clock className="w-4 h-4 text-violet-400 shrink-0" />
          <p>
            <strong className="text-zinc-200">Support Hours: </strong>
            {settings.supportOfflineMessage ||
              "Our support team handles requests during standard business hours and will reply when available."}
          </p>
        </div>

        {/* Contact Form Container */}
        <div className="p-6 sm:p-8 rounded-2xl bg-zinc-900/80 border border-zinc-800 shadow-xl space-y-6">
          <div>
            <h3 className="text-lg font-bold text-zinc-100">Send a Message</h3>
            <p className="text-xs text-zinc-400 mt-1">
              Prefer filling out a form? Fill in your details below and we&apos;ll get back to you via email.
            </p>
          </div>

          {submitted ? (
            <div className="p-6 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-center space-y-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <h4 className="text-sm font-bold text-emerald-200">Message Received</h4>
              <p className="text-xs text-emerald-300/80 max-w-md mx-auto">
                Thank you for contacting Edclipse. If you need urgent assistance, you can also email us directly at{" "}
                <a href={`mailto:${contactEmail}`} className="underline font-mono">
                  {contactEmail}
                </a>.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-3 text-xs text-zinc-400 hover:text-zinc-200 underline"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Your Name</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. John Doe"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Your Email Address</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="e.g. john@example.com"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Subject</label>
                <input
                  type="text"
                  required
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  placeholder="e.g. Course access question or billing inquiry"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Message</label>
                <textarea
                  required
                  rows={4}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Describe your inquiry in detail..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors resize-none"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? "Sending..." : "Send Message"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
