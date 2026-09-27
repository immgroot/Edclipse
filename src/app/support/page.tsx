"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  LifeBuoy,
  MessageSquare,
  Plus,
  Send,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  User,
  X,
} from "lucide-react";

interface Ticket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  updatedAt: string;
  createdAt: string;
  course?: { id: string; title: string };
  messages?: Array<{
    id: string;
    content: string;
    senderRole: string;
    createdAt: string;
  }>;
}

interface Message {
  id: string;
  senderRole: string;
  content: string;
  createdAt: string;
  sender?: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
  };
}

export default function StudentSupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [activeTicket, setActiveTicket] = useState<any | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // New Ticket Modal
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newSubject, setNewSubject] = useState("");
  const [newPriority, setNewPriority] = useState("NORMAL");
  const [newMessage, setNewMessage] = useState("");
  const [creating, setCreating] = useState(false);

  // Reply Composer
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchTickets = async () => {
    try {
      const res = await fetch("/api/support");
      const data = await res.json();
      if (res.ok) {
        setTickets(data.conversations || []);
        if (!activeTicketId && data.conversations && data.conversations.length > 0) {
          setActiveTicketId(data.conversations[0].id);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTicketDetails = async (id: string) => {
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/support/${id}`);
      const data = await res.json();
      if (res.ok) {
        setActiveTicket(data.conversation);
        setMessages(data.conversation.messages || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingMessages(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  useEffect(() => {
    if (activeTicketId) {
      fetchTicketDetails(activeTicketId);
    }
  }, [activeTicketId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: newSubject,
          priority: newPriority,
          message: newMessage,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewModalOpen(false);
        setNewSubject("");
        setNewMessage("");
        await fetchTickets();
        setActiveTicketId(data.conversationId);
      } else {
        alert(data.error || "Failed to create ticket");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !activeTicketId) return;

    setSendingReply(true);
    try {
      const res = await fetch(`/api/support/${activeTicketId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: replyText }),
      });
      const data = await res.json();
      if (res.ok) {
        setReplyText("");
        setMessages((prev) => [...prev, data.message]);
        fetchTickets();
      } else {
        alert(data.error || "Failed to send message");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSendingReply(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "OPEN":
      case "PENDING_STAFF":
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
            Waiting on Staff
          </span>
        );
      case "PENDING_USER":
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/30">
            Staff Replied
          </span>
        );
      case "RESOLVED":
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            Resolved
          </span>
        );
      case "CLOSED":
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-zinc-800 text-zinc-400">
            Closed
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Banner / Breadcrumb */}
      <div className="border-b border-zinc-800/80 bg-zinc-900/40 px-4 sm:px-6 lg:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white flex items-center gap-2">
              <LifeBuoy className="w-5 h-5 text-purple-400" />
              Edclipse Support Desk
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5">
              Direct assistance with your courses, payments, or account.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="https://discord.gg/your-invite"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-950/40 hover:bg-indigo-900/50 text-indigo-300 border border-indigo-800/40 rounded-xl text-xs font-semibold transition-colors"
            >
              <span>Discord Community</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <button
              onClick={() => setNewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-900/30 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>New Ticket</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Support Grid */}
      <div className="max-w-7xl mx-auto w-full flex-1 p-4 sm:p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[550px]">
        {/* Left Column: Tickets List */}
        <div className="lg:col-span-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl flex flex-col overflow-hidden">
          <div className="p-3.5 border-b border-zinc-800/80 bg-zinc-950/60 flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-300 uppercase tracking-wider">
              Your Tickets ({tickets.length})
            </span>
            <button
              onClick={fetchTickets}
              className="text-zinc-500 hover:text-zinc-300 transition-colors p-1"
              title="Refresh"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/50">
            {loading ? (
              <div className="p-8 text-center text-xs text-zinc-500 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading tickets...</span>
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500 space-y-2">
                <MessageSquare className="w-8 h-8 text-zinc-600 mx-auto" />
                <p>No active support tickets.</p>
                <button
                  onClick={() => setNewModalOpen(true)}
                  className="text-purple-400 hover:underline font-semibold"
                >
                  Create your first ticket
                </button>
              </div>
            ) : (
              tickets.map((t) => {
                const isActive = t.id === activeTicketId;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTicketId(t.id)}
                    className={`w-full p-4 text-left transition-colors flex items-start justify-between gap-3 ${
                      isActive ? "bg-purple-950/30 border-l-2 border-purple-500" : "hover:bg-zinc-800/30"
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-semibold text-white truncate block">
                          {t.subject}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {getStatusBadge(t.status)}
                        <span className="text-[10px] text-zinc-500">
                          {new Date(t.updatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-600 flex-shrink-0 mt-1" />
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Active Ticket Conversation */}
        <div className="lg:col-span-8 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl flex flex-col overflow-hidden">
          {activeTicket ? (
            <>
              {/* Conversation Header */}
              <div className="p-4 border-b border-zinc-800/80 bg-zinc-950/60 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    {activeTicket.subject}
                  </h2>
                  <div className="flex items-center gap-2 mt-1">
                    {getStatusBadge(activeTicket.status)}
                    <span className="text-[11px] text-zinc-500">
                      Priority: {activeTicket.priority}
                    </span>
                  </div>
                </div>

                <div className="text-right text-[11px] text-zinc-500">
                  Ticket #{activeTicket.id.slice(-6).toUpperCase()}
                </div>
              </div>

              {/* Message History */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {loadingMessages ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-500 gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                    <span>Loading conversation...</span>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isStudent = m.senderRole === "STUDENT";

                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isStudent ? "items-end" : "items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 px-1">
                          {!isStudent && (
                            <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
                          )}
                          <span className="text-[11px] font-semibold text-zinc-400">
                            {isStudent ? "You" : "Edclipse Support Staff"}
                          </span>
                          <span className="text-[10px] text-zinc-600">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <div
                          className={`max-w-xl rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                            isStudent
                              ? "bg-purple-600 text-white rounded-br-xs"
                              : "bg-zinc-800 border border-zinc-700/80 text-zinc-200 rounded-bl-xs"
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{m.content}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Composer */}
              {activeTicket.status !== "CLOSED" ? (
                <form
                  onSubmit={handleSendReply}
                  className="p-3 border-t border-zinc-800/80 bg-zinc-950/80 flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type your message to support..."
                    className="flex-1 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="p-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl transition-colors shadow-md shadow-purple-900/30"
                  >
                    {sendingReply ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              ) : (
                <div className="p-3 border-t border-zinc-800 text-center text-xs text-zinc-500">
                  This support ticket is closed. Please create a new ticket if you need further help.
                </div>
              )}
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center text-zinc-500">
              <LifeBuoy className="w-12 h-12 text-zinc-700 mb-3" />
              <h3 className="text-sm font-semibold text-zinc-300">No Ticket Selected</h3>
              <p className="text-xs text-zinc-500 mt-1 max-w-sm">
                Select an existing ticket on the left or create a new request to begin a conversation with our support team.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* CREATE TICKET MODAL */}
      {newModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-purple-400" />
                Submit Support Ticket
              </h2>
              <button
                onClick={() => setNewModalOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="e.g. Issue with Video Playback on Lecture 3"
                  className="w-full px-3.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Priority
                </label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500"
                >
                  <option value="LOW">Low (General question)</option>
                  <option value="NORMAL">Normal (Playback or course question)</option>
                  <option value="HIGH">High (Account or payment problem)</option>
                  <option value="URGENT">Urgent (Critical blocker)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  Detailed Message
                </label>
                <textarea
                  required
                  rows={4}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Describe the issue you are experiencing..."
                  className="w-full p-3 bg-zinc-950 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setNewModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-900/30 flex items-center gap-1.5"
                >
                  {creating && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Submit Ticket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
