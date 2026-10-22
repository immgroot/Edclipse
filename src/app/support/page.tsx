"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeatureUnavailable } from "@/components/ui/FeatureUnavailable";
import {
  LifeBuoy,
  MessageSquare,
  Plus,
  Send,
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  User,
  X,
  HelpCircle,
  RotateCcw,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Image as ImageIcon,
  Eye,
} from "lucide-react";

interface TicketMessage {
  id: string;
  content: string;
  body?: string;
  senderRole: "STAFF" | "STUDENT";
  senderType?: string;
  createdAt: string;
  sender?: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
  };
  status?: "sending" | "sent" | "failed";
  attachments?: Array<{
    id: string;
    filename: string;
    originalName: string;
    mimeType: string;
    fileSizeBytes: number;
    isPurged: boolean;
    purgedAt?: string | null;
    purgeAfter?: string | null;
    createdAt: string;
  }>;
}

interface TicketConversation {
  id: string;
  subject: string;
  category: string;
  status: string;
  priority: string;
  createdAt: string;
  updatedAt: string;
  messages?: TicketMessage[];
}

const CATEGORY_LABELS: Record<string, string> = {
  COURSE_VIDEO: "Video Playback & Course",
  ACCOUNT_REGION: "Account / Regional Pricing",
  ACCOUNT: "Account & Verification",
  PAYMENT: "Payment & Order",
  WALLET: "Wallet & Top-Up",
  SUBSCRIPTION: "Membership & Allowance",
  TECHNICAL: "Technical & Bug Report",
  OTHER: "General Inquiry",
};

const UNRESOLVED_STATUSES = [
  "OPEN",
  "WAITING_FOR_USER",
  "WAITING_FOR_SUPPORT",
  "STAFF_REPLIED",
];

function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatDate(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export default function StudentSupportDesk() {
  const { settings, isFeatureEnabled } = useSiteSettings();

  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState<TicketConversation[]>([]);
  const [activeTicket, setActiveTicket] = useState<TicketConversation | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // New Request Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newCategory, setNewCategory] = useState("COURSE_VIDEO");
  const [newMessage, setNewMessage] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Reply Composer State
  const [replyText, setReplyText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<any[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [enlargedImage, setEnlargedImage] = useState<{ src: string; title: string } | null>(null);

  // Collapsible Past Resolved Tickets
  const [showResolvedHistory, setShowResolvedHistory] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // 1. Fetch all conversations and identify active unresolved ticket
  const fetchConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/support", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();

      const list: TicketConversation[] = data.conversations || [];
      setConversations(list);

      // Find if there is an unresolved ticket
      const active = list.find((c) => UNRESOLVED_STATUSES.includes(c.status)) || null;
      setActiveTicket(active);

      return active;
    } catch (err) {
      console.error("[Support Fetch Error]:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // 2. Fetch messages for a specific ticket
  const fetchMessages = useCallback(async (ticketId: string) => {
    try {
      const res = await fetch(`/api/support/${ticketId}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.conversation) {
        setActiveTicket(data.conversation);
        setMessages((prev) => {
          // Merge keeping any optimistic pending sends
          const serverMsgs: TicketMessage[] = data.conversation.messages || [];
          const sendingMsgs = prev.filter((m) => m.status === "sending" || m.status === "failed");
          const existingIds = new Set(serverMsgs.map((m) => m.id));
          const filteredSending = sendingMsgs.filter((m) => !existingIds.has(m.id));
          return [...serverMsgs, ...filteredSending].sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          );
        });
      }
    } catch (err) {
      console.error("[Messages Fetch Error]:", err);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchConversations().then((active) => {
      if (active) {
        setLoadingMessages(true);
        fetchMessages(active.id);
      }
    });
  }, [fetchConversations, fetchMessages]);

  // Scroll on messages change
  useEffect(() => {
    if (messages.length > 0) {
      scrollToBottom();
    }
  }, [messages.length]);

  // 3. Live Server-Sent Events (SSE) Stream + Visibility Reconnection
  useEffect(() => {
    if (!activeTicket) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      return;
    }

    const ticketId = activeTicket.id;

    function connectSSE() {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      const es = new EventSource(`/api/support/${ticketId}/events`);
      eventSourceRef.current = es;

      es.addEventListener("message", (e) => {
        try {
          const newMsg: TicketMessage = JSON.parse(e.data);
          setMessages((prev) => {
            // Deduplicate
            if (prev.some((m) => m.id === newMsg.id)) {
              return prev;
            }
            // Remove optimistic version if any
            const cleaned = prev.filter(
              (m) => !(m.status === "sending" && m.content === newMsg.content)
            );
            return [...cleaned, { ...newMsg, status: "sent" as const }].sort(
              (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
            );
          });
        } catch (err) {
          console.error("[SSE Parse Error]:", err);
        }
      });

      es.addEventListener("status_change", (e) => {
        try {
          const payload = JSON.parse(e.data);
          setActiveTicket((prev) => (prev ? { ...prev, status: payload.status } : null));
          fetchConversations();
        } catch {}
      });

      es.addEventListener("reconnect", () => {
        es.close();
        connectSSE();
      });

      es.onerror = () => {
        es.close();
        if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = setTimeout(() => {
          connectSSE();
        }, 3000);
      };
    }

    connectSSE();

    // 4. Adaptive Bounded Polling Fallback & Immediate Focus Catch-up
    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchMessages(ticketId);
      }
    }, 4000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchMessages(ticketId);
        fetchConversations();
      }
    };

    const handleOnline = () => {
      connectSSE();
      fetchMessages(ticketId);
      fetchConversations();
    };

    window.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleVisibilityChange);
    window.addEventListener("online", handleOnline);

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [activeTicket?.id, fetchConversations, fetchMessages]);

  // Handle New Ticket Creation
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubject.trim() || !newMessage.trim() || isCreating) return;

    setIsCreating(true);
    setCreateError(null);

    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: newSubject.trim(),
          category: newCategory,
          message: newMessage.trim(),
        }),
      });

      const data = await res.json();

      if (res.status === 409 || data.code === "ACTIVE_SUPPORT_TICKET_EXISTS") {
        setCreateError(data.error || "You already have an unresolved support ticket in progress.");
        await fetchConversations();
        setIsModalOpen(false);
        return;
      }

      if (!res.ok || !data.success) {
        setCreateError(data.error || "Failed to create support ticket.");
        return;
      }

      // Success -> Close modal, reload conversations, focus conversation immediately
      setIsModalOpen(false);
      setNewSubject("");
      setNewMessage("");

      const active = await fetchConversations();
      if (active) {
        setLoadingMessages(true);
        await fetchMessages(active.id);
      }
    } catch {
      setCreateError("Network error. Please try again.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeTicket) return;

    if (file.size > 5 * 1024 * 1024) {
      setSendError("Image file size exceeds the 5 MB limit.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      setSendError("Only JPG, PNG, and WEBP images are supported.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setUploadingAttachment(true);
    setSendError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/support/${activeTicket.id}/attachments`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.attachment) {
        setPendingAttachments((prev) => [...prev, data.attachment]);
      } else {
        setSendError(data.error || "Couldn't upload image. Please try again.");
      }
    } catch {
      setSendError("Couldn't upload image. Please try again.");
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemovePendingAttachment = (attId: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  // Handle Reply Send with Optimistic UI
  const handleSendReply = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeTicket || (!replyText.trim() && pendingAttachments.length === 0) || isSending) return;

    const content = replyText.trim();
    const attachmentIds = pendingAttachments.map((a) => a.id);
    const sentAttachments = [...pendingAttachments];
    const tempId = `temp-${Date.now()}`;
    const optimisticMessage: TicketMessage = {
      id: tempId,
      content,
      body: content,
      senderRole: "STUDENT",
      senderType: "USER",
      createdAt: new Date().toISOString(),
      status: "sending",
      attachments: sentAttachments,
    };

    // Optimistic append
    setMessages((prev) => [...prev, optimisticMessage]);
    setReplyText("");
    setPendingAttachments([]);
    setIsSending(true);
    setSendError(null);

    try {
      const res = await fetch(`/api/support/${activeTicket.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, attachmentIds }),
      });

      const data = await res.json();

      if (res.ok && data.success && data.message) {
        // Replace optimistic message with authoritative server message
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...data.message, status: "sent" as const } : m))
        );
        setActiveTicket((prev) =>
          prev ? { ...prev, status: "WAITING_FOR_SUPPORT", updatedAt: new Date().toISOString() } : null
        );
        setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 50);
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, status: "failed" as const } : m))
        );
        setSendError(data.error || "Failed to deliver message.");
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, status: "failed" as const } : m))
      );
      setSendError("Network error sending message.");
    } finally {
      setIsSending(false);
    }
  };

  const isUnresolved = activeTicket && UNRESOLVED_STATUSES.includes(activeTicket.status);

  if (!isFeatureEnabled("feature.support", true)) {
    return (
      <div className="min-h-screen flex flex-col bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 font-sans antialiased">
        <Navbar />
        <main className="flex-1 max-w-4xl mx-auto px-4 py-16 w-full flex items-center justify-center">
          <FeatureUnavailable
            featureName="Support Desk"
            description="The student support desk is temporarily undergoing maintenance or has been paused. Please check back shortly or connect with us on Discord."
          />
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-stone-100 dark:bg-[#09090d] text-stone-900 dark:text-zinc-100 font-sans antialiased">
      <Navbar />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        {loading ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-10 w-48 bg-zinc-800 rounded-xl" />
            <div className="h-64 bg-zinc-900 rounded-2xl border border-zinc-800" />
          </div>
        ) : isUnresolved ? (
          /* =================================================================== */
          /* VIEW A: ACTIVE SUPPORT CONVERSATION (Hero View)                     */
          /* =================================================================== */
          <div className="space-y-4">
            {/* Conversation Header Card */}
            <div className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-stone-900 dark:text-zinc-100">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20">
                    {CATEGORY_LABELS[activeTicket.category] || activeTicket.category}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">
                    Ticket #{activeTicket.id.slice(-6).toUpperCase()}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-black text-stone-900 dark:text-zinc-100 tracking-tight">
                  {activeTicket.subject}
                </h1>
              </div>

              <div className="flex items-center gap-3">
                <div className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 animate-pulse" />
                  <span>
                    {activeTicket.status === "WAITING_FOR_USER"
                      ? "Waiting for You"
                      : "Waiting for Support"}
                  </span>
                </div>
              </div>
            </div>

            {/* Chat Messages Panel */}
            <div className="rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] shadow-sm overflow-hidden flex flex-col min-h-[420px] max-h-[640px]">
              {/* Message History Scroller */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-stone-50/50 dark:bg-zinc-950/40">
                {loadingMessages ? (
                  <div className="py-12 text-center text-xs text-zinc-500">
                    Loading conversation history...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-12 text-center text-xs text-zinc-500">
                    No messages in this ticket yet.
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isStudent = msg.senderRole === "STUDENT";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isStudent ? "items-end" : "items-start"}`}
                      >
                        {/* Sender Label & Timestamp */}
                        <div className="flex items-center gap-2 mb-1 px-1 text-[11px] text-zinc-400">
                          {isStudent ? (
                            <>
                              <span className="font-semibold text-stone-900 dark:text-zinc-300">You</span>
                              <span>•</span>
                              <span>{formatTime(msg.createdAt)}</span>
                            </>
                          ) : (
                            <>
                              <span className="font-bold text-violet-400 flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Edclipse Support</span>
                              </span>
                              <span>•</span>
                              <span>{formatTime(msg.createdAt)}</span>
                            </>
                          )}
                        </div>

                        {/* Message Bubble */}
                        <div
                          className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                            isStudent
                              ? "bg-violet-600 text-white rounded-br-sm shadow-md shadow-violet-950/20"
                              : "bg-stone-100 dark:bg-zinc-800/90 text-stone-900 dark:text-zinc-100 border border-stone-200 dark:border-zinc-700/60 rounded-bl-sm shadow-xs"
                          }`}
                        >
                          {msg.content && <p>{msg.content || msg.body}</p>}

                          {/* Image Attachments */}
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className={`${msg.content ? "mt-2.5" : ""} space-y-2`}>
                              {msg.attachments.map((att: any) => (
                                <div
                                  key={att.id}
                                  className="overflow-hidden rounded-xl border border-zinc-700/60 bg-zinc-950/80 shadow-md max-w-sm"
                                >
                                  {att.isPurged ? (
                                    <div className="p-2.5 text-[11px] text-zinc-400 italic flex items-center gap-2 bg-zinc-900/90">
                                      <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                                      <span>[Attachment purged per data retention policy]</span>
                                    </div>
                                  ) : (
                                    <div
                                      className="group relative cursor-pointer"
                                      onClick={() =>
                                        setEnlargedImage({
                                          src: `/api/support/attachments/${att.id}`,
                                          title: att.originalName,
                                        })
                                      }
                                    >
                                      <img
                                        src={`/api/support/attachments/${att.id}`}
                                        alt={att.originalName}
                                        className="max-h-60 w-full object-contain hover:opacity-90 transition-opacity bg-black/40"
                                        loading="lazy"
                                      />
                                      <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] text-zinc-300 bg-zinc-950/90 border-t border-zinc-800">
                                        <span className="truncate max-w-[180px] font-mono">{att.originalName}</span>
                                        <span className="font-mono text-zinc-500">
                                          {(att.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                                        </span>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Status feedback for optimistic sends */}
                        {msg.status === "sending" && (
                          <span className="text-[10px] text-zinc-400 mt-1 mr-1 italic">
                            Sending...
                          </span>
                        )}
                        {msg.status === "failed" && (
                          <div className="flex items-center gap-1 text-[10px] text-rose-400 mt-1 mr-1">
                            <AlertCircle className="w-3 h-3" />
                            <span>Failed to deliver</span>
                            <button
                              onClick={() => {
                                setReplyText(msg.content);
                                setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                              }}
                              className="underline hover:text-rose-300 ml-1 cursor-pointer"
                            >
                              Retry
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Pending Attachment Chips Preview */}
              {pendingAttachments.length > 0 && (
                <div className="px-4 py-2 bg-zinc-900/90 border-t border-zinc-800 flex flex-wrap gap-2">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-xs text-zinc-200"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-violet-400" />
                      <span className="font-mono text-[11px] truncate max-w-[160px]">{att.originalName}</span>
                      <button
                        type="button"
                        onClick={() => handleRemovePendingAttachment(att.id)}
                        className="text-zinc-400 hover:text-rose-400 cursor-pointer ml-1"
                        title="Remove attachment"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Composer */}
              <div className="p-3 sm:p-4 bg-stone-50 dark:bg-zinc-950 border-t border-stone-200 dark:border-zinc-800">
                {sendError && (
                  <div className="mb-2 text-xs text-rose-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{sendError}</span>
                  </div>
                )}
                <form onSubmit={handleSendReply} className="flex items-end gap-2">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileUpload}
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAttachment}
                    className="p-3 text-stone-500 dark:text-zinc-400 hover:text-stone-800 dark:hover:text-zinc-200 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    title="Attach Image (Max 5 MB - JPG, PNG, WEBP)"
                  >
                    {uploadingAttachment ? (
                      <Clock className="w-4 h-4 animate-spin text-violet-400" />
                    ) : (
                      <Paperclip className="w-4 h-4" />
                    )}
                  </button>
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendReply();
                      }
                    }}
                    placeholder="Type your reply... (Press Enter to send)"
                    className="flex-1 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl p-3 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 resize-none transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={isSending || (!replyText.trim() && pendingAttachments.length === 0)}
                    className="px-4 py-3 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                </form>
              </div>
            </div>

            {/* Note about single active ticket */}
            <div className="text-center">
              <p className="text-xs text-zinc-400">
                You have an active support request in progress. Our team will reply as soon as possible.
              </p>
            </div>
          </div>
        ) : (
          /* =================================================================== */
          /* VIEW B: NO ACTIVE UNRESOLVED TICKET (Clean Landing State)           */
          /* =================================================================== */
          <div className="space-y-8">
            <div className="p-8 sm:p-12 rounded-3xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] text-center space-y-6 shadow-sm text-stone-900 dark:text-zinc-100">
              <div className="w-14 h-14 rounded-2xl bg-violet-600/10 border border-violet-500/30 text-violet-400 flex items-center justify-center mx-auto shadow-inner">
                <LifeBuoy className="w-7 h-7" />
              </div>

              <div className="space-y-2 max-w-md mx-auto">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-400 text-xs font-mono font-semibold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>EDCLIPSE SUPPORT</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-zinc-100 tracking-tight">
                  Need help?
                </h1>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400 leading-relaxed">
                  Talk directly with the Edclipse support team. Open a support ticket to get help with video playback, course allowances, or wallet transactions.
                </p>
              </div>

              {/* Primary CTA */}
              <div>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="px-6 py-3.5 bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-violet-600/30 transition-transform active:scale-95 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Support Request</span>
                </button>
              </div>

              {/* Secondary Actions */}
              <div className="pt-4 border-t border-stone-200 dark:border-zinc-800/80 flex flex-wrap items-center justify-center gap-4 text-xs">
                <Link
                  href="/faq"
                  className="text-zinc-400 hover:text-zinc-200 flex items-center gap-1.5 transition-colors"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>Help &amp; FAQ</span>
                </Link>

                {settings.discordEnabled && settings.discordInviteUrl && (
                  <>
                    <span className="text-zinc-700">•</span>
                    <a
                      href={settings.discordInviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1.5 transition-colors"
                    >
                      <span>{settings.discordButtonLabel || "Join Discord"}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Past Resolved Requests (if any) */}
            {conversations.length > 0 && (
              <div className="space-y-3">
                <button
                  onClick={() => setShowResolvedHistory(!showResolvedHistory)}
                  className="flex items-center justify-between w-full p-4 rounded-xl bg-white dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800 text-xs text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 transition-colors cursor-pointer"
                >
                  <span className="font-semibold text-stone-900 dark:text-zinc-300">
                    Past Resolved Requests ({conversations.length})
                  </span>
                  {showResolvedHistory ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showResolvedHistory && (
                  <div className="space-y-2">
                    {conversations.map((ticket) => (
                      <div
                        key={ticket.id}
                        className="p-4 rounded-xl bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800/80 flex items-center justify-between gap-4 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-stone-900 dark:text-zinc-200">{ticket.subject}</span>
                            <span className="text-[10px] text-zinc-400 font-mono">
                              #{ticket.id.slice(-6).toUpperCase()}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {CATEGORY_LABELS[ticket.category] || ticket.category} • Resolved on{" "}
                            {formatDate(ticket.updatedAt)}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          Resolved ✓
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Modal: New Support Request Form */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-lg bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] rounded-2xl p-6 shadow-2xl space-y-5 text-stone-900 dark:text-zinc-100">
              <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-zinc-800">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-violet-600/20 text-violet-400 rounded-lg">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-bold text-zinc-100">New Support Request</h3>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="text-zinc-500 hover:text-zinc-300 p-1 cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {createError && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <form onSubmit={handleCreateTicket} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500 transition-colors"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Subject</label>
                  <input
                    type="text"
                    required
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="e.g. Video buffering issue on Lecture 4"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Message</label>
                  <textarea
                    required
                    rows={5}
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Describe what happened in detail..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-violet-500 resize-none transition-colors"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCreating}
                    className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isCreating ? "Submitting..." : "Send Request"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Lightbox Image Preview Modal */}
        {enlargedImage && (
          <div
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setEnlargedImage(null)}
          >
            <div
              className="relative max-w-4xl max-h-[90vh] bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-3 border-b border-zinc-800 flex items-center justify-between">
                <span className="text-xs font-mono text-zinc-300 truncate">{enlargedImage.title}</span>
                <button
                  onClick={() => setEnlargedImage(null)}
                  className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-2 flex-1 overflow-auto flex items-center justify-center bg-black/60">
                <img
                  src={enlargedImage.src}
                  alt={enlargedImage.title}
                  className="max-h-[80vh] max-w-full object-contain rounded-lg"
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
