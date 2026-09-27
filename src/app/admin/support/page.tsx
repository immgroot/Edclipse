"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  LifeBuoy,
  MessageSquare,
  Send,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Filter,
  User,
  ShieldCheck,
  ChevronRight,
  X,
  UserCheck,
} from "lucide-react";

interface Ticket {
  id: string;
  subject: string;
  status: string;
  priority: string;
  updatedAt: string;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
  };
  assignedTo: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
  } | null;
  course?: { id: string; title: string; slug: string } | null;
  messages?: Array<{
    id: string;
    content: string;
    senderRole: string;
    createdAt: string;
  }>;
  _count?: {
    messages: number;
  };
}

interface StaffUser {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
}

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffUser[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [assignedFilter, setAssignedFilter] = useState("ALL");

  // Selected ticket for conversation
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const fetchTickets = async () => {
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        priority: priorityFilter,
        assignedTo: assignedFilter,
      });

      const res = await fetch(`/api/admin/support?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load support queue");
      setTickets(data.tickets || []);
      setStaffMembers(data.staffMembers || []);
      setCurrentUserId(data.currentUserId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchThread = async (id: string) => {
    setLoadingThread(true);
    try {
      const res = await fetch(`/api/support/${id}`);
      const data = await res.json();
      if (res.ok) {
        setSelectedTicket(data.conversation);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingThread(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, priorityFilter, assignedFilter]);

  useEffect(() => {
    if (selectedTicketId) {
      fetchThread(selectedTicketId);
    }
  }, [selectedTicketId]);

  // Live Queue & Thread Revalidation (4s bounded polling when visible + focus catch-up)
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchTickets();
        if (selectedTicketId) {
          fetchThread(selectedTicketId);
        }
      }
    }, 4000);

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        fetchTickets();
        if (selectedTicketId) {
          fetchThread(selectedTicketId);
        }
      }
    };

    window.addEventListener("focus", handleFocus);
    window.addEventListener("visibilitychange", handleFocus);
    window.addEventListener("online", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("visibilitychange", handleFocus);
      window.removeEventListener("online", handleFocus);
    };
  }, [selectedTicketId, statusFilter, priorityFilter, assignedFilter]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedTicket?.messages]);

  const handleUpdateStatus = async (ticketId: string, newStatus: string) => {
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      fetchTickets();
      if (selectedTicketId === ticketId) {
        fetchThread(ticketId);
      }
    } catch (err: any) {
      alert(err.message || "Failed to update status");
    }
  };

  const handleAssign = async (ticketId: string, staffId: string) => {
    try {
      const res = await fetch("/api/admin/support", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, assignedToId: staffId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      fetchTickets();
      if (selectedTicketId === ticketId) {
        fetchThread(ticketId);
      }
    } catch (err: any) {
      alert(err.message || "Failed to assign staff");
    }
  };

  const handleSendStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || !selectedTicketId) return;

    setSendingReply(true);
    try {
      const res = await fetch(`/api/support/${selectedTicketId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: replyText }),
      });
      const data = await res.json();
      if (res.ok) {
        setReplyText("");
        await fetchThread(selectedTicketId);
        fetchTickets();
      } else {
        alert(data.error || "Failed to post reply");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSendingReply(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <LifeBuoy className="w-7 h-7 text-purple-400" />
            Staff Support Center
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Resolve student support queries, reassign tickets, and track communication.
          </p>
        </div>

        <button
          onClick={fetchTickets}
          className="flex items-center gap-2 px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl text-xs font-semibold transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400">
          <Filter className="w-4 h-4 text-purple-400" />
          <span>Filters:</span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-500">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_STAFF">Waiting on Staff</option>
            <option value="PENDING_USER">Waiting on Student</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-500">Priority:</span>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500"
          >
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="NORMAL">Normal</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-500">Assignment:</span>
          <select
            value={assignedFilter}
            onChange={(e) => setAssignedFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white focus:outline-none focus:border-purple-500"
          >
            <option value="ALL">All Tickets</option>
            <option value="ME">Assigned to Me</option>
            <option value="UNASSIGNED">Unassigned</option>
          </select>
        </div>
      </div>

      {/* Ticket Table */}
      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-zinc-300">
            <thead className="bg-zinc-950/80 border-b border-zinc-800 text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Student</th>
                <th className="px-5 py-3.5">Subject</th>
                <th className="px-5 py-3.5">Priority</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Assigned Agent</th>
                <th className="px-5 py-3.5">Updated</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                      <span>Loading support tickets...</span>
                    </div>
                  </td>
                </tr>
              ) : tickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-zinc-500">
                    No tickets match the selected filters.
                  </td>
                </tr>
              ) : (
                tickets.map((t) => {
                  const isUrgent = t.priority === "URGENT";
                  const isHigh = t.priority === "HIGH";

                  return (
                    <tr key={t.id} className="hover:bg-zinc-800/20 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-white">
                          {t.user.name || "Student"}
                        </div>
                        <div className="text-[11px] text-zinc-500">{t.user.email}</div>
                      </td>

                      <td className="px-5 py-4">
                        <div className="font-semibold text-white">{t.subject}</div>
                        {t.course && (
                          <div className="text-[10px] text-purple-400">
                            Course: {t.course.title}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            isUrgent
                              ? "bg-red-500/20 text-red-300 border border-red-500/40"
                              : isHigh
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                              : "bg-zinc-800 text-zinc-400"
                          }`}
                        >
                          {t.priority}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <select
                          value={t.status}
                          onChange={(e) => handleUpdateStatus(t.id, e.target.value)}
                          className="px-2 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-purple-500"
                        >
                          <option value="OPEN">Open</option>
                          <option value="PENDING_STAFF">Waiting on Staff</option>
                          <option value="PENDING_USER">Waiting on Student</option>
                          <option value="RESOLVED">Resolved</option>
                          <option value="CLOSED">Closed</option>
                        </select>
                      </td>

                      <td className="px-5 py-4">
                        <select
                          value={t.assignedTo?.id || ""}
                          onChange={(e) => handleAssign(t.id, e.target.value)}
                          className="px-2 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-purple-500"
                        >
                          <option value="">Unassigned</option>
                          {staffMembers.map((sm) => (
                            <option key={sm.id} value={sm.id}>
                              {sm.name || sm.email} ({sm.role.replace(/_/g, " ")})
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-5 py-4 text-zinc-400 text-[11px]">
                        {new Date(t.updatedAt).toLocaleDateString()}
                      </td>

                      <td className="px-5 py-4 text-right">
                        <button
                          onClick={() => setSelectedTicketId(t.id)}
                          className="px-3 py-1.5 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>View Thread</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* THREAD DRAWER / MODAL */}
      {selectedTicketId && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl h-[85vh] flex flex-col overflow-hidden">
            {/* Thread Header */}
            <div className="p-4 border-b border-zinc-800 bg-zinc-950/80 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <LifeBuoy className="w-4 h-4 text-purple-400" />
                  {selectedTicket?.subject || "Support Thread"}
                </h2>
                <div className="text-xs text-zinc-400 mt-0.5">
                  Student:{" "}
                  <span className="text-zinc-200 font-semibold">
                    {selectedTicket?.user?.name || selectedTicket?.user?.email}
                  </span>{" "}
                  ({selectedTicket?.user?.email})
                </div>
              </div>
              <button
                onClick={() => setSelectedTicketId(null)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conversation History */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {loadingThread ? (
                <div className="h-full flex items-center justify-center text-xs text-zinc-500 gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                  <span>Loading messages...</span>
                </div>
              ) : selectedTicket?.messages?.length === 0 ? (
                <div className="text-center text-xs text-zinc-500 py-8">
                  No messages recorded in this conversation yet.
                </div>
              ) : (
                selectedTicket?.messages?.map((m: any) => {
                  const isStaff = m.senderRole === "STAFF";

                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isStaff ? "items-end" : "items-start"}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        {isStaff && <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />}
                        <span className="text-[11px] font-semibold text-zinc-400">
                          {isStaff ? "Staff Reply" : selectedTicket?.user?.name || "Student"}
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
                          isStaff
                            ? "bg-purple-600 text-white rounded-br-xs"
                            : "bg-zinc-800 border border-zinc-700 text-zinc-200 rounded-bl-xs"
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

            {/* Reply Input */}
            <form
              onSubmit={handleSendStaffReply}
              className="p-3 border-t border-zinc-800 bg-zinc-950 flex items-center gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Write official staff reply..."
                className="flex-1 px-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-white text-xs focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 placeholder-zinc-500"
              />
              <button
                type="submit"
                disabled={sendingReply || !replyText.trim()}
                className="px-4 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-lg shadow-purple-900/30 flex items-center gap-1.5 transition-colors"
              >
                {sendingReply ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Reply</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
